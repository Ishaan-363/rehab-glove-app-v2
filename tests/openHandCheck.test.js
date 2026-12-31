// The open-hand check (the recovery measurement) and how the rest of the app uses it.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  BLE_UUID, ExerciseSession, FakeBleTransport, MemoryStore, OpenHandCheck, createRehabCore, protocol, recoveryValue,
} from '../core/index.js';
import { runningLabel, runningViewModel, summaryNote } from '../core/viewmodels/exerciseViewModel.js';

const SHORT = [{ name: 'fist', duration: 1 }, { name: 'spread', duration: 1 }, { name: 'relax', duration: 1 }];
const QUICK_REP = [{ name: 'open', duration: 0.5 }, { name: 'hold', duration: 0.5 }, { name: 'close', duration: 0.5 }, { name: 'rest', duration: 0.5 }];

/** Runs the check's clock forward in 0.1 s steps, feeding the bend each step returns. */
function run(check, seconds, bendAt = () => [50, 50, 50, 50, 50]) {
  for (let t = 0; t < seconds; t += 0.1) {
    check.advance(0.1);
    check.recordSample({ bend: bendAt(check) });
  }
}

// ---------------------------------------------------------------- the check on its own
test('check: goes fist -> spread -> relax for each try, then finishes', () => {
  const check = new OpenHandCheck({ tries: 2, phases: SHORT, waitForSprings: false });
  assert.equal(check.phase, 'fist');
  assert.equal(check.prompt, 'Make a loose fist');
  check.advance(1.05);
  assert.equal(check.phase, 'spread');
  assert.match(check.prompt, /open your hand as wide as you can/);
  check.advance(2);
  assert.equal(check.currentTry, 2);
  check.advance(3);
  assert.equal(check.finished, true);
});

test('check: opening = 100 - lowest bend while spreading; the widest try wins', () => {
  const check = new OpenHandCheck({ tries: 3, phases: SHORT, waitForSprings: false });
  const lowest = [[40, 30, 30, 50, 60], [35, 40, 20, 55, 50], [45, 35, 25, 60, 70]];   // per try
  run(check, 9.2, (c) => (c.phase === 'spread' ? lowest[c.tryIndex] : [80, 80, 80, 80, 80]));
  assert.equal(check.finished, true);
  assert.deepEqual(check.result, [65, 70, 80, 50, 50]);
});

test('check: bends outside the spread phase are ignored', () => {
  const check = new OpenHandCheck({ tries: 1, phases: SHORT, waitForSprings: false });
  run(check, 3.2, (c) => (c.phase === 'spread' ? [40, 40, 40, 40, 40] : [0, 0, 0, 0, 0]));
  assert.deepEqual(check.result, [60, 60, 60, 60, 60]);
});

test('check: no result until a try has finished', () => {
  const check = new OpenHandCheck({ tries: 3, phases: SHORT, waitForSprings: false });
  run(check, 1.5);
  assert.equal(check.result, null);
});

test('check: waits for the springs to be unhooked before the first try', () => {
  const check = new OpenHandCheck({ phases: SHORT });
  assert.equal(check.phase, 'unhook');
  assert.equal(check.prompt, 'Unhook the springs, then tap Continue');
  check.advance(30);
  assert.equal(check.phase, 'unhook', 'time does not move the check on while waiting');
  check.begin();
  assert.equal(check.phase, 'fist');
});

test('check: guide targets are relaxed, a loose fist, then open', () => {
  const check = new OpenHandCheck({ phases: SHORT, fistBend: 60 });
  assert.deepEqual(check.targets, [100, 100, 100, 100, 100]);
  check.begin();
  assert.deepEqual(check.targets, [60, 60, 60, 60, 60]);
  check.advance(1.5);
  assert.deepEqual(check.targets, [0, 0, 0, 0, 0]);
});

// ---------------------------------------------------------------- inside an exercise
test('session: after the last rep the check runs with the motors off', () => {
  const session = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3, phases: QUICK_REP });
  const events = [];
  session.on('check', () => events.push('check'));
  session.on('complete', () => events.push('complete'));
  assert.equal(session.motorsOn, true);
  for (let i = 0; i < 61; i++) session.advance(0.1);
  assert.deepEqual(events, ['check']);
  assert.ok(session.check);
  assert.equal(session.motorsOn, false);
  assert.equal(session.gloveContext.mode, 'active');
  assert.equal(session.prompt, 'Unhook the springs, then tap Continue');
  assert.equal(runningViewModel(session).showContinue, true);
  session.continueCheck();
  assert.equal(session.prompt, 'Make a loose fist');
  assert.equal(runningViewModel(session).showContinue, false);
});

test('session: finishes after the check, with the opening saved', () => {
  const session = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3, phases: QUICK_REP });
  for (let i = 0; i < 400 && !session.finished; i++) {
    if (session.check?.waiting) session.continueCheck();
    session.advance(0.1);
    const bend = session.check ? [30, 30, 30, 30, 30] : session.targets.slice();   // the finger follows the glove, then the check
    session.recordSample({ bend, patient: bend });
  }
  assert.equal(session.finished, true);
  assert.equal(session.stoppedEarly, false);
  assert.deepEqual(session.handOpening, [70, 70, 70, 70, 70]);
});

