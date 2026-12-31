# Rehab Glove App: Architecture

The app is split so the same logic serves the web app now and the iOS app later.
**Everything that decides what the app does lives in `core/`, and `core/` never touches the browser.**
Each platform only adds a thin shell: adapters for its hardware and storage, and screens that draw.

```mermaid
flowchart TB
  subgraph Platform["Platform shell (one per platform)"]
    direction LR
    Screens["Screens<br/>web/components (HTML/SVG)<br/>iOS: SwiftUI or same web UI"]
    Shell["Shell<br/>web/WebApp.js<br/>iOS: AppDelegate / view controllers"]
    Adapters["Adapters<br/>web/adapters<br/>ios/capacitor"]
  end
  subgraph Core["core/ (shared, no browser code)"]
    direction LR
    VM["View models<br/>screen-ready data"]
    Orchestration["AppCore + AccountCore<br/>app behaviour, events"]
    Domain["Domain<br/>glove protocol, exercises,<br/>recovery math, storage, sync"]
    Ports["Ports<br/>KeyValueStore, BleTransport,<br/>cloud client"]
  end
  Screens -->|taps| Shell
  Shell -->|calls methods| Orchestration
  Orchestration -->|events| Shell
  Shell -->|state| VM
  VM -->|display data| Screens
  Orchestration --> Domain
  Domain --> Ports
  Adapters -.implements.-> Ports
```

## The rule that makes reuse work
1. **Core decides, platforms draw.** No text, number formatting or calculation is done in a screen. Screens draw a view model.
2. **The core reaches the outside only through ports** (`core/ports.js`): storage, Bluetooth, the cloud client, and a clock tick. A test (`tests/core.test.js`) fails if anyone uses `document`, `window`, `navigator`, `localStorage` or `location` in `core/`.
3. **Platforms import only `core/index.js`.** It's the single public API, so internal files can be reorganised without breaking a platform.
4. **Small, commented functions.** Every function and method has a one-line comment saying what it does, and none is longer than 20 lines. Pure helpers (curve fit steps, chart sizing, summary maths, account text) are exported so `tests/helpers.test.js` can test each one alone.

## Folder map

| Folder | What's inside | Reused on iOS? |
|---|---|---|
| `core/AppCore.js` | App behaviour: glove choice, exercise run, summary, calibration, profile. Emits events. | **Yes**, as is (Capacitor/React Native) or as the spec for a Swift port |
| `core/AccountCore.js` | Sign-in and cloud sync behaviour. Emits `user` when a different person signs in or out; `createRehabCore` then calls `AppCore.resetForUser()` so nothing carries over between people | Yes |
| `core/ports.js` | Platform plug-in interfaces + in-memory test versions | Yes (the contract each platform implements) |
| `core/glove/` | Glove protocol (packets, commands), simulated glove, Bluetooth glove | Yes |
| `core/domain/` | Exercise catalogue and the exercise session engine | Yes |
| `core/analytics/` | Session summary, recovery curve fit and projection, progress queries | Yes |
| `core/data/` | Saved sessions, profile, settings, example data, education cards | Yes |
| `core/sync/` | Supabase (Postgres) client wrapper and offline-first sync | Yes |
| `core/viewmodels/` | Screen-ready data: text, percentages, chart points in real units | Yes |
| `core/strings.js` | User-facing messages shared by all platforms | Yes |
| `web/adapters/` | localStorage store, Web Bluetooth transport | No (web only) |
| `web/components/` | HTML/SVG screens that draw view models | Only with the Capacitor route |
| `web/WebApp.js`, `web/main.js` | Web shell: wires components to the core | Only with the Capacitor route |
| `ios/` | iOS plan and the Capacitor Bluetooth adapter | — |
| `fixtures/` | Shared test vectors (JSON) for checking a port matches | Yes |
| `supabase/schema.sql` | Database tables and security rules | Yes, same database |

## Reusable components

**Ports (implement once per platform)**

