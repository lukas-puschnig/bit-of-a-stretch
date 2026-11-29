# Sync-Server

Kleiner PHP-Server, über den die App ihre Daten zwischen deinen Geräten abgleicht (Handy-App, Browser). Läuft auf normalem Webhosting mit PHP 8.1+ und MySQL/MariaDB, z. B. bei All-Inkl. Die Daten liegen in deiner eigenen Datenbank.

## So funktioniert es

- Die App bleibt „lokal zuerst“: Alles liegt auf dem Gerät und funktioniert offline. Der Server ist nur der Treffpunkt.
- Jede Änderung (Routine, Übung, Workout, Habit, Tageshäkchen, Aufgabe, Einstellung) wird als einzelner Datensatz geschickt. Pro Datensatz gewinnt die neuere Änderung.
- Abgeglichen wird kurz nach jeder Änderung, beim Start, beim Zurückkehren in die App und alle paar Minuten.
- Anmeldung mit Name und Passwort, einmal pro Gerät. Danach bleibt das Gerät angemeldet, bis du es abmeldest. Nach 10 Fehlversuchen ist eine Adresse für 15 Minuten gesperrt.
- Nicht abgeglichen werden ein gerade laufendes Workout und Geräteeinstellungen wie die Sync-Anmeldung selbst.

## Einrichtung bei All-Inkl

1. **Datenbank anlegen:** KAS → *Datenbanken* → *Neue Datenbank*. Datenbankname, Benutzer und Passwort notieren (Host ist `localhost`).
2. **Ordner anlegen:** z. B. `sync` in deiner Domain, sodass er unter `https://deine-domain.de/sync/` erreichbar ist. HTTPS muss aktiv sein (KAS → *Domain* → *SSL*, Let's Encrypt).
3. **Konfiguration:** `config.sample.php` als `config.php` kopieren und ausfüllen:
   - `dsn`: `dbname=` mit deinem Datenbanknamen
   - `db_user`, `db_password`
   - `setup_key`: ein langer Zufallswert, z. B. aus einem Passwortmanager
   - `origins`: passt bereits für die Web-App auf GitHub Pages und die Android-App
4. **Hochladen** (FTP) in den Ordner: `api.php`, `lib.php`, `setup.php`, `config.php`, `.htaccess`. Den Ordner `tests/` nicht.
5. **Einrichten:** `https://deine-domain.de/sync/setup.php?key=DEIN_SETUP_KEY` öffnen. Die Seite legt die Tabellen an, prüft die Datenbank mit einem Selbsttest und fragt nach Name und Passwort für deinen **App-Benutzer**. Das ist ein neuer, frei gewählter Login nur für den Sync, nicht der Datenbank-Benutzer aus dem KAS (der steht nur in `config.php`). Am besten ein eigenes Passwort, mindestens 10 Zeichen.
6. **In der App:** *Daten & Einstellungen* → *Sync* → Adresse `https://deine-domain.de/sync/api.php`, dazu Name und Passwort des App-Benutzers aus Schritt 5 → *Anmelden*.
   - Auf dem ersten Gerät (dem mit deinen Daten) wird alles hochgeladen.
   - Auf jedem weiteren Gerät *Daten vom Server übernehmen* wählen.

`setup.php` kannst du danach löschen. Sie ist ohnehin nur mit dem Schlüssel nutzbar und dient auch zum Ändern des Passworts.

## Sicherheit

- Übertragung nur per HTTPS (die `.htaccess` leitet um). `config.php` und `lib.php` sind von außen gesperrt.
- Passwörter werden nur als Hash gespeichert, Geräte-Schlüssel ebenfalls.
- Nur die eingetragenen `origins` dürfen die Schnittstelle aus dem Browser aufrufen.
- Abmelden in der App macht den Schlüssel dieses Geräts ungültig.

## Sicherung

Die Daten stehen in den Tabellen `sync_docs` (Inhalte), `sync_users` und `sync_tokens`. Für eine Sicherung reicht ein Datenbank-Export im KAS (phpMyAdmin). Unabhängig davon kann die App jederzeit eine Sicherungsdatei exportieren.

## Entwicklung

```sh
php server/tests/run.php                                         # Tests der Schnittstelle
SYNC_FILE=/tmp/sync.json php -S localhost:8787 server/tests/dev-server.php
```

Der Entwicklungsserver speichert in eine JSON-Datei statt in MySQL und legt den Benutzer `test` mit Passwort `test-password` an. In der App als Adresse `http://localhost:8787/index.php` eintragen.
