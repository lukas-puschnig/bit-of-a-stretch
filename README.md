# Bit of a Stretch

Habits und Aufgaben, Dehnroutinen mit Timer und Workout-Tracking als installierbare Web-App (PWA)
und Android-App. Läuft komplett im Browser und wird über GitHub Pages ausgeliefert. Ein optionaler,
selbst gehosteter Sync-Server (`server/`) gleicht die Daten zwischen Geräten ab.

Drei Bereiche, unten als Reiter:

- **Habits:** tägliche Routinen mit Schritten, Serien und Wochenleiste, dazu Aufgaben mit
  Schnelleingabe und Erinnerungen. Übernommen aus der früheren App Takt (ohne Fokus-Timer).
  Dazu eine Packliste für die Gym-Tasche: Aktivitäten des Tages wählen (Push, Pull, Spinning,
  Klettern, Yoga …), die Liste zeigt, was mit muss; der Rest bleibt ausgegraut stehen.
- **Dehnen:** Routinen mit Timer, Sprachansage und Übungsbibliothek.
- **Training:** Workouts mit Sätzen, Gewichten, Vorlagen und Pausen-Timer.

## Entwicklung

```sh
npm install
npm run dev        # Dev-Server, mit --host auch im LAN erreichbar
npm test           # Vitest
npm run check      # svelte-check + TypeScript
npm run lint       # ESLint + Prettier
npm run format     # Prettier schreibt Formatierung
npm run build      # Produktions-Build nach dist/
```

Für einen Build unter einem Unterpfad (wie auf GitHub Pages) `BASE_PATH=/bit-of-a-stretch/ npm run build`.

## Deployment

`.github/workflows/deploy.yml` prüft bei jedem Push (Lint, Typen, Tests) und veröffentlicht `main`
auf GitHub Pages. Einmalig in den Repo-Einstellungen unter *Settings → Pages → Source*
„GitHub Actions“ auswählen.

### Android-App

