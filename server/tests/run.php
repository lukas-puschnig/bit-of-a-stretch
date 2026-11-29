<?php
/** Tests of the sync API logic. Run: php server/tests/run.php */

declare(strict_types=1);

require __DIR__ . '/../lib.php';
require __DIR__ . '/FileStore.php';

$failed = 0;
function check(string $name, bool $ok): void
{
    global $failed;
    echo ($ok ? '  ✓ ' : '  ✗ ') . $name . PHP_EOL;
    if (!$ok) $failed++;
}
function expectError(callable $fn, int $status): bool
{
    try {
        $fn();
    } catch (HttpError $e) {
        return $e->status === $status;
    }
    return false;
}

$file = tempnam(sys_get_temp_dir(), 'sync');
unlink($file);
$store = new FileStore($file);
$store->createUser('lukas', password_hash('correct horse', PASSWORD_DEFAULT));
$api = new Api($store, ['https://app.example']);
$now = 1_000_000;

echo "Login\n";
check('wrong password is refused', expectError(fn () => $api->handle('login', ['name' => 'lukas', 'password' => 'nope'], null, '1.2.3.4', $now), 401));
check('unknown user is refused', expectError(fn () => $api->handle('login', ['name' => 'x', 'password' => 'correct horse'], null, '1.2.3.4', $now), 401));
$phone = $api->handle('login', ['name' => 'lukas', 'password' => 'correct horse', 'device' => 'phone'], null, '1.2.3.4', $now)['token'];
$browser = $api->handle('login', ['name' => 'lukas', 'password' => 'correct horse', 'device' => 'browser'], null, '1.2.3.4', $now)['token'];
check('login returns a long token', strlen($phone) === 64 && $phone !== $browser);
check('sync without token is refused', expectError(fn () => $api->handle('sync', [], null, '', $now), 401));
check('sync with bad token is refused', expectError(fn () => $api->handle('sync', [], 'abc', '', $now), 401));

echo "Sync\n";
$sync = fn (string $token, int $since, array $changes = []) => $api->handle('sync', ['since' => $since, 'changes' => $changes], $token, '', $now);
$r = $sync($phone, 0, [
    ['c' => 'habits', 'id' => 'h1', 't' => 100, 'data' => ['id' => 'h1', 'title' => 'Morgens']],
    ['c' => 'todos', 'id' => 't1', 't' => 100, 'data' => ['id' => 't1', 'title' => 'Zahnarzt']],
]);
check('pushed changes come back with a cursor', count($r['changes']) === 2 && $r['cursor'] === 2 && !$r['more']);
$b = $sync($browser, 0);
check('another device receives them', count($b['changes']) === 2 && $b['changes'][0]['data']['title'] === 'Morgens');
$cursor = $b['cursor'];
check('nothing new means no changes', $sync($browser, $cursor)['changes'] === []);

$r = $sync($phone, 2, [['c' => 'habits', 'id' => 'h1', 't' => 200, 'data' => ['id' => 'h1', 'title' => 'Morgens früh']]]);
$b = $sync($browser, $cursor);
check('a newer change replaces the record', count($b['changes']) === 1 && $b['changes'][0]['data']['title'] === 'Morgens früh');
$cursor = $b['cursor'];

$r = $sync($browser, $cursor, [['c' => 'habits', 'id' => 'h1', 't' => 150, 'data' => ['id' => 'h1', 'title' => 'alt']]]);
check('an older change is rejected and the newer one returned', count($r['rejected']) === 1 && $r['rejected'][0]['data']['title'] === 'Morgens früh');
check('the rejected change is not stored', $store->getDoc(1, 'habits', 'h1')['updated_at'] === 200);

$r = $sync($browser, $cursor, [['c' => 'todos', 'id' => 't1', 't' => 300, 'data' => null]]);
$p = $sync($phone, 3);
check('a deletion reaches the other device', count($p['changes']) === 1 && $p['changes'][0]['data'] === null && $p['changes'][0]['id'] === 't1');
check('deleted records do not count', $api->handle('status', [], $phone, '', $now)['docs'] === 1);

$r = $sync($phone, 0, [['c' => 'habits', 'id' => 'h1', 't' => 200, 'data' => ['id' => 'h1', 'title' => 'Morgens früh']]]);
check('the same change again is accepted (idempotent)', $r['rejected'] === []);

echo "Paging and limits\n";
$many = array_map(fn ($i) => ['c' => 'habitLogs', 'id' => "d$i", 't' => 500, 'data' => ['done' => ['x']]], range(1, 30));
$sync($phone, 0, $many);
$page = $api->handle('sync', ['since' => 0, 'limit' => 10], $phone, '', $now);
check('changes come in pages', count($page['changes']) === 10 && $page['more'] === true);
$all = [];
$since = 0;
do {
    $page = $api->handle('sync', ['since' => $since, 'limit' => 10], $phone, '', $now);
    $all = array_merge($all, $page['changes']);
    $since = $page['cursor'];
} while ($page['more']);
check('paging returns every record once', count($all) === count(array_unique(array_map(fn ($d) => $d['c'] . $d['id'], $all))));
check('bad collection is refused', expectError(fn () => $sync($phone, 0, [['c' => 'a b', 'id' => 'x', 't' => 1]]), 400));
check('missing timestamp is refused', expectError(fn () => $sync($phone, 0, [['c' => 'todos', 'id' => 'x']]), 400));
check('too many changes are refused', expectError(fn () => $sync($phone, 0, array_fill(0, 501, ['c' => 'todos', 'id' => 'x', 't' => 1])), 413));

echo "Logout and throttling\n";
$api->handle('logout', [], $browser, '', $now);
check('a signed-out token no longer works', expectError(fn () => $sync($browser, 0), 401));
check('the other device stays signed in', is_array($sync($phone, 0)));
for ($i = 0; $i < 10; $i++) {
    try {
        $api->handle('login', ['name' => 'lukas', 'password' => 'wrong'], null, '9.9.9.9', $now);
    } catch (HttpError) {
    }
}
check('many failed logins lock the address', expectError(fn () => $api->handle('login', ['name' => 'lukas', 'password' => 'correct horse'], null, '9.9.9.9', $now), 429));
check('the lock ends after the window', is_string($api->handle('login', ['name' => 'lukas', 'password' => 'correct horse'], null, '9.9.9.9', $now + LOGIN_WINDOW_S + 1)['token']));

unlink($file);
echo $failed ? "\n$failed failed\n" : "\nall passed\n";
exit($failed ? 1 : 0);