| Port | Web | iOS (Capacitor) | iOS (native Swift) |
|---|---|---|---|
| `KeyValueStore` | `LocalStorageStore` | `LocalStorageStore` (web view storage) | `UserDefaults` |
| `BleTransport` | `WebBluetoothTransport` | `CapacitorBleTransport` | CoreBluetooth `CBCentralManager` |
| Cloud client | supabase-js from CDN | supabase-js from npm | `supabase-swift` |
| Clock tick | `setInterval` | `setInterval` | `Timer` / `CADisplayLink` |

**View models (one per screen area)**

| View model | Feeds | iOS SwiftUI equivalent |
|---|---|---|
| `headerViewModel(glove, profile)` | header pills, patient line | top bar |
| `liveFingersViewModel(reading, session)` | five live bars | `HStack` of bars |
| `setupViewModel`, `runningViewModel`, `summaryViewModel` | exercise setup, running, summary | exercise screens |
| `progressViewModel(service, {finger, goal})` | tiles, chips, both charts, projection, history | Swift Charts + list |
| `gloveStatusViewModel`, `calibrationViewModel`, `readingsViewModel` | Glove tab | settings-style form |
| `accountViewModel(snapshot)` | Account tab, sync pill | account screen |
| `loginViewModel(snapshot)` | Sign-in screen shown before the app (locked, form, notice, on-device option) | sign-in screen |

Chart view models are in **real units** (days and percent), not pixels, so SVG and Swift Charts can both draw them.

**Events from AppCore**

`glove`, `calibration`, `session` (start/update/end), `summary`, `profile`, `progress`, `notice`, `bluetoothHelp`, `tick`.
A platform listens, builds the view model, and redraws. Taps call `startExercise`, `stopExercise`, `saveSummary`,
`discardSummary`, `useSource`, `connectGlove`, `calibrate`, `resetGloveFlags`, `updateProfile`, `setShowExamples`.

## Starting the core on any platform
```js
import { createRehabCore } from './core/index.js';
const core = createRehabCore({
  store: myKeyValueStore,          // web: new LocalStorageStore()
  bleTransport: myBleTransport,    // web: new WebBluetoothTransport()
  cloud: { url, anonKey, createClient, emailRedirectTo },
});
core.app.on('summary', (s) => /* draw summaryViewModel(s) */ null);
core.app.start('demo');
setInterval(() => core.app.tick(Date.now()), 50);
```

## Testing
`npm test` runs 29 tests in Node with no browser: domain logic, cloud sync against an in-memory database,
AppCore driving a fake Bluetooth glove, every view model, and the no-browser-code rule.
`node tools/make-fixtures.mjs` writes `fixtures/*.json`, so a Swift port can prove it decodes packets and
fits recovery curves exactly like this code.

## Sign-in and per-person data

The app opens on a sign-in screen (`web/components/LoginView.js`, drawn from `loginViewModel`) and
stays hidden until someone signs in. Everything a person creates is kept under their account:

| Data | On the device | In the database |
|---|---|---|
| Sessions (recovery records) | `rg_sessions:<user id>` | `sessions` table, `user_id` + row-level security |
| Profile (name, hand, goal) | `rg_profile:<user id>` | `profiles` table, `user_id` + row-level security |

A new account starts from the default profile; it never takes over another person's profile or
sessions. When the person changes, any running exercise or unsaved summary is dropped. Signing out
first sends any profile edit that is still waiting, then returns to the sign-in screen.
Before Supabase is set up, the sign-in screen explains this and offers **Use on this device**.

## How recovery is measured

Every exercise ends with the **open-hand check** (`core/domain/OpenHandCheck.js`). The motors are
switched off (`MODE:R`, which also lets all the string out), the app waits until the springs are
unhooked and Continue is tapped, then guides three tries: make a loose fist, then open the hand as
wide as possible. For each finger, opening % = 100 - the lowest bend reached while opening
(100 = as open as the calibrated "open" position). The widest try is saved with the session as
`handOpening` (database column `hand_opening`).

