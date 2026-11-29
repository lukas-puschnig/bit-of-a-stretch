<?php
/** Entry point of the sync API, e.g. https://example.org/sync/api.php?action=sync */

declare(strict_types=1);

require __DIR__ . '/lib.php';

$config = require __DIR__ . '/config.php';
serve(new Api(
    new MysqlStore($config['dsn'], $config['db_user'], $config['db_password']),
    $config['origins'],
));
