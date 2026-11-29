<?php
/**
 * Local sync server with a JSON file instead of MySQL, for trying the app:
 *   SYNC_FILE=/tmp/sync.json php -S localhost:8787 server/tests/dev-server.php
 * Creates the user "test" with password "test-password" on first start.
 */

declare(strict_types=1);

require __DIR__ . '/../lib.php';
require __DIR__ . '/FileStore.php';

$store = new FileStore(getenv('SYNC_FILE') ?: sys_get_temp_dir() . '/stretch-sync.json');
if ($store->userCount() === 0) $store->createUser('test', password_hash('test-password', PASSWORD_DEFAULT));
serve(new Api($store, ['http://localhost:5199', 'http://localhost:5173', 'http://localhost:4173']));
