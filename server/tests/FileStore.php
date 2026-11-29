<?php
/**
 * Store in a JSON file, for tests and local development only (no MySQL
 * needed). Transactions are emulated with a copy; good enough for one process.
 */

declare(strict_types=1);

final class FileStore implements Store
{
    private array $data;
    private ?array $backup = null;

    public function __construct(private string $file)
    {
        $this->data = is_file($file)
            ? json_decode((string) file_get_contents($file), true)
            : ['users' => [], 'tokens' => [], 'docs' => [], 'failures' => []];
    }

    private function save(): void
    {
        if ($this->backup === null) file_put_contents($this->file, json_encode($this->data), LOCK_EX);
    }

    public function begin(): void
    {
        $this->backup = $this->data;
    }

    public function commit(): void
    {
        $this->backup = null;
        $this->save();
    }

    public function rollback(): void
    {
        if ($this->backup !== null) $this->data = $this->backup;
        $this->backup = null;
    }

    public function findUser(string $name): ?array
    {
        foreach ($this->data['users'] as $u) if ($u['name'] === $name) return $u;
        return null;
    }

    public function userCount(): int
    {
        return count($this->data['users']);
    }

    public function createUser(string $name, string $passwordHash): int
    {
        $id = count($this->data['users']) + 1;
        $this->data['users'][] = ['id' => $id, 'name' => $name, 'password_hash' => $passwordHash, 'seq' => 0];
        $this->save();
        return $id;
    }

    public function setPassword(int $userId, string $passwordHash): void
    {
        $this->data['users'][$userId - 1]['password_hash'] = $passwordHash;
        $this->save();
    }

    public function addToken(int $userId, string $tokenHash, string $label, int $now): void
    {
        $this->data['tokens'][$tokenHash] = ['user_id' => $userId, 'label' => $label];
        $this->save();
    }

    public function userForToken(string $tokenHash, int $now): ?int
    {
        return $this->data['tokens'][$tokenHash]['user_id'] ?? null;
    }

    public function deleteToken(string $tokenHash): void
    {
        unset($this->data['tokens'][$tokenHash]);
        $this->save();
    }

    public function allocateSeq(int $userId, int $count): int
    {
        $this->data['users'][$userId - 1]['seq'] += $count;
        return $this->data['users'][$userId - 1]['seq'] - $count + 1;
    }

    public function currentSeq(int $userId): int
    {
        return $this->data['users'][$userId - 1]['seq'] ?? 0;
    }

    private static function key(int $u, string $c, string $id): string
    {
        return "$u\0$c\0$id";
    }

    public function getDoc(int $userId, string $collection, string $id): ?array
    {
        return $this->data['docs'][self::key($userId, $collection, $id)] ?? null;
    }

    public function putDoc(int $userId, string $collection, string $id, ?string $data, int $updatedAt, int $seq): void
    {
        $this->data['docs'][self::key($userId, $collection, $id)] = [
            'user_id' => $userId, 'collection' => $collection, 'doc_id' => $id,
            'data' => $data, 'updated_at' => $updatedAt, 'seq' => $seq,
        ];
        $this->save();
    }

    public function changesSince(int $userId, int $since, int $limit): array
    {
        $rows = array_values(array_filter(
            $this->data['docs'],
            fn ($d) => $d['user_id'] === $userId && $d['seq'] > $since,
        ));
        usort($rows, fn ($a, $b) => $a['seq'] <=> $b['seq']);
        return array_map(
            fn ($d) => array_intersect_key($d, array_flip(['collection', 'doc_id', 'data', 'updated_at', 'seq'])),
            array_slice($rows, 0, $limit),
        );
    }

    public function countDocs(int $userId): int
    {
        return count(array_filter($this->data['docs'], fn ($d) => $d['user_id'] === $userId && $d['data'] !== null));
    }

    public function recordLoginFailure(string $ip, int $now): void
    {
        $this->data['failures'][] = ['ip' => $ip, 'at' => $now];
        $this->save();
    }

    public function loginFailures(string $ip, int $since): int
    {
        return count(array_filter($this->data['failures'], fn ($f) => $f['ip'] === $ip && $f['at'] >= $since));
    }
}
