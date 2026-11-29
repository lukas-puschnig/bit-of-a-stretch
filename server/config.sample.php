<?php
/**
 * Copy to config.php and fill in. config.php is never served (see .htaccess)
 * and does not belong in the repository.
 */
return [
    // All-Inkl: KAS → Datenbanken. Host is usually localhost.
    'dsn' => 'mysql:host=localhost;dbname=DATENBANKNAME;charset=utf8mb4',
    'db_user' => 'DATENBANKBENUTZER',
    'db_password' => 'DATENBANKPASSWORT',

    // A long random string; needed once to open setup.php.
    'setup_key' => 'HIER-EINEN-LANGEN-ZUFALLSWERT-EINTRAGEN',

    // Where the app runs. Only these may call the API from a browser.
    'origins' => [
        'https://lukas-puschnig.github.io', // the web app on GitHub Pages
        'https://localhost',                // the Android app (Capacitor)
        'http://localhost:5173',            // development
    ],
];
