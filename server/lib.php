<?php
/**
 * Sync server for Bit of a Stretch: one PHP file set, MySQL, a single user.
 *
 * The app keeps all data locally and exchanges changed records here. Every
 * record is a JSON document addressed by collection and id. The newest change
 * of a record wins (by the client's timestamp `t`). The server numbers every
 * accepted change with a per-user sequence, so a device only fetches what
 * came in since its last sync (`since` → `cursor`).
 */

declare(strict_types=1);

const MAX_CHANGES = 500;
const MAX_DOC_BYTES = 1_000_000;
const LOGIN_WINDOW_S = 900;
const LOGIN_MAX_FAILURES = 10;

final class HttpError extends Exception
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

/** Persistence used by the API; MySQL in production. */
interface Store
{
    public function begin(): void;
    public function commit(): void;
    public function rollback(): void;

    /** @return array{id:int,name:string,password_hash:string}|null */
    public function findUser(string $name): ?array;
    public function userCount(): int;
    public function createUser(string $name, string $passwordHash): int;
    public function setPassword(int $userId, string $passwordHash): void;

    public function addToken(int $userId, string $tokenHash, string $label, int $now): void;
    /** User id of a token; also records its use. */
    public function userForToken(string $tokenHash, int $now): ?int;
    public function deleteToken(string $tokenHash): void;

    /** Reserves `count` sequence numbers and returns the first; holds a lock until commit. */
    public function allocateSeq(int $userId, int $count): int;
    public function currentSeq(int $userId): int;
    /** @return array{data:?string,updated_at:int,seq:int}|null */
    public function getDoc(int $userId, string $collection, string $id): ?array;
    public function putDoc(int $userId, string $collection, string $id, ?string $data, int $updatedAt, int $seq): void;
    /** @return list<array{collection:string,doc_id:string,data:?string,updated_at:int,seq:int}> */
    public function changesSince(int $userId, int $since, int $limit): array;
    public function countDocs(int $userId): int;

    public function recordLoginFailure(string $ip, int $now): void;
    public function loginFailures(string $ip, int $since): int;
}

final class MysqlStore implements Store
{
    private PDO $db;

