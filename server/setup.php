<?php
/**
 * One-time setup: creates the tables, the user (or sets a new password) and
 * runs a self-test of the database. Needs ?key=<setup_key from config.php>.
 */

declare(strict_types=1);

require __DIR__ . '/lib.php';

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");

$config = require __DIR__ . '/config.php';
$key = is_string($_GET['key'] ?? null) ? $_GET['key'] : '';
$expected = (string) ($config['setup_key'] ?? '');
$h = fn (string $s) => htmlspecialchars($s, ENT_QUOTES);

function page(string $body): void
{
    echo '<!doctype html><html lang="de"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<title>Sync einrichten</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:2rem auto;padding:0 1rem">'
        . '<h1>Sync einrichten</h1>' . $body . '</body></html>';
}

if (strlen($expected) < 16 || str_starts_with($expected, 'HIER-') || !hash_equals($expected, $key)) {
    http_response_code(403);
    page('<p>Bitte in <code>config.php</code> einen langen <code>setup_key</code> eintragen und diese Seite mit <code>?key=…</code> aufrufen.</p>');
    exit;
}

$messages = [];
try {
    $store = new MysqlStore($config['dsn'], $config['db_user'], $config['db_password']);
    $store->migrate();
    $messages[] = '✓ Datenbankverbindung und Tabellen in Ordnung.';
} catch (Throwable $e) {
    page('<p>✗ Datenbank nicht erreichbar: ' . $h($e->getMessage()) . '</p><p>Zugangsdaten in <code>config.php</code> prüfen.</p>');
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $name = trim((string) ($_POST['name'] ?? ''));
    $password = (string) ($_POST['password'] ?? '');
    $repeat = (string) ($_POST['repeat'] ?? '');
    if (!preg_match('/^[\p{L}\p{N}._-]{2,64}$/u', $name)) {
        $messages[] = '✗ Name: 2–64 Zeichen, Buchstaben, Ziffern, Punkt, Bindestrich.';
    } elseif (strlen($password) < 10) {
        $messages[] = '✗ Das Passwort braucht mindestens 10 Zeichen.';
    } elseif ($password !== $repeat) {
        $messages[] = '✗ Die Passwörter stimmen nicht überein.';
    } else {
        $user = $store->findUser($name);
        $hash = password_hash($password, PASSWORD_DEFAULT);
        if ($user) {
            $store->setPassword($user['id'], $hash);
            $messages[] = '✓ Neues Passwort für „' . $h($name) . '“ gespeichert. Angemeldete Geräte bleiben angemeldet.';
        } elseif ($store->userCount() === 0) {
            $store->createUser($name, $hash);
            $messages[] = '✓ Benutzer „' . $h($name) . '“ angelegt.';
        } else {
            $messages[] = '✗ Es gibt schon einen Benutzer. Für ein neues Passwort dessen Namen angeben.';
        }
    }
}

// Self-test: write and read a document inside a transaction that is rolled back.
try {
    $user = $store->userCount() > 0;
    if ($user) {
        $store->begin();
        $probe = $store->createUser('selftest-' . bin2hex(random_bytes(4)), 'x');
        $seq = $store->allocateSeq($probe, 2);
        $store->putDoc($probe, 'test', 'a', '{"ok":true}', 1, $seq);
        $store->putDoc($probe, 'test', 'a', '{"ok":2}', 2, $seq + 1);
        $doc = $store->getDoc($probe, 'test', 'a');
        $rows = $store->changesSince($probe, 0, 10);
        $store->rollback();
        $ok = $doc && $doc['data'] === '{"ok":2}' && count($rows) === 1 && $rows[0]['seq'] === $seq + 1;
        $messages[] = $ok ? '✓ Selbsttest erfolgreich: Schreiben, Überschreiben und Abrufen funktionieren.' : '✗ Selbsttest fehlgeschlagen.';
    }
} catch (Throwable $e) {
    $store->rollback();
    $messages[] = '✗ Selbsttest fehlgeschlagen: ' . $h($e->getMessage());
}

$hasUser = $store->userCount() > 0;
$list = '<ul>' . implode('', array_map(fn ($m) => '<li>' . $m . '</li>', $messages)) . '</ul>';
$form = '<form method="post" style="display:grid;gap:.75rem">'
    . '<label>Name<br><input name="name" required autocomplete="username" style="width:100%;font:inherit;padding:.4rem"></label>'
    . '<label>Passwort (mind. 10 Zeichen)<br><input name="password" type="password" required minlength="10" autocomplete="new-password" style="width:100%;font:inherit;padding:.4rem"></label>'
    . '<label>Passwort wiederholen<br><input name="repeat" type="password" required minlength="10" autocomplete="new-password" style="width:100%;font:inherit;padding:.4rem"></label>'
    . '<button style="font:inherit;padding:.5rem 1rem">' . ($hasUser ? 'Neues Passwort setzen' : 'Benutzer anlegen') . '</button></form>';
$next = $hasUser
    ? '<p><strong>Fertig.</strong> In der App unter <em>Daten &amp; Einstellungen → Sync</em> diese Adresse eintragen:<br><code>'
        . $h((isset($_SERVER['HTTPS']) ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? '') . dirname($_SERVER['SCRIPT_NAME'] ?? '/') . '/api.php')
        . '</code></p><p>Danach kannst du <code>setup.php</code> löschen oder behalten (sie ist nur mit dem Schlüssel erreichbar).</p>'
    : '<p>Lege jetzt deinen Benutzer an:</p>';
page($list . $next . ($hasUser ? '<details><summary>Passwort ändern</summary>' . $form . '</details>' : $form));
