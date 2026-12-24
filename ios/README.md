# Building the iOS app

iPhone browsers can't use Web Bluetooth, so the glove needs a real iOS app. The project is already split so most of it carries over.
There are three ways to build it. They reuse different amounts of code:

| Route | What's reused | New work | Good for |
|---|---|---|---|
| **1. Capacitor** (recommended first) | **Everything**: `core/`, `web/` screens and styles | iOS project, `CapacitorBleTransport` (already written here), a bundler | Fastest path to an App Store-ready app; one codebase |
| **2. React Native** | `core/` as is, including view models | New screens in React Native that draw the same view models; BLE adapter with `react-native-ble-plx` | Native-feeling UI while keeping one logic codebase |
| **3. Native Swift / SwiftUI** | The design: same layers, ports, view-model shapes, database, glove protocol; `fixtures/` to check results match | Port `core/` to Swift (it's small and pure logic); SwiftUI screens; CoreBluetooth adapter | Best performance and Apple polish; most work |

## Route 1: Capacitor, step by step (outline)
1. Install Node.js and Xcode on a Mac, and join the free Apple developer program to run on your own iPhone.
2. In this folder:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor-community/bluetooth-le
   npm install -D vite
   npx cap init "Rehab Glove" org.example.rehabglove --web-dir=dist
   npx cap add ios
   ```
3. Make an iOS entry point that is a copy of `web/main.js`, but uses
   `new CapacitorBleTransport()` (from `ios/capacitor/CapacitorBleTransport.js`) instead of `WebBluetoothTransport`.
   Bundle it with Vite into `dist/`.
4. In Xcode, add Bluetooth permission text to `Info.plist`:
   `NSBluetoothAlwaysUsageDescription` = "The app connects to your rehabilitation glove."
5. `npx cap sync ios`, open the project in Xcode, and run it on a connected iPhone.

Nothing in `core/` changes: the glove, exercises, recovery estimate, storage and Supabase sync all work the same,
because the core only talks to Bluetooth through the `BleTransport` port.

## Route 3: porting the core to Swift
Keep the same names and shapes so the two apps stay easy to compare:

| JavaScript (core/) | Swift |
|---|---|
| `AppCore` (EventEmitter) | `@Observable final class AppCore` (or `ObservableObject`) |
| events (`'summary'`, `'tick'`…) | published properties / `AsyncStream` |
| `glove/protocol.js` | `struct FingerPacket { init?(data: Data) }` |
| `domain/ExerciseSession.js` | `final class ExerciseSession` |
| `analytics/RecoveryModel.js` | `struct RecoveryCurve` (same least-squares search) |
| view models (`progressViewModel`…) | `struct ProgressViewModel` built from the same inputs |
| `KeyValueStore` / `BleTransport` ports | Swift `protocol`s with `UserDefaults` / CoreBluetooth implementations |

Load `fixtures/protocol.json`, `fixtures/recovery.json` and `fixtures/viewmodels.json` in XCTest and check the Swift
code produces the same values. That proves the iOS app measures recovery exactly like the web app.