    public function __construct(string $dsn, string $user, string $password)
    {
        $this->db = new PDO($dsn, $user, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }

    /** Creates the tables if they do not exist yet. */
    public function migrate(): void
    {
        $engine = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin';
        $this->db->exec("CREATE TABLE IF NOT EXISTS sync_users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(64) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            seq BIGINT NOT NULL DEFAULT 0
        ) $engine");
        $this->db->exec("CREATE TABLE IF NOT EXISTS sync_tokens (
            token_hash CHAR(64) PRIMARY KEY,
            user_id INT NOT NULL,
            label VARCHAR(100) NOT NULL,
            created_at BIGINT NOT NULL,
            last_used BIGINT NOT NULL,
            INDEX (user_id)
        ) $engine");
        $this->db->exec("CREATE TABLE IF NOT EXISTS sync_docs (
            user_id INT NOT NULL,
            collection VARCHAR(32) NOT NULL,
            doc_id VARCHAR(190) NOT NULL,
            data MEDIUMTEXT NULL,
            updated_at BIGINT NOT NULL,
            seq BIGINT NOT NULL,
            PRIMARY KEY (user_id, collection, doc_id),
            INDEX idx_seq (user_id, seq)
        ) $engine");
        $this->db->exec("CREATE TABLE IF NOT EXISTS sync_login_failures (
            ip VARCHAR(45) NOT NULL,
            at BIGINT NOT NULL,
            INDEX (ip, at)
        ) $engine");
    }

    public function begin(): void
    {
        $this->db->beginTransaction();
    }

    public function commit(): void
    {
        $this->db->commit();
    }

    public function rollback(): void
    {
        if ($this->db->inTransaction()) $this->db->rollBack();
    }

    private function one(string $sql, array $params): ?array
    {
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $row = $stmt->fetch();
        return $row === false ? null : $row;
    }

    private function run(string $sql, array $params): void
    {
        $this->db->prepare($sql)->execute($params);
    }

    public function findUser(string $name): ?array
    {
        $row = $this->one('SELECT id, name, password_hash FROM sync_users WHERE name = ?', [$name]);
        return $row ? ['id' => (int) $row['id'], 'name' => $row['name'], 'password_hash' => $row['password_hash']] : null;
    }

    public function userCount(): int
    {
        return (int) $this->one('SELECT COUNT(*) AS n FROM sync_users', [])['n'];
    }

    public function createUser(string $name, string $passwordHash): int
    {
        $this->run('INSERT INTO sync_users (name, password_hash) VALUES (?, ?)', [$name, $passwordHash]);
        return (int) $this->db->lastInsertId();
    }

    public function setPassword(int $userId, string $passwordHash): void
    {
        $this->run('UPDATE sync_users SET password_hash = ? WHERE id = ?', [$passwordHash, $userId]);
    }

    public function addToken(int $userId, string $tokenHash, string $label, int $now): void
    {
        $this->run(
            'INSERT INTO sync_tokens (token_hash, user_id, label, created_at, last_used) VALUES (?, ?, ?, ?, ?)',
            [$tokenHash, $userId, $label, $now, $now],
        );
    }

    public function userForToken(string $tokenHash, int $now): ?int
    {
        $row = $this->one('SELECT user_id FROM sync_tokens WHERE token_hash = ?', [$tokenHash]);
        if (!$row) return null;
        $this->run('UPDATE sync_tokens SET last_used = ? WHERE token_hash = ?', [$now, $tokenHash]);
        return (int) $row['user_id'];
    }

    public function deleteToken(string $tokenHash): void
    {
        $this->run('DELETE FROM sync_tokens WHERE token_hash = ?', [$tokenHash]);
    }

    public function allocateSeq(int $userId, int $count): int
    {
        // The row lock serializes writers of one user until commit, so changes
        // become visible in sequence order and no device skips one.
        $this->run('UPDATE sync_users SET seq = seq + ? WHERE id = ?', [$count, $userId]);
        $seq = (int) $this->one('SELECT seq FROM sync_users WHERE id = ?', [$userId])['seq'];
        return $seq - $count + 1;
    }

    public function currentSeq(int $userId): int
    {
        return (int) ($this->one('SELECT seq FROM sync_users WHERE id = ?', [$userId])['seq'] ?? 0);
    }

    public function getDoc(int $userId, string $collection, string $id): ?array
    {
        $row = $this->one(
            'SELECT data, updated_at, seq FROM sync_docs WHERE user_id = ? AND collection = ? AND doc_id = ?',
            [$userId, $collection, $id],
        );
        return $row ? ['data' => $row['data'], 'updated_at' => (int) $row['updated_at'], 'seq' => (int) $row['seq']] : null;
    }

    public function putDoc(int $userId, string $collection, string $id, ?string $data, int $updatedAt, int $seq): void
    {
        $this->run(
            'INSERT INTO sync_docs (user_id, collection, doc_id, data, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at), seq = VALUES(seq)',
            [$userId, $collection, $id, $data, $updatedAt, $seq],
        );
    }

    public function changesSince(int $userId, int $since, int $limit): array
    {
        $stmt = $this->db->prepare(
            'SELECT collection, doc_id, data, updated_at, seq FROM sync_docs
             WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ' . max(1, $limit),
        );
        $stmt->execute([$userId, $since]);
        return array_map(fn ($r) => [
            'collection' => $r['collection'],
            'doc_id' => $r['doc_id'],
            'data' => $r['data'],
            'updated_at' => (int) $r['updated_at'],
            'seq' => (int) $r['seq'],
        ], $stmt->fetchAll());
    }

    public function countDocs(int $userId): int
    {
        return (int) $this->one(
            'SELECT COUNT(*) AS n FROM sync_docs WHERE user_id = ? AND data IS NOT NULL',
            [$userId],
        )['n'];
    }

    public function recordLoginFailure(string $ip, int $now): void
    {
        $this->run('INSERT INTO sync_login_failures (ip, at) VALUES (?, ?)', [$ip, $now]);
        $this->run('DELETE FROM sync_login_failures WHERE at < ?', [$now - 86400]);
    }

    public function loginFailures(string $ip, int $since): int
    {
        return (int) $this->one(
            'SELECT COUNT(*) AS n FROM sync_login_failures WHERE ip = ? AND at >= ?',
            [$ip, $since],
        )['n'];
    }
}

final class Api
{
    /** @param list<string> $origins */
    public function __construct(private Store $store, private array $origins = [])
    {
    }

