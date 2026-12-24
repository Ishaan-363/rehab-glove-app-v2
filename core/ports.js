/**
 * Ports: the only ways the core reaches the outside world.
 * Each platform supplies its own implementation (web: web/adapters, iOS: ios/), and the
 * core never touches browser or phone APIs directly. In-memory versions are included for tests.
 *
 * ── KeyValueStore ─────────────────────────────────────────────────────────────
 *   get(key, fallback) -> value     never throws; returns fallback when missing or unreadable
 *   set(key, value)    -> boolean   stores any JSON-serialisable value; never throws
 *   Web: localStorage.  iOS (Capacitor): localStorage in the web view.  Native iOS: UserDefaults.
 *
 * ── BleTransport ──────────────────────────────────────────────────────────────
 *   isAvailable() -> boolean
 *   connect({ serviceUuid, onDisconnect }) -> Promise<BleConnection>
 *       shows the system device picker filtered to serviceUuid, connects, and returns:
 *       BleConnection.subscribe(characteristicUuid, onData(DataView)) -> Promise
 *       BleConnection.write(characteristicUuid, Uint8Array)           -> Promise
 *       BleConnection.disconnect()
 *   Throws BluetoothUnavailableError or NoDeviceSelectedError (core/glove/errors.js).
 *   Web: Web Bluetooth.  iOS (Capacitor): @capacitor-community/bluetooth-le.  Native: CoreBluetooth.
 *
 * ── Cloud client factory ──────────────────────────────────────────────────────
 *   createClient(url, anonKey, options) -> Supabase client (supabase-js v2 API)
 *   Web: global from the CDN script.  React Native / Capacitor: import from '@supabase/supabase-js'.
 *
 * ── Timing ────────────────────────────────────────────────────────────────────
 *   The platform calls AppCore.tick(nowMs) about every 50 ms (setInterval, CADisplayLink, …).
 */

/** In-memory KeyValueStore for tests and previews. */
export class MemoryStore {
  #items = new Map();

  /** Returns the stored value, or `fallback` if it's missing or unreadable. */
  get(key, fallback) {
    if (!this.#items.has(key)) return fallback;
    try {
      return JSON.parse(this.#items.get(key));
    } catch {
      return fallback;
    }
  }

  /** Stores a value as JSON. */
  set(key, value) {
    this.#items.set(key, JSON.stringify(value));
    return true;
  }
}

/** In-memory BleTransport for tests: records writes, lets a test push notifications. */
export class FakeBleTransport {
  /** Starts disconnected, with no writes recorded. */
  constructor() {
    this.writes = [];
    this.connected = false;
    this.handlers = new Map();
    this.onDisconnect = null;
  }

  /** The fake transport is always available. */
  isAvailable() { return true; }

  /** Pretends to connect and returns a connection that records every write. */
  async connect({ onDisconnect }) {
    this.connected = true;
    this.onDisconnect = onDisconnect;
    const self = this;
    return {
      async subscribe(uuid, onData) { self.handlers.set(uuid, onData); },
      async write(uuid, bytes) { self.writes.push({ uuid, text: new TextDecoder().decode(bytes) }); },
      disconnect() { self.connected = false; },
    };
  }

  /** Test helper: deliver a notification as if it came from the glove. */
  push(uuid, dataView) { this.handlers.get(uuid)?.(dataView); }

  /** Test helper: simulate the glove going out of range. */
  drop() { this.connected = false; this.onDisconnect?.(); }
}
