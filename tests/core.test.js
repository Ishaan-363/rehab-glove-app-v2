// Tests for the platform-independent core: AppCore, view models, and the no-browser rule.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  AppCore, BLE_UUID, EXERCISES, FakeBleTransport, MemoryStore, ProgressService, SimulatedGlove, BleGlove, createRehabCore,
  accountViewModel, generateExampleSessions, headerViewModel, liveFingersViewModel, progressViewModel,
  loginViewModel, protocol, runningViewModel, setupViewModel, summaryViewModel, validateCredentials,
  SettingsRepository, SessionRepository,
} from '../core/index.js';

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : [];
  });
}

test('core uses no browser APIs, so it can run in an iOS app', () => {
  const banned = /\b(document|window|navigator|localStorage|sessionStorage|location)\s*[.[]/;
  for (const f of files('core')) {
    const code = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    assert.ok(!banned.test(code), `${f} uses a browser API`);
  }
});

function runCore(core, ms) {
  for (let t = core._t ?? 0; t <= (core._t ?? 0) + ms; t += 50) {
    if (core.app.session?.check?.waiting) core.app.continueCheck();   // the springs are unhooked
    core.app.tick(t);
  }
  core._t = (core._t ?? 0) + ms + 50;
}

test('AppCore: demo exercise runs, produces a summary, and saving updates progress', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  const events = [];
  for (const e of ['session', 'summary', 'progress', 'notice']) core.app.on(e, (x) => events.push([e, x]));
  core.app.start('demo');
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  assert.equal(events.find(([e]) => e === 'session')[1].type, 'start');
  runCore(core, 50000);                              // 3 reps + the open-hand check
  const summary = core.app.pendingSummary;
  assert.ok(summary, 'summary waiting to be saved');
  assert.equal(summary.reps, 3);
  assert.equal(summary.handOpening.length, 5, 'the open-hand check result is saved');
  core.app.saveSummary();
  assert.equal(core.repos.sessions.list().length, 1);
  assert.ok(events.some(([e]) => e === 'progress'));
  assert.ok(events.some(([e, x]) => e === 'notice' && /Saved/.test(x.text)));
});

test('AppCore: starting without a connected glove gives a warning, not a crash', () => {
  const core = createRehabCore({ store: new MemoryStore(), bleTransport: new FakeBleTransport() });
  const notices = [];
  core.app.on('notice', (n) => notices.push(n));
  core.app.start('ble');
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  assert.equal(core.app.session, null);
  assert.match(notices[0].text, /Connect the glove/);
});

test('AppCore + BleGlove: connects through the transport, sends mode and targets, stops on disconnect', async () => {
  const transport = new FakeBleTransport();
  const core = createRehabCore({ store: new MemoryStore(), bleTransport: transport });
  core.app.start('ble');
  await core.app.connectGlove();
  assert.equal(core.app.glove.isConnected, true);
  // glove sends a reading
  transport.push(BLE_UUID.fingerData, protocol.encodeFingerPacket({ bend: [10, 20, 30, 40, 50], patient: [5, 10, 15, 20, 25], raw: [1, 2, 3, 4, 5] }));
  assert.deepEqual(core.app.glove.reading.bend, [10, 20, 30, 40, 50]);
  core.app.calibrate('open'); core.app.calibrate('fist');   // a real glove must be calibrated before it moves the fingers
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  runCore(core, 1000);
  await new Promise((r) => setTimeout(r, 10));
  const texts = transport.writes.map((w) => w.text);
  assert.ok(texts.includes('MODE:P'), 'mode sent');
  assert.ok(texts.some((t) => t.startsWith('T:')), 'targets sent');
  const notices = [];
  core.app.on('notice', (n) => notices.push(n.text));
  transport.drop();
  assert.equal(core.app.session, null);
  assert.ok(notices.some((t) => /disconnected/.test(t)));
  core.app.glove.disconnect();
});

test('view models: setup form lists the opening exercises and keeps the preferred mode', () => {
  const open = setupViewModel({ exerciseId: 'open', reps: 10, preferredMode: 'passive' });
  assert.deepEqual(open.exercises.map((e) => e.id), ['open', 'lift', 'thumb']);
  assert.equal(open.modes.find((m) => m.selected).id, 'passive');
  assert.equal(open.modes.filter((m) => m.disabled).length, 0);
  assert.deepEqual(open.modes.map((m) => m.id), ['passive', 'active']);   // Assist mode was taken out
  assert.equal(setupViewModel({ exerciseId: 'lift', reps: 4 }).repNote, 'per finger (20 total)');
});

