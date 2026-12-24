import { STORAGE_KEYS } from '../config.js';
import { EventEmitter } from '../events.js';
import { ProfileRepository, SessionRepository } from '../data/repositories.js';

/**
 * Sessions saved on the device first, then copied to the Postgres database when signed in.
 * Works offline: anything not yet uploaded stays marked `synced: false` and is sent on the next sync.
 *
 * Signed out, sessions go to this device's own list. Signed in, each account has its own list on
 * the device, so two people sharing a laptop never see each other's sessions.
 *
 * state.status: 'local' (not signed in) | 'syncing' | 'synced' | 'pending' (waiting to upload) | 'error'
 * Events: 'change' (sessions or state changed)
 */
export class SyncedSessionRepository extends EventEmitter {
  #storage;
  #cloud;
  #guest;
  #local;
  #syncing = null;
  #again = false;

  /** Starts with this device's own list, signed out. */
  constructor({ storage, cloud }) {
    super();
    this.#storage = storage;
    this.#cloud = cloud;
    this.#guest = new SessionRepository(storage, STORAGE_KEYS.sessions);
    this.#local = this.#guest;
    this.state = { status: 'local', lastSyncedAt: null, error: null };
  }

  // ---- same interface as SessionRepository (used by ProgressService and App)
  list() { return this.#local.list(); }

  /** Saves a session on the device, then uploads it if signed in. */
  add(summary) {
    const session = this.#local.add({ ...summary, synced: false });
    this.#changed();
    if (this.#cloud.isSignedIn) this.sync();
    return session;
  }

  // ---- cloud-specific
  get pendingCount() { return this.#local.list().filter((s) => !s.synced).length; }

  /** Sessions saved on this device while signed out (only meaningful when signed in). */
  get deviceOnlyCount() { return this.#cloud.isSignedIn ? this.#guest.list().length : 0; }

  /** Call when the signed-in user changes (null = signed out). */
  async setUser(user) {
    this.#local = user ? new SessionRepository(this.#storage, `${STORAGE_KEYS.sessions}:${user.id}`) : this.#guest;
    this.state = { status: user ? 'pending' : 'local', lastSyncedAt: null, error: null };
    this.#changed();
    if (user) await this.sync();
  }

  /** Move sessions saved while signed out into the signed-in account, then upload them. */
  async moveDeviceSessionsToAccount() {
    if (!this.#cloud.isSignedIn) return 0;
    const moving = this.#guest.list();
    const known = new Set(this.#local.list().map((s) => s.id));
    const merged = [...this.#local.list(), ...moving.filter((s) => !known.has(s.id)).map((s) => ({ ...s, synced: false }))];
    this.#local.replaceAll(merged);
    this.#guest.clear();
    this.#changed();
    await this.sync();
    return moving.length;
  }

  /** Upload unsynced sessions, then download everything in the account. Safe to call any time. */
  async sync() {
    if (!this.#cloud.isSignedIn) return;
    if (this.#syncing) { this.#again = true; return this.#syncing; }
    this.#syncing = this.#runSync().finally(() => {
      this.#syncing = null;
      if (this.#again) { this.#again = false; this.sync(); }
    });
    return this.#syncing;
  }

  /** One sync: upload what's waiting, then download the account's sessions and merge them. */
  async #runSync() {
    const repo = this.#local;
    this.#setState({ status: 'syncing', error: null });
    try {
      const unsynced = repo.list().filter((s) => !s.synced);
      await this.#cloud.upsertSessions(unsynced);
      repo.markSynced(unsynced.map((s) => s.id));

      const remote = await this.#cloud.fetchSessions();
      if (repo !== this.#local) return;            // user changed while syncing
      const remoteIds = new Set(remote.map((s) => s.id));
      const stillLocal = repo.list().filter((s) => !s.synced && !remoteIds.has(s.id));
      repo.replaceAll([...remote, ...stillLocal]);
      this.#setState({ status: stillLocal.length ? 'pending' : 'synced', lastSyncedAt: new Date().toISOString() });
    } catch (err) {
      this.#setState({ status: 'error', error: err?.message ?? String(err) });
    }
  }

  /** Updates the sync state and tells listeners. */
  #setState(patch) {
    this.state = { ...this.state, ...patch };
    this.#changed();
  }

  /** Tells listeners the sessions or sync state changed. */
  #changed() { this.emit('change', this); }
}

/**
 * Patient profile kept on the device and in the "profiles" table when signed in.
 * Each account has its own profile on the device, like sessions, so one person never sees or
 * inherits another person's name, hand or goal. On sign-in the account's saved profile wins;
 * a new account starts from the default profile and uploads it.
 * Events: 'change' (profile)
 */
export class SyncedProfileRepository extends EventEmitter {
  #storage;
  #guest;
  #local;
  #cloud;
  #timer = null;

  /**
   * @param local    this device's own profile (used when nobody is signed in)
   * @param storage  KeyValueStore for each account's profile (omit to share `local`, as in old tests)
   */
  constructor({ local, cloud, storage = null }) {
    super();
    this.#guest = local;
    this.#local = local;
    this.#cloud = cloud;
    this.#storage = storage;
  }

  /** The current person's profile. */
  get() { return this.#local.get(); }

  /** Saves profile changes on the device, then uploads them shortly after (when signed in). */
  update(patch) {
    const profile = this.#local.update(patch);
    if (this.#cloud.isSignedIn) this.#uploadSoon();
    return profile;
  }

  /** Sends a waiting profile change now. Call before signing out, while the account is still signed in. */
  async flush() {
    if (!this.#timer) return;
    clearTimeout(this.#timer);
    this.#timer = null;
    if (this.#cloud.isSignedIn) await this.#cloud.upsertProfile(this.#local.get());
  }

  /** Switches to the signed-in person's profile (null = this device's own), then syncs it. */
  async setUser(user) {
    clearTimeout(this.#timer);                     // never send one person's profile to another account
    this.#timer = null;
    this.#local = this.#profileFor(user);
    this.emit('change', this.get());
    if (user) await this.#syncWithAccount();
  }

  /** The on-device profile for this person. */
  #profileFor(user) {
    if (!user || !this.#storage) return this.#guest;
    return new ProfileRepository(this.#storage, `${STORAGE_KEYS.profile}:${user.id}`);
  }

  /** Loads the account's saved profile, or uploads this person's profile if the account has none. */
  async #syncWithAccount() {
    const local = this.#local;
    try {
      const remote = await this.#cloud.fetchProfile();
      if (local !== this.#local) return;           // person changed while loading
      if (!remote) return await this.#cloud.upsertProfile(local.get());
      local.update(remote);
      this.emit('change', this.get());
    } catch (err) {
      console.warn('Profile sync failed', err);
    }
  }

  /** Uploads the profile 0.8 s after the last change, so typing a name sends one update. */
  #uploadSoon() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#cloud.upsertProfile(this.#local.get()).catch((e) => console.warn('Profile not saved to cloud', e));
    }, 800);
  }
}
