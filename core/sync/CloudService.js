import { EventEmitter } from '../events.js';
import { profileToRow, rowToProfile, rowToSession, sessionToRow } from './rowMapping.js';

/**
 * Connection to the Supabase (Postgres) database: sign-in and the two tables.
 * All database access goes through here, so the rest of the app never touches Supabase directly.
 *
 * status: 'not-configured' (no URL/key in cloudConfig.js)
 *         'unavailable'    (the Supabase library could not load, e.g. offline)
 *         'signed-out' | 'signed-in'
 * Events: 'auth' (user or null)
 */
export class CloudService extends EventEmitter {
  #client = null;
  #user = null;
  #ready = false;

  /**
   * @param url, anonKey      from the Supabase project (empty = cloud turned off)
   * @param createClient      supabase-js createClient (injected by the platform layer)
   * @param emailRedirectTo   where confirmation emails send people back to (the app's address)
   */
  constructor({ url, anonKey, createClient, emailRedirectTo } = {}) {
    super();
    this.emailRedirectTo = emailRedirectTo;
    this.configured = !!(url && anonKey);
    if (this.configured && typeof createClient === 'function') {
      try {
        this.#client = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
      } catch (err) {
        console.warn('Could not start Supabase', err);
      }
    }
  }

  /** 'not-configured', 'unavailable', 'signed-out' or 'signed-in'. */
  get status() {
    if (!this.configured) return 'not-configured';
    if (!this.#client) return 'unavailable';
    return this.#user ? 'signed-in' : 'signed-out';
  }

  /** The signed-in user, or null. */
  get user() { return this.#user; }
  /** True when someone is signed in. */
  get isSignedIn() { return !!this.#user; }
  /** True once init() has finished checking for a saved sign-in. */
  get ready() { return this.#ready; }

  /** Restore a saved sign-in and listen for sign-in changes. */
  async init() {
    if (!this.#client) { this.#ready = true; return; }
    try {
      const { data } = await this.#client.auth.getSession();
      this.#setUser(data?.session?.user ?? null, true);
    } catch (err) {
      console.warn('Could not restore sign-in', err);
    }
    this.#client.auth.onAuthStateChange((_event, session) => this.#setUser(session?.user ?? null));
    this.#ready = true;
  }

  /** Records the signed-in user and tells listeners when it changes. */
  #setUser(user, force = false) {
    const changed = (user?.id ?? null) !== (this.#user?.id ?? null);
    this.#user = user;
    if (changed || force) this.emit('auth', user);
  }

  // ---------------------------------------------------------------- accounts
  async signIn(email, password) {
    const { error } = await this.#requireClient().auth.signInWithPassword({ email, password });
    if (error) throw new Error(friendlyAuthError(error));
  }

  /** Returns { needsConfirmation } when Supabase is set to confirm email addresses. */
  async signUp(email, password) {
    const { data, error } = await this.#requireClient().auth.signUp({ email, password, options: { emailRedirectTo: this.emailRedirectTo } });
    if (error) throw new Error(friendlyAuthError(error));
    return { needsConfirmation: !data?.session };
  }

  /** Signs out of the account. */
  async signOut() {
    await this.#requireClient().auth.signOut();
    this.#setUser(null);
  }

  // ---------------------------------------------------------------- sessions table
  async fetchSessions() {
    const { data, error } = await this.#requireUser().from('sessions').select('*').order('recorded_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(rowToSession);
  }

  /** Uploads sessions; ones already in the database are skipped. */
  async upsertSessions(sessions) {
    if (!sessions.length) return;
    const rows = sessions.map((s) => sessionToRow(s, this.#user.id));
    const { error } = await this.#requireUser().from('sessions').upsert(rows, { onConflict: 'user_id,client_id', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }

  // ---------------------------------------------------------------- profiles table
  async fetchProfile() {
    const { data, error } = await this.#requireUser().from('profiles').select('*').eq('user_id', this.#user.id).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? rowToProfile(data) : null;
  }

  /** Saves the profile to the database (creates or updates it). */
  async upsertProfile(profile) {
    const { error } = await this.#requireUser().from('profiles').upsert(profileToRow(profile, this.#user.id), { onConflict: 'user_id' });
    if (error) throw new Error(error.message);
  }

  /** The Supabase client, or an error if cloud storage isn't available here. */
  #requireClient() {
    if (!this.#client) throw new Error('Cloud storage is not available on this page.');
    return this.#client;
  }

  /** The client, or an error if nobody is signed in. */
  #requireUser() {
    const client = this.#requireClient();
    if (!this.#user) throw new Error('Sign in first.');
    return client;
  }
}

/** Turns Supabase sign-in errors into plain messages. */
function friendlyAuthError(error) {
  const msg = (error?.message ?? '').toLowerCase();
  if (msg.includes('invalid login')) return 'Wrong email or password.';
  if (msg.includes('email not confirmed')) return 'Confirm your email first: check your inbox for the link.';
  if (msg.includes('already registered')) return 'That email already has an account. Sign in instead.';
  if (msg.includes('password')) return error.message;
  return error?.message || 'Something went wrong. Try again.';
}
