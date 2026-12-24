import { EventEmitter } from './events.js';
import { MESSAGES } from './strings.js';

/**
 * Sign-in and cloud sync without a user interface.
 *
 * Events
 *   'change' (snapshot)   account or sync state changed: pass it to accountViewModel()
 *   'notice' ({text})     short success message
 *   'error'  (message)    a sign-in or sync action failed ('' clears it)
 *   'busy'   (boolean)    an action is running
 *   'user'   (user|null)  a different person signed in or out (their data is loaded)
 */
export class AccountCore extends EventEmitter {
  #onDevice = false;

  /** Needs the cloud service and the synced session and profile storage. */
  constructor({ cloud, sessions, profile }) {
    super();
    Object.assign(this, { cloud, sessions, profile });
  }

  /** Everything a screen needs to draw the account state. */
  get snapshot() {
    return {
      cloudStatus: this.cloud.status,
      user: this.cloud.user,
      syncState: this.sessions.state,
      pending: this.sessions.pendingCount,
      deviceOnly: this.sessions.deviceOnlyCount,
      ready: this.cloud.ready,
      onDevice: this.#onDevice,
    };
  }

  /** Listens for sign-in changes, restores a saved sign-in, and sends the first snapshot to the screen. */
  async start() {
    this.cloud.on('auth', async (user) => {
      await this.sessions.setUser(user);
      await this.profile.setUser(user);
      this.emit('user', user);
      this.#changed();
    });
    this.sessions.on('change', () => this.#changed());
    this.#changed();
    await this.cloud.init();
    this.#changed();
  }

  /** Signs in with email and password. */
  signIn(email, password) { return this.#run(() => this.cloud.signIn(email, password), MESSAGES.signedIn); }

  /** Creates an account; tells the user if they must confirm their email first. */
  signUp(email, password) {
    return this.#run(async () => {
      const { needsConfirmation } = await this.cloud.signUp(email, password);
      this.emit('notice', { text: needsConfirmation ? MESSAGES.accountCreatedConfirm : MESSAGES.accountCreated });
    });
  }

  /**
   * Use the app without an account. Only allowed while cloud backup can't be used (not set up yet,
   * or the database library couldn't load), so the app still works before Supabase is set up.
   */
  useOnThisDevice() {
    if (this.cloud.status === 'signed-out' || this.cloud.status === 'signed-in') return;
    this.#onDevice = true;
    this.#changed();
  }

  /** Signs out; the app goes back to the sign-in screen. */
  signOut() {
    return this.#run(async () => {
      await this.profile.flush?.();                // don't lose a profile edit made just before
      await this.cloud.signOut();
    }, MESSAGES.signedOut);
  }
  /** Uploads waiting sessions and downloads the account's sessions now. */
  syncNow() { return this.#run(() => this.sessions.sync()); }

  /** Copies sessions saved on this device (before sign-in) into the account. */
  moveDeviceSessions() {
    return this.#run(async () => {
      const n = await this.sessions.moveDeviceSessionsToAccount();
      this.emit('notice', { text: MESSAGES.sessionsMoved(n) });
    });
  }

  /** Runs one account action: shows busy, catches errors as messages, and shows success text. */
  async #run(task, successText) {
    this.emit('busy', true);
    this.emit('error', '');
    try {
      await task();
      if (successText) this.emit('notice', { text: successText });
    } catch (err) {
      this.emit('error', err?.message ?? String(err));
    } finally {
      this.emit('busy', false);
      this.#changed();
    }
  }

  /** Sends the latest account snapshot to the screen. */
  #changed() { this.emit('change', this.snapshot); }
}