Only these checks feed recovery tracking: the Progress chart, the line of best fit
(`range(t) = A - (A - B)e^(-kt)`, fitted in `RecoveryModel.js`) and the time-to-goal estimate.
Because it is the same unassisted test every time, the points are comparable from day to day, and
each new check makes the fitted curve more reliable. Exercise data (active range, glove help) is
still saved, but it is not shown or used for the estimate: the glove can't measure the motor's
force, so splitting a movement into own effort and glove help is only an estimate. Sessions stopped before the check, and
sessions saved before this change, add no point to the chart.

## Glove design: motors open, springs close

The motors' strings run along the back of the fingers and pull them **open**; springs on the palm
side pull them **closed** (after a stroke the hand usually stays closed, so opening is what needs
help). The flex sensors stay on the back. Bend % is unchanged (0 = open, 100 = fist), and so is the
Bluetooth protocol: the app sends target bend %, and the glove pulls a finger open when it is more
bent than its target.

| Where | What follows from the design |
|---|---|
| `core/config.js` | Rep phases `open -> hold -> close -> rest`; `SAFETY.minBendPercent` (never pull a finger straighter than this) |
| `core/domain/exercises.js` | Opening exercises: Open hand, Finger by finger, Thumb out. Older sessions keep readable names (`exerciseName`) |
| `core/domain/ExerciseSession.js` | Targets go from 100 (relaxed) down to the open target and back; each rep records lowest bend, lowest own bend, highest bend |
| `core/analytics/SessionSummarizer.js` | Saved per session: hand opening from the check, independence; also own opening and glove help (estimates, saved but not shown) |
| `core/viewmodels/liveViewModel.js` | Live bars show opening % (100 - bend) |
| `core/glove/SimulatedGlove.js` | Demo patient whose hand rests closed and opens part of the way |
| `supabase/upgrade-2026-12.sql` | Allows the new exercise names and adds `hand_opening` to an existing database |
| `supabase/upgrade-2027-01.sql` | Adds `hand_answers` (the hand questions) to an existing database |

## How far the glove opens: hand questions and opening limits

Four questions on the Glove tab (`HAND_QUESTIONS` in `core/domain/openingLimits.js`) pick a starting
level; the most cautious answer wins. Until they are answered the app uses level 1.

| Answer | Points to |
|---|---|
| Opens all the way / halfway / a little / not at all | Level 4 / 3 / 2 / 1 |
| Some tightness | no higher than level 3 |
| Very tight, or hurts a little | no higher than level 2 |
| Stroke more than a year ago | one level lower |
| Fingers can't be opened, or opening hurts | motors off: Passive mode is blocked, On my own still works |
| Stroke less than 3 months ago | warning: get a doctor's or therapist's OK |

Levels 1–4 open the fingers to 40 / 60 / 75 / 90 % (`OPENING_LIMIT` in `core/config.js`). After that
each finger's limit is its own opening in the last saved open-hand check + 10, never below the
starting level and never above 90 %. `openTargets()` turns a limit into a bend target
(bend = 100 - limit, and never below `SAFETY.minBendPercent`). The answers are saved in the profile
(`hand_answers` column; run `supabase/upgrade-2027-01.sql` on an existing database).

Calibration is separate: do it once and keep it, so recovery numbers stay comparable. The opening
limits, not calibration, control how far the glove opens. The levels are this project's own cautious
design, not a medical standard.

**Setup checklist.** Until the glove is calibrated and the hand questions are answered, the Exercise
tab shows a "Before the first exercise" card (`setupChecklistViewModel`) whose buttons jump to the
right panel on the Glove tab. The date of the last full calibration is remembered on the device
(`SettingsRepository.calibratedAt`; the glove itself also keeps its calibration). A real glove won't
start Passive mode until it has been calibrated; the demo glove doesn't need calibrating.

**Reps wait for the flex sensors.** The opening phase of each rep doesn't end on its timer alone: it
waits until the worked fingers are within `FINGER_SYNC.tolerance` (8 %) of their target, for at most
`FINGER_SYNC.maxWait` (5 s) extra, then the hold starts. So the glove never switches from opening to
letting go while the finger has barely moved, and the hold time counts from when the hand is really open.
