// Tests for cloud sync, using an in-memory stand-in for the Supabase database.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { rowToSession, sessionToRow } from '../core/sync/rowMapping.js';
import { SyncedProfileRepository, SyncedSessionRepository } from '../core/sync/SyncedRepositories.js';
import { MemoryStore } from '../core/ports.js';
import { ProfileRepository } from '../core/data/repositories.js';

class FakeCloud {
  constructor() { this.user = null; this.rows = new Map(); this.fail = false; this.profiles = new Map(); this.uploads = 0; }
  get isSignedIn() { return !!this.user; }
  signInAs(id) { this.user = { id, email: `${id}@example.com` }; }
  async upsertSessions(sessions) {
    if (this.fail) throw new Error('Network error');
    for (const s of sessions) {
      const key = `${this.user.id}/${s.id}`;
      if (!this.rows.has(key)) { this.rows.set(key, sessionToRow(s, this.user.id)); this.uploads++; }
    }
  }
  async fetchSessions() {
    if (this.fail) throw new Error('Network error');
    return [...this.rows.values()].filter((r) => r.user_id === this.user.id).map(rowToSession);
  }
  async fetchProfile() { return this.profiles.get(this.user.id) ?? null; }
  async upsertProfile(p) { this.profiles.set(this.user.id, { ...p }); }
}

const summary = (n) => ({
  date: new Date(Date.UTC(2027, 0, n)).toISOString(), exercise: 'range', mode: 'active', reps: 5, durationSec: 40.4,
  activeRange: [40 + n, 50, 50, 50, null], assistPct: [0, 0, 0, 0, null], independence: null,
});

function setup() {
  const storage = new MemoryStore();
  const cloud = new FakeCloud();
  return { storage, cloud, repo: new SyncedSessionRepository({ storage, cloud }) };
}

test('row mapping round-trips a session', () => {
  const s = { ...summary(3), id: 'abc', stoppedEarly: false };
  const back = rowToSession(sessionToRow(s, 'u1'));
  assert.equal(back.id, 'abc');
  assert.deepEqual(back.activeRange, [43, 50, 50, 50, null]);
  assert.equal(back.durationSec, 40);
  assert.equal(back.synced, true);
});

test('signed out: sessions stay on the device and nothing uploads', async () => {
  const { repo, cloud } = setup();
  repo.add(summary(1));
  await repo.sync();
  assert.equal(repo.list().length, 1);
  assert.equal(cloud.uploads, 0);
  assert.equal(repo.state.status, 'local');
});

test('signed in: a new session uploads and is marked synced', async () => {
  const { repo, cloud } = setup();
  cloud.signInAs('u1');
  await repo.setUser(cloud.user);
  repo.add(summary(1));
  await repo.sync();
  assert.equal(cloud.uploads, 1);
  assert.equal(repo.pendingCount, 0);
  assert.equal(repo.state.status, 'synced');
});

test('offline: sessions wait, then upload once on the next sync, never twice', async () => {
  const { repo, cloud } = setup();
  cloud.signInAs('u1');
  await repo.setUser(cloud.user);
  cloud.fail = true;
  repo.add(summary(1));
  repo.add(summary(2));
  await repo.sync();
  assert.equal(repo.state.status, 'error');
  assert.equal(repo.pendingCount, 2);
  cloud.fail = false;
  await repo.sync();
  await repo.sync();
  assert.equal(cloud.uploads, 2);
  assert.equal(repo.pendingCount, 0);
  assert.equal(repo.list().length, 2);
});

test('another device: signing in downloads the account history', async () => {
  const shared = new FakeCloud();
  const a = new SyncedSessionRepository({ storage: new MemoryStore(), cloud: shared });
  shared.signInAs('u1');
  await a.setUser(shared.user);
  a.add(summary(1)); a.add(summary(2));
  await a.sync();
  const b = new SyncedSessionRepository({ storage: new MemoryStore(), cloud: shared });
  await b.setUser(shared.user);
  assert.equal(b.list().length, 2);
});

test('accounts are kept apart on a shared device', async () => {
  const { repo, cloud } = setup();
  cloud.signInAs('u1');
  await repo.setUser(cloud.user);
  repo.add(summary(1));
  await repo.sync();
  cloud.signInAs('u2');
  await repo.setUser(cloud.user);
  assert.equal(repo.list().length, 0);
  cloud.user = null;
  await repo.setUser(null);
  assert.equal(repo.list().length, 0);   // device list had nothing
});

test('sessions saved while signed out can be moved into an account', async () => {
  const { repo, cloud } = setup();
  repo.add(summary(1)); repo.add(summary(2));
  cloud.signInAs('u1');
  await repo.setUser(cloud.user);
  assert.equal(repo.list().length, 0);
  assert.equal(repo.deviceOnlyCount, 2);
  const moved = await repo.moveDeviceSessionsToAccount();
  assert.equal(moved, 2);
  assert.equal(repo.deviceOnlyCount, 0);
  assert.equal(repo.list().length, 2);
  assert.equal(cloud.uploads, 2);
});

test('profile: the account\'s saved profile wins on sign-in', async () => {
  const cloud = new FakeCloud();
  const storage = new MemoryStore();
  const profile = new SyncedProfileRepository({ local: new ProfileRepository(storage), cloud, storage });
  cloud.profiles.set('u2', { name: 'P2', hand: 'left', goal: 70 });
  cloud.signInAs('u2');
  await profile.setUser(cloud.user);
  assert.deepEqual(profile.get(), { name: 'P2', hand: 'left', goal: 70, answers: null });
});

test('profile: each account keeps its own profile; a new account never inherits another person\'s', async () => {
  const cloud = new FakeCloud();
  const storage = new MemoryStore();
  const profile = new SyncedProfileRepository({ local: new ProfileRepository(storage), cloud, storage });
  cloud.signInAs('u1');
  await profile.setUser(cloud.user);
  profile.update({ name: 'P1', hand: 'left', goal: 90 });
  await profile.flush();                                 // what signing out does first

  cloud.signInAs('u2');                                  // a different person on the same device
  await profile.setUser(cloud.user);
  assert.equal(profile.get().name, 'Demo patient');
  assert.equal(cloud.profiles.get('u2').name, 'Demo patient');

  cloud.signInAs('u1');                                  // the first person comes back
  await profile.setUser(cloud.user);
  assert.deepEqual(profile.get(), { name: 'P1', hand: 'left', goal: 90, answers: null });

  cloud.user = null;                                     // signed out: back to the device's own profile
  await profile.setUser(null);
  assert.equal(profile.get().name, 'Demo patient');
});

test('sessions: each account sees only its own sessions on a shared device', async () => {
  const { repo, cloud } = setup();
  cloud.signInAs('u1');
  await repo.setUser(cloud.user);
  repo.add(summary(1));
  repo.add(summary(2));
  await repo.sync();
  cloud.signInAs('u2');
  await repo.setUser(cloud.user);
  assert.equal(repo.list().length, 0);
  repo.add(summary(3));
  await repo.sync();
  cloud.signInAs('u1');
  await repo.setUser(cloud.user);
  assert.equal(repo.list().length, 2);
});