Derselbe Build läuft mit [Capacitor](https://capacitorjs.com) als Android-App (`android/`). Dort
kommen Pausenende und laufendes Workout als Systembenachrichtigungen, auch bei gesperrtem Bildschirm.
CI baut bei jedem Push auf `main` eine APK und legt sie im Release
[`android`](https://github.com/lukas-puschnig/bit-of-a-stretch/releases/tag/android) ab:
[bit-of-a-stretch.apk](https://github.com/lukas-puschnig/bit-of-a-stretch/releases/download/android/bit-of-a-stretch.apk).

Updates installieren sich nur über eine APK mit demselben Schlüssel. Dafür einmalig einen
Schlüssel erzeugen und als Repo-Secrets hinterlegen (*Settings → Secrets and variables → Actions*):

```sh
keytool -genkeypair -keystore release.keystore -storetype PKCS12 -alias release -keyalg RSA -keysize 4096 -validity 36500
base64 -w0 release.keystore   # → ANDROID_KEYSTORE_BASE64
```

Dazu `ANDROID_KEYSTORE_PASSWORD`. Optional: `ANDROID_KEY_ALIAS` (Standard `release`) und
`ANDROID_KEY_PASSWORD` (Standard: das Keystore-Passwort). Den Keystore gut aufheben: Geht er
verloren, lässt sich die App nur noch neu installieren. Ohne Secrets signiert CI mit einem
zwischengespeicherten Debug-Schlüssel; GitHub löscht diesen Cache nach 7 Tagen ohne Build.

Lokal (mit Android Studio bzw. SDK und JDK 21): `npm run build:android`, dann `android/` in
Android Studio öffnen oder `cd android && ./gradlew assembleRelease`.

## Aufbau

```
src/
  data/catalog.json       Übungskatalog und Beispielroutinen (Deutsch und Englisch)
  assets/exercises/       Übungsbilder, <exercise-id>.webp, werden automatisch zugeordnet
  lib/i18n/               Übersetzungen (messages.ts) und Hilfsfunktionen
  lib/model/              Typen, Auflösung Routine → Phasen (plan.ts), Validierung, Backup
  lib/timer/engine.ts     Reine Timer-Zustandsmaschine über die Phasenliste
  lib/timer/player.svelte.ts   Reaktive Hülle, treibt die Engine per requestAnimationFrame
  lib/storage/db.ts       IndexedDB-Zugriff
  lib/stores/             App-Zustand (Bibliothek, Einstellungen, UI)
  lib/audio/beeper.ts     Signaltöne über die Web Audio API
  components/, views/     Svelte-Oberfläche
```

Eine Routine verweist nur auf Übungen der Bibliothek; jeder Eintrag darf Dauer, Pause danach und
Seitenwechsel überschreiben. Beim Abspielen wird sie in eine flache Liste von Phasen aufgelöst
(Vorbereitung, Übung bzw. Links/Wechsel/Rechts, Pause). Der Timer arbeitet nur diese Liste ab.

### Training

Der zweite Bereich protokolliert Workouts: Übungen mit Sätzen (Gewicht × Wiederholungen,
Wiederholungen, Zeit oder Distanz & Zeit, optional RPE), Vorlagen und Verlauf. Jedes leere Feld
zeigt blass seinen Vorgabewert und übernimmt ihn beim Abhaken: denselben Satz vom letzten Mal, sonst
den Plan der Vorlage, sonst den Satz darüber. Nach jedem Satz läuft die Pause der Übung (Standard
in den Einstellungen, pro Übung frei einstellbar und beim nächsten Mal übernommen); ist sie
abgelaufen, zählt sie rot ins Negative weiter. Das Signal am Ende ist standardmäßig lautlos. Die
RPE wird auf einer Skala von 6 bis 10 gewählt.

Statistik nach dem Vorbild von Hevy (`src/lib/training/stats.ts`): Bestwerte pro Satz
(schwerstes Gewicht, geschätztes 1RM nach Epley, bester Satz), Verlauf jeder Übung als Diagramm,
nach dem Workout die Einordnung gegenüber früheren Durchgängen derselben Vorlage, dazu das
Volumen pro Woche. Ein CSV-Export aus Hevy lässt sich unter *Daten & Einstellungen* übernehmen
(`src/lib/training/hevy.ts`); auf Wunsch werden die Vorlagen an das letzte Workout angepasst. Das laufende Workout wird
fortlaufend gespeichert und übersteht Neuladen. Logik in `src/lib/training/`, Katalog in
`src/data/lifts.json` (nicht gespeichert, nur eigene Übungen liegen in IndexedDB).

### Bilder

Bilder für Katalogübungen liegen als `src/assets/exercises/<exercise-id>.webp` im Repo und werden
beim Build automatisch zugeordnet. Bei beidseitigen Übungen zeigt das Bild die linke Seite; für
rechts spiegelt die App es. Vorgaben und Liste aller Übungen: [docs/exercise-images.md](docs/exercise-images.md),
erzeugt mit `npm run docs:images`. Eigene Übungen können zusätzlich eine Bild-URL bekommen.

### Sprachen

Deutsch und Englisch. Texte stehen in `src/lib/i18n/messages.ts`; fehlt eine englische
Übersetzung, schlägt die Typprüfung fehl. Katalog und Beispielroutinen sind in
`src/data/catalog.json` zweisprachig gepflegt.

## Daten

Alle Daten liegen in IndexedDB auf dem Gerät; die App funktioniert ohne Netz. Export und Import als
JSON (Menü → Daten & Einstellungen) dienen als Backup. Ein Export aus Takt lässt sich dort ebenfalls
übernehmen.

### Sync

Optional gleicht die App alle Daten über einen eigenen kleinen PHP/MySQL-Server ab (z. B. auf
normalem Webhosting). Jede Änderung landet in einem Postausgang in IndexedDB
(`src/lib/storage/db.ts`) und wird von `src/lib/sync/engine.svelte.ts` gesendet; pro Datensatz
gewinnt die neuere Änderung. Einrichtung und Details: [server/README.md](server/README.md).

## Lizenz

[MIT](LICENSE) © 2026 Lukas Puschnig

Alle mitgelieferten Abhängigkeiten stehen unter freien Lizenzen (MIT bzw. ISC). Ihre Lizenztexte
erzeugt der Build als `third-party-licenses.md`; die App verlinkt sie unter
*Daten & Einstellungen → Über & Lizenzen*. Die App liefert keine eigenen Schriften aus, sondern
nutzt die Systemschrift. Bilder für Übungen nur verwenden, wenn sie selbst erstellt oder frei
lizenziert sind (z. B. CC0, CC BY mit Namensnennung).
