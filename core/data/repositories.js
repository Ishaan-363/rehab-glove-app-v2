import { DEFAULT_PROFILE, PROJECTION, STORAGE_KEYS } from '../config.js';
import { normalizeAnswers } from '../domain/openingLimits.js';
import { clamp } from '../util.js';

/** A unique id for a saved session. */
export const newId = () => (globalThis.crypto?.randomUUID?.() ?? `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/**
 * Saved session summaries on this device (newest last).
 * Each session has an id, and `synced: true` once it is stored in the cloud database.
 * `key` lets each signed-in account keep its own copy on a shared device.
 */
export class SessionRepository {
  #storage;
  #key;
  #sessions;

  /** Loads this list from storage; `key` keeps each account's list separate. */
  constructor(storage, key = STORAGE_KEYS.sessions) {
    this.#storage = storage;
    this.#key = key;
    const stored = storage.get(key, []);
    this.#sessions = Array.isArray(stored) ? stored : [];
    // older saves had no id: give them one so they can be synced
    if (this.#sessions.some((x) => !x.id)) {
      this.#sessions = this.#sessions.map((x) => (x.id ? x : { ...x, id: newId() }));
      this.#save();
    }
  }

  /** The storage key this list is saved under. */
  get key() { return this.#key; }

  /** A copy of all sessions, oldest first. */
  list() {
    return this.#sessions.slice();
  }

  /** Saves a new session (giving it an id if needed) and returns it. */
  add(summary) {
    const session = { ...summary, id: summary.id ?? newId(), example: false, synced: !!summary.synced };
    this.#sessions.push(session);
    this.#save();
    return session;
  }

  /** Replaces the whole list, for example after downloading from the cloud. */
  replaceAll(sessions) {
    this.#sessions = sessions.slice();
    this.#save();
  }

  /** Marks these sessions as saved in the cloud database. */
  markSynced(ids) {
    const set = new Set(ids);
    this.#sessions = this.#sessions.map((x) => (set.has(x.id) ? { ...x, synced: true } : x));
    this.#save();
  }

  /** Deletes every session in this list. */
  clear() {
    this.#sessions = [];
    this.#save();
  }

  /** Writes the list to storage. */
  #save() {
    this.#storage.set(this.#key, this.#sessions);
  }
}

/**
 * Patient profile: name, hand wearing the glove, range-of-motion goal, answers to the hand questions.
 * `key` lets each signed-in account keep its own profile on a shared device.
 */
export class ProfileRepository {
  #storage;
  #key;
  #profile;

  /** Loads the saved profile, filling any gaps with defaults. */
  constructor(storage, key = STORAGE_KEYS.profile) {
    this.#storage = storage;
    this.#key = key;
    this.#profile = ProfileRepository.normalize({ ...DEFAULT_PROFILE, ...storage.get(key, {}) });
  }

  /** Makes sure name, hand, goal and hand-question answers are valid (goal kept within the allowed range). */
  static normalize(p) {
    return {
      name: typeof p.name === 'string' ? p.name : DEFAULT_PROFILE.name,
      hand: p.hand === 'left' ? 'left' : 'right',
      goal: clamp(Math.round(Number(p.goal) || DEFAULT_PROFILE.goal), PROJECTION.minGoal, PROJECTION.maxGoal),
      answers: normalizeAnswers(p.answers),
    };
  }

  /** A copy of the current profile. */
  get() {
    return { ...this.#profile };
  }

  /** Changes some profile fields, saves them, and returns the new profile. */
  update(patch) {
    this.#profile = ProfileRepository.normalize({ ...this.#profile, ...patch });
    this.#storage.set(this.#key, this.#profile);
    return this.get();
  }
}

/** Small per-viewer preferences. */
export class SettingsRepository {
  #storage;
  /** Keeps a reference to storage. */
  constructor(storage) { this.#storage = storage; }
  /** Whether the Progress tab shows the example history (on by default). */
  get showExamples() { return this.#storage.get(STORAGE_KEYS.showExamples, true) !== false; }
  /** Turns the example history on or off and remembers the choice. */
  set showExamples(value) { this.#storage.set(STORAGE_KEYS.showExamples, !!value); }
  /** When the glove was last fully calibrated on this device (ISO date), or null if never. */
  get calibratedAt() { return this.#storage.get(STORAGE_KEYS.calibratedAt, null); }
  /** Remembers when the glove was fully calibrated. */
  set calibratedAt(iso) { this.#storage.set(STORAGE_KEYS.calibratedAt, iso); }
}