    /** CORS headers for allowed origins; true when the request is a preflight. */
    public function cors(?string $origin, string $method): bool
    {
        if ($origin !== null && in_array($origin, $this->origins, true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
            header('Access-Control-Allow-Headers: Content-Type, X-Sync-Token');
            header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
            header('Access-Control-Max-Age: 86400');
        }
        return $method === 'OPTIONS';
    }

    /**
     * Handles one request and returns the response body.
     * @throws HttpError
     */
    public function handle(string $action, array $body, ?string $token, string $ip, int $now): array
    {
        return match ($action) {
            'login' => $this->login($body, $ip, $now),
            'logout' => $this->logout($token),
            'status' => $this->status($this->auth($token, $now)),
            'sync' => $this->sync($this->auth($token, $now), $body),
            default => throw new HttpError(404, 'unknown action'),
        };
    }

    private function auth(?string $token, int $now): int
    {
        if ($token === null || $token === '') throw new HttpError(401, 'not signed in');
        $userId = $this->store->userForToken(hash('sha256', $token), $now);
        if ($userId === null) throw new HttpError(401, 'not signed in');
        return $userId;
    }

    private function login(array $body, string $ip, int $now): array
    {
        if ($this->store->loginFailures($ip, $now - LOGIN_WINDOW_S) >= LOGIN_MAX_FAILURES) {
            throw new HttpError(429, 'too many attempts, try again later');
        }
        $name = is_string($body['name'] ?? null) ? trim($body['name']) : '';
        $password = is_string($body['password'] ?? null) ? $body['password'] : '';
        $device = is_string($body['device'] ?? null) ? mb_substr(trim($body['device']), 0, 100) : '';
        $user = $name !== '' ? $this->store->findUser($name) : null;
        if (!$user || !password_verify($password, $user['password_hash'])) {
            $this->store->recordLoginFailure($ip, $now);
            throw new HttpError(401, 'wrong name or password');
        }
        if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
            $this->store->setPassword($user['id'], password_hash($password, PASSWORD_DEFAULT));
        }
        // Long-lived: a device stays signed in until it signs out.
        $token = bin2hex(random_bytes(32));
        $this->store->addToken($user['id'], hash('sha256', $token), $device ?: 'device', $now);
        return ['token' => $token, 'user' => $user['name']];
    }

    private function logout(?string $token): array
    {
        if ($token) $this->store->deleteToken(hash('sha256', $token));
        return ['ok' => true];
    }

    private function status(int $userId): array
    {
        return ['docs' => $this->store->countDocs($userId), 'cursor' => $this->store->currentSeq($userId)];
    }