test('view models: summary and running screens', () => {
  const vm = summaryViewModel({ exercise: 'open', mode: 'passive', reps: 3, durationSec: 75, activeRange: [50, 60, null, 70, 80], assistPct: [10, 0, null, 5, 5], independence: null, handOpening: [60, 70, 70, 60, 65] });
  assert.equal(vm.title, 'Open hand · Passive');
  assert.equal(vm.timeText, '1:15');
  assert.equal(vm.averageText, '65%');                 // average hand opening
  assert.equal(vm.rows[1].openingText, '70%');
  assert.deepEqual(Object.keys(vm.rows[0]), ['finger', 'openingText']);   // no own-effort or glove-help columns
  const noCheck = summaryViewModel({ exercise: 'open', mode: 'passive', reps: 3, durationSec: 75, activeRange: [50, 60, null, 70, 80], assistPct: [10, 0, null, 5, 5], independence: null, handOpening: null });
  assert.equal(noCheck.averageText, '–');
  assert.match(noCheck.note, /won\u2019t add a point/);
});

test('view models: live bars show how open each finger is (one value, no own/help split)', () => {
  // bend 20% = 80% open
  const fingers = liveFingersViewModel({ bend: [20, 0, 0, 0, 0], patient: [50, 0, 0, 0, 0] }, null);
  assert.deepEqual([fingers[0].total, fingers[0].valueText, fingers[0].target], [80, '80', null]);
  assert.equal(fingers[0].own, undefined);
  assert.equal(fingers[0].help, undefined);
});

test('view models: progress screen from example data', () => {
  const store = new MemoryStore();
  const service = new ProgressService({ sessionRepository: new SessionRepository(store), exampleSessions: generateExampleSessions(), settings: new SettingsRepository(store) });
  const vm = progressViewModel(service, { finger: 'avg', goal: 80 });
  assert.equal(vm.tiles.count, '18');
  assert.match(vm.projection.headline, /At the current pace/);
  assert.equal(vm.fingerChips.find((c) => c.selected).value, 'avg');
  assert.equal(vm.rangeChart.fit.length, 61);
  assert.ok(vm.rangeChart.projection.length > 0 && vm.rangeChart.goalMarker);
  assert.equal(vm.history.length, 8);
});

test('view models: header, account and credentials', () => {
  const glove = new SimulatedGlove();
  glove.connect();
  const h = headerViewModel(glove, { name: 'P1', hand: 'right' });
  assert.equal(h.patientLine, 'P1 · right hand');
  assert.equal(h.connection.text, 'Demo glove');
  const a = accountViewModel({ cloudStatus: 'not-configured', user: null, syncState: { status: 'local' }, pending: 0, deviceOnly: 0 });
  assert.ok(a.notice && !a.showSignInForm && a.pill.text === 'On this device');
  const b = accountViewModel({ cloudStatus: 'signed-in', user: { email: 'p1@x.com' }, syncState: { status: 'synced', lastSyncedAt: null }, pending: 0, deviceOnly: 2 });
  assert.equal(b.pill.text, 'Backed up');
  assert.ok(b.move.visible);
  assert.equal(validateCredentials('bad', 'x'), 'Enter a valid email address.');
  assert.equal(validateCredentials('a@b.co', '123456'), '');
});

test('AppCore: a different person signing in ends the exercise and drops the unsaved summary', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  core.app.start('demo');
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  runCore(core, 50000);
  assert.ok(core.app.pendingSummary);
  core.app.resetForUser();
  assert.equal(core.app.pendingSummary, null);

  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  core.app.resetForUser();
  assert.equal(core.app.session, null);
  runCore(core, 50000);
  assert.equal(core.app.pendingSummary, null, 'the stopped exercise made no summary');
  assert.equal(core.repos.sessions.list().length, 0);
});

test('AccountCore: "use on this device" works only while sign-in is impossible', async () => {
  const core = createRehabCore({ store: new MemoryStore() });   // no cloud settings
  await core.account.start();
  assert.equal(core.account.snapshot.onDevice, false);
  core.account.useOnThisDevice();
  assert.equal(core.account.snapshot.onDevice, true);
  assert.equal(loginViewModel(core.account.snapshot).locked, false);
});

test('the exercise menu in index.html lists exactly the exercises the core knows', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const menu = html.slice(html.indexOf('<select id="exSel">'), html.indexOf('</select>', html.indexOf('<select id="exSel">')));
  const values = [...menu.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(values, Object.keys(EXERCISES));
});