test('session: stopping before the check gives no opening; stopping during it keeps finished tries', () => {
  const early = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3, phases: QUICK_REP });
  early.advance(1);
  early.stop();
  assert.equal(early.handOpening, null);

  const late = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3, phases: QUICK_REP });
  for (let i = 0; i < 6.1 / 0.1 + 8.5 / 0.1; i++) {        // reps + one full try
    if (late.check?.waiting) late.continueCheck();
    late.advance(0.1);
    const bend = late.check ? [40, 40, 40, 40, 40] : late.targets.slice();
    late.recordSample({ bend, patient: bend });
  }
  late.stop();
  assert.deepEqual(late.handOpening, [60, 60, 60, 60, 60]);
});

test('running screen and summary text for the check', () => {
  const session = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3, phases: QUICK_REP });
  assert.equal(runningLabel(session), 'Rep 1 of 3');
  for (let i = 0; i < 61; i++) session.advance(0.1);
  assert.equal(runningLabel(session), 'Open-hand check · try 1 of 3');
  assert.match(summaryNote({ independence: null, handOpening: [1, 2, 3, 4, 5] }), /used to track recovery/);
  assert.match(summaryNote({ independence: 50, handOpening: null }), /^Finger independence: 50\/100.*won\u2019t add a point/);
});

// ---------------------------------------------------------------- recovery tracking
test('recoveryValue uses the open-hand check only', () => {
  assert.equal(recoveryValue({ handOpening: [60, 70, 80, 70, 70] }), 70);
  assert.equal(recoveryValue({ handOpening: [60, 70, 80, 70, 70] }, 2), 80);
  assert.equal(recoveryValue({ activeRange: [90, 90, 90, 90, 90] }), null);   // older session without a check
});

test('progress: sessions without a check add no point to the chart', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  core.app.setShowExamples(false);
  const base = { exercise: 'open', mode: 'passive', reps: 3, durationSec: 60, activeRange: [50, 50, 50, 50, 50], assistPct: [20, 20, 20, 20, 20], independence: null };
  core.repos.sessions.add({ ...base, date: '2026-12-01T12:00:00Z', handOpening: [40, 40, 40, 40, 40] });
  core.repos.sessions.add({ ...base, date: '2026-12-02T12:00:00Z', handOpening: null });
  core.repos.sessions.add({ ...base, date: '2026-12-03T12:00:00Z', handOpening: [50, 50, 50, 50, 50] });
  const points = core.progress.rangePoints('avg');
  assert.deepEqual(points.map((p) => [p.t, p.y]), [[0, 40], [2, 50]]);
  assert.equal(core.progress.overview().latestRange, 50);
  assert.equal(core.progress.overview().change, 10);
});

// ---------------------------------------------------------------- real glove
test('real glove: the motors are switched off (MODE:R) for the check, and no targets are sent', async () => {
  const transport = new FakeBleTransport();
  const core = createRehabCore({ store: new MemoryStore(), bleTransport: transport });
  core.app.start('ble');
  await core.app.connectGlove();
  transport.push(BLE_UUID.fingerData, protocol.encodeFingerPacket({ bend: [10, 20, 30, 40, 50], patient: [5, 10, 15, 20, 25], raw: [1, 2, 3, 4, 5] }));
  core.app.calibrate('open'); core.app.calibrate('fist');
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  let t = 0;
  while (!core.app.session.check) core.app.tick((t += 50));
  await new Promise((r) => setTimeout(r, 10));
  const before = transport.writes.length;
  assert.equal(transport.writes.map((w) => w.text).filter((x) => x.startsWith('MODE:')).at(-1), 'MODE:R');
  for (let i = 0; i < 100; i++) core.app.tick((t += 50));
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(!transport.writes.slice(before).some((w) => w.text.startsWith('T:')), 'no targets during the check');
  core.app.glove.disconnect();
});

test('database rows keep the check result (and null when there was no check)', async () => {
  const { sessionToRow, rowToSession } = await import('../core/sync/rowMapping.js');
  const session = { id: 'a', date: '2026-12-01T12:00:00.000Z', exercise: 'open', mode: 'passive', reps: 3, durationSec: 60,
    activeRange: [1, 2, 3, 4, 5], assistPct: [0, 0, 0, 0, 0], independence: null, handOpening: [60.4, 70, 80, 70, 69.6] };
  const row = sessionToRow(session, 'user-1');
  assert.deepEqual(row.hand_opening, [60, 70, 80, 70, 70]);
  assert.deepEqual(rowToSession(row).handOpening, [60, 70, 80, 70, 70]);
  assert.equal(sessionToRow({ ...session, handOpening: null }, 'user-1').hand_opening, null);
  assert.equal(rowToSession({ ...row, hand_opening: undefined }).handOpening, null);
});

test('the step where the last rep ends and the check begins gives valid targets and readings', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  core.app.start('demo');
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  let t = 0;
  while (core.app.session) {
    if (core.app.session.check?.waiting) core.app.continueCheck();
    core.app.tick((t += 50));
    const s = core.app.session;
    if (s) assert.ok(s.targets.every(Number.isFinite), `targets finite in phase ${s.phase}`);
    assert.ok(core.app.glove.reading.bend.every(Number.isFinite), 'readings finite');
  }
  const opening = core.app.pendingSummary.handOpening;
  assert.ok(opening.every((v) => Number.isInteger(v) && v >= 0 && v <= 100), `opening ${opening}`);
});
