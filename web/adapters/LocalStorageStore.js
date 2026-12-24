/**
 * KeyValueStore for the browser, backed by localStorage (see core/ports.js).
 * Never throws: storage can be missing or blocked (private windows, previews).
 */
export class LocalStorageStore {
  #backend;

  /** Uses the browser's localStorage, or nothing if storage is blocked. */
  constructor(backend) {
    try {
      this.#backend = backend ?? globalThis.localStorage ?? null;
    } catch {
      this.#backend = null;
    }
  }

  /** Returns the stored value, or `fallback` if it's missing, unreadable or blocked. */
  get(key, fallback) {
    try {
      const raw = this.#backend?.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  /** Stores a value as JSON; returns false if storage is blocked. */
  set(key, value) {
    try {
      this.#backend?.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}