    private function sync(int $userId, array $body): array
    {
        $since = is_int($body['since'] ?? null) && $body['since'] >= 0 ? $body['since'] : 0;
        $limit = is_int($body['limit'] ?? null) ? max(1, min(MAX_CHANGES, $body['limit'])) : MAX_CHANGES;
        $changes = $body['changes'] ?? [];
        if (!is_array($changes) || !array_is_list($changes)) throw new HttpError(400, 'changes must be a list');
        if (count($changes) > MAX_CHANGES) throw new HttpError(413, 'too many changes at once');

        $valid = array_map([$this, 'parseChange'], $changes);
        $rejected = [];
        if ($valid) {
            $this->store->begin();
            try {
                $seq = $this->store->allocateSeq($userId, count($valid));
                foreach ($valid as $i => [$c, $id, $data, $t]) {
                    $current = $this->store->getDoc($userId, $c, $id);
                    // Newest wins; an older change comes back as the server's version.
                    if ($current !== null && $current['updated_at'] > $t) {
                        $rejected[] = self::doc($c, $id, $current['data'], $current['updated_at'], $current['seq']);
                        continue;
                    }
                    $this->store->putDoc($userId, $c, $id, $data, $t, $seq + $i);
                }
                $this->store->commit();
            } catch (Throwable $e) {
                $this->store->rollback();
                throw $e;
            }
        }

        $rows = $this->store->changesSince($userId, $since, $limit);
        $docs = array_map(fn ($r) => self::doc($r['collection'], $r['doc_id'], $r['data'], $r['updated_at'], $r['seq']), $rows);
        $cursor = $rows ? end($rows)['seq'] : $since;
        return ['changes' => $docs, 'rejected' => $rejected, 'cursor' => $cursor, 'more' => count($rows) === $limit];
    }

    /** @return array{0:string,1:string,2:?string,3:int} */
    private function parseChange(mixed $change): array
    {
        if (!is_array($change)) throw new HttpError(400, 'change must be an object');
        $c = $change['c'] ?? null;
        $id = $change['id'] ?? null;
        $t = $change['t'] ?? null;
        if (!is_string($c) || !preg_match('/^[a-zA-Z]{1,32}$/', $c)) throw new HttpError(400, 'bad collection');
        if (!is_string($id) || $id === '' || mb_strlen($id) > 190) throw new HttpError(400, 'bad id');
        if (!is_int($t) || $t <= 0) throw new HttpError(400, 'bad timestamp');
        $data = null;
        if (array_key_exists('data', $change) && $change['data'] !== null) {
            $data = json_encode($change['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            if (strlen($data) > MAX_DOC_BYTES) throw new HttpError(413, 'document too large');
        }
        return [$c, $id, $data, $t];
    }

    private static function doc(string $c, string $id, ?string $data, int $t, int $seq): array
    {
        return [
            'c' => $c,
            'id' => $id,
            'data' => $data === null ? null : json_decode($data, true, 512, JSON_THROW_ON_ERROR),
            't' => $t,
            's' => $seq,
        ];
    }
}

/** Reads the request, runs the API and writes a JSON response. */
function serve(Api $api): void
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($api->cors($_SERVER['HTTP_ORIGIN'] ?? null, $method)) {
        http_response_code(204);
        return;
    }
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    try {
        $action = is_string($_GET['action'] ?? null) ? $_GET['action'] : '';
        $body = [];
        if ($method === 'POST') {
            $raw = file_get_contents('php://input') ?: '';
            $body = $raw === '' ? [] : json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
            if (!is_array($body)) throw new HttpError(400, 'body must be a JSON object');
        } elseif ($action !== 'status') {
            throw new HttpError(405, 'use POST');
        }
        $token = $_SERVER['HTTP_X_SYNC_TOKEN'] ?? null;
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';
        echo json_encode($api->handle($action, $body, $token, $ip, time()), JSON_UNESCAPED_UNICODE);
    } catch (HttpError $e) {
        if ($e->status === 401) usleep(300_000);
        http_response_code($e->status);
        echo json_encode(['error' => $e->getMessage()]);
    } catch (JsonException) {
        http_response_code(400);
        echo json_encode(['error' => 'invalid JSON']);
    } catch (Throwable $e) {
        error_log('sync: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['error' => 'server error']);
    }
}
