# Rehab Glove Companion App

Companion app for the stroke rehabilitation glove (Adafruit Feather ESP32-C6, five tendon servos, five flex sensors). It guides exercises, shows finger movement live, saves sessions, charts recovery and estimates time to a goal.

## Run it

ES modules and Web Bluetooth both need the app to be served, not opened as a file:

```bash
cd rehab-glove-app
python3 -m http.server 8000      # Windows: py -m http.server 8000
```

Open `http://localhost:8000` in **Chrome or Edge**. To use it on an Android phone, host the folder over `https://` (for example with GitHub Pages). iPhone browsers don't support Web Bluetooth, but the Bluefy browser app does.

## Cloud database (optional)

Sessions are always saved on the device. To also save them in a Postgres database with per-user sign-in,
follow **SUPABASE_SETUP.md** (about 15 minutes, free). Without it, the app works exactly as before.

## Test it

```bash
npm test        # Node 18+, no packages to install
```

## Structure

The app is split so the same logic can power the planned iOS app. See **docs/ARCHITECTURE.md** for the full picture.

```
index.html, css/            Web page markup and styles only.
core/                       Shared logic. No browser code, so it also runs in an iOS app and in Node.
  index.js                  The one public API.
  createRehabCore.js        Builds the whole core in one call (used by web/main.js).
  AppCore.js                App behaviour: glove, exercise run, summary, calibration, profile.
  AccountCore.js            Sign-in and cloud sync behaviour.
  ports.js                  Plug-in points each platform implements: storage, Bluetooth, cloud client.
  glove/ domain/ analytics/ data/ sync/   Glove protocol, exercises, recovery math, storage, Postgres sync.
  viewmodels/               Screen-ready data (text, %, chart points) for any UI.
  strings.js                Messages shared by every platform.
web/                        The web shell.
  adapters/                 localStorage store, Web Bluetooth transport.
  components/               HTML/SVG screens that only draw view models (LoginView = sign-in screen).
  WebApp.js, main.js        Connect screens to the core.
  config/cloudConfig.js     Supabase URL and key (empty = on-device only).
ios/                        iOS plan + Capacitor Bluetooth adapter.
fixtures/                   Shared test vectors (JSON) for checking an iOS port gives the same results.
supabase/schema.sql         Postgres tables + row-level security.
tests/                      76 Node tests (no browser needed); helpers.test.js tests each small helper on its own.
```

## How the pieces talk

```
screen tap --> web/WebApp --> AppCore method (core)
AppCore event --> web/WebApp --> view model (core) --> screen draws it
AppCore --> glove (BleGlove via BleTransport port) / exercise engine / storage + Postgres sync
```

Each app tick (50 ms): the platform calls `AppCore.tick()`, the session advances and sets targets, the glove updates its reading, the session records peaks, and the shell redraws the visible screen. Safety limits, stall detection, the e-stop and the link watchdog run on the glove itself (`RehabGlove.ino`), so a lost Bluetooth link can't leave a finger being pulled.

## Common changes

| To change | Edit |
|---|---|
| Rep timing, safety limit, Bluetooth IDs, goal range | `core/config.js` |
| Add or edit an exercise | `core/domain/exercises.js` |
| The open-hand check (the recovery measurement) | `core/domain/OpenHandCheck.js`, settings in `OPEN_HAND_CHECK` in `core/config.js` |
| How the recovery estimate works | `core/analytics/RecoveryModel.js` |
| Education text | `core/data/learnCards.js` |
| Support new glove hardware | a new `BleTransport` adapter (see `core/ports.js`), or a new `GloveSource` in `core/glove/` |
