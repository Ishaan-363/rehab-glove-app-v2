// Unit tests for the app's logic modules. Run with: npm test   (Node 18+)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ProgressService } from '../core/analytics/ProgressService.js';
import { projectToGoal, RecoveryCurve } from '../core/analytics/RecoveryModel.js';
import { fingerIndependence, summarizeSession } from '../core/analytics/SessionSummarizer.js';
import { MemoryStore } from '../core/ports.js';
import { generateExampleSessions } from '../core/data/exampleSessions.js';
import { ProfileRepository, SessionRepository, SettingsRepository } from '../core/data/repositories.js';
import { ExerciseSession, fingersReached } from '../core/domain/ExerciseSession.js';
import { FINGER_SYNC } from '../core/config.js';
import { exerciseName, getExercise, openTargets } from '../core/domain/exercises.js';
import { Commands, decodeFingerPacket, decodeStatusPacket, encodeFingerPacket } from '../core/glove/protocol.js';
import { SimulatedGlove } from '../core/glove/SimulatedGlove.js';

test('recovery curve fit recovers known parameters', () => {
  const truth = new RecoveryCurve({ A: 85, B: 30, k: 0.05 });
  const points = [0, 3, 7, 10, 14, 21, 28, 35].map((t) => ({ t, y: truth.valueAt(t) }));
  const fit = RecoveryCurve.fit(points);
  assert.ok(Math.abs(fit.A - 85) < 1, `A=${fit.A}`);
  assert.ok(Math.abs(fit.B - 30) < 1, `B=${fit.B}`);
  assert.ok(Math.abs(fit.k - 0.05) < 0.005, `k=${fit.k}`);
});

test('dayReaching inverts the curve', () => {
  const c = new RecoveryCurve({ A: 90, B: 20, k: 0.04 });
  const day = c.dayReaching(80);
  assert.ok(Math.abs(c.valueAt(day) - 80) < 1e-9);
  assert.equal(c.dayReaching(95), null);
});

test('projection statuses', () => {
  const mk = (A, B, k, days) => days.map((t) => ({ t, y: new RecoveryCurve({ A, B, k }).valueAt(t) }));
  const days = [0, 3, 6, 9, 12, 15, 18, 21];
  assert.equal(projectToGoal(days.slice(0, 4).map((t) => ({ t, y: 40 })), 80).status, 'few');
  assert.equal(projectToGoal(mk(95, 30, 0.04, days), 80).status, 'eta');
  assert.equal(projectToGoal(mk(70, 30, 0.08, days), 80).status, 'plateau');
  assert.equal(projectToGoal(mk(95, 82, 0.05, days), 80).status, 'reached');
  const eta = projectToGoal(mk(95, 30, 0.04, days), 80);
  assert.ok(eta.weeksLeft >= 1);
});

test('protocol packets round-trip', () => {
  const reading = { bend: [10, 20, 30, 40, 50], patient: [5, 15, 25, 35, 45], raw: [1200, 1300, 1400, 1500, 4095] };
  assert.deepEqual(decodeFingerPacket(encodeFingerPacket(reading)), reading);
  const status = new DataView(new Uint8Array([255, 1, 1, 0b00101]).buffer);
  assert.deepEqual(decodeStatusPacket(status), { battery: null, gloveMode: 1, estop: true, calibrated: false, stallMask: 5 });
  const calibrated = new DataView(new Uint8Array([80, 0, 0b10, 0]).buffer);
  assert.deepEqual(decodeStatusPacket(calibrated), { battery: 80, gloveMode: 0, estop: false, calibrated: true, stallMask: 0 });
  assert.equal(Commands.targets([10.4, 120, -3, 50, 0]), 'T:10,100,0,50,0');
  assert.equal(decodeFingerPacket(new DataView(new ArrayBuffer(4))), null);
});

test('open targets: finger focus applied, resting fingers stay at 100, never below the safety limit', () => {
  assert.deepEqual(openTargets(getExercise('open'), 0), [15, 10, 10, 10, 15]);
  assert.deepEqual(openTargets(getExercise('lift'), 2), [100, 100, 10, 100, 100]);
  assert.deepEqual(openTargets(getExercise('thumb'), 0), [10, 100, 100, 100, 100]);
  assert.deepEqual(openTargets({ openTargets: [0, 2, 5, 9, null], isTargeted: () => true }, 0), [5, 5, 5, 9, 100]);
});

test('older sessions keep a readable exercise name', () => {
  assert.equal(exerciseName('open'), 'Open hand');
  assert.equal(exerciseName('fist'), 'Full fist (earlier glove)');
  assert.equal(exerciseName('range'), 'Active range test (earlier glove)');
});

function runSession(opts, glove = new SimulatedGlove({ random: () => 0.5 })) {
  glove.connect();
  const session = new ExerciseSession(opts);
  let completed = 0;
  session.on('complete', () => completed++);
  for (let i = 0; i < 10000 && !session.finished; i++) {
    if (session.check?.waiting) session.continueCheck();     // the person has unhooked the springs
    session.advance(0.05);
    glove.tick(0.05, session.finished ? null : session.gloveContext);
    session.recordSample(glove.reading);
  }
  return { session, completed };
}

test('exercise session completes all reps and summarizes', () => {
  const { session, completed } = runSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  assert.equal(completed, 1);
  assert.equal(session.records.length, 3);
  const summary = summarizeSession(session);
  assert.equal(summary.reps, 3);
  summary.activeRange.forEach((v) => assert.ok(v > 0 && v <= 100));
  summary.assistPct.forEach((v) => assert.ok(v >= 0 && v <= 100));
});

test('finger-by-finger runs reps for each finger and scores independence', () => {
  const { session } = runSession({ exerciseId: 'lift', modeId: 'passive', repsPerSet: 2 });
  assert.equal(session.records.length, 10);
  assert.deepEqual(session.records.map((r) => r.focus), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const summary = summarizeSession(session);
  assert.ok(summary.independence > 50, `independence=${summary.independence}`);
});

test('"on my own" mode: the glove never helps', () => {
  const { session } = runSession({ exerciseId: 'open', modeId: 'active', repsPerSet: 3 });
  assert.equal(session.mode.id, 'active');
  assert.deepEqual(summarizeSession(session).assistPct, [0, 0, 0, 0, 0]);
});

test('passive mode: the glove opens the fingers further than the patient can', () => {
  const { session } = runSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  const summary = summarizeSession(session);
  summary.assistPct.forEach((v) => assert.ok(v > 0, `help ${v}`));
  session.records.forEach((r) => r.lowestBend.forEach((b, i) => assert.ok(b <= r.lowestOwn[i])));
});

test('stopping before a rep finishes gives no summary', () => {
  const session = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  session.advance(1);
  session.stop();
  assert.ok(session.stoppedEarly);
  assert.equal(summarizeSession(session), null);
});

test('independence is 100 when other fingers stay still', () => {
  const rep = { focus: 1, lowestBend: [80, 10, 80, 80, 80], highestBend: [80, 80, 80, 80, 80] };   // only the index opened
  assert.equal(fingerIndependence([rep]), 100);
  const together = { focus: 1, lowestBend: [10, 10, 10, 10, 10], highestBend: [80, 80, 80, 80, 80] };
  assert.equal(fingerIndependence([together]), 0);
});

test('repositories persist and normalize', () => {
  const storage = new MemoryStore();
  const sessions = new SessionRepository(storage);
  sessions.add({ date: '2026-11-01T10:00:00Z', exercise: 'open', activeRange: [50, 50, 50, 50, 50] });
  assert.equal(new SessionRepository(storage).list().length, 1);
  const profile = new ProfileRepository(storage);
  assert.equal(profile.update({ goal: 500, hand: 'weird' }).goal, 100);
  assert.equal(new ProfileRepository(storage).get().hand, 'right');
  const settings = new SettingsRepository(storage);
  settings.showExamples = false;
  assert.equal(new SettingsRepository(storage).showExamples, false);
});

test('progress service combines examples and saved sessions', () => {
  const storage = new MemoryStore();
  const settings = new SettingsRepository(storage);
  const repo = new SessionRepository(storage);
  const service = new ProgressService({ sessionRepository: repo, exampleSessions: generateExampleSessions(), settings });
  assert.equal(service.sessions().length, 18);
  const p = service.projection('avg', 80);
  assert.equal(p.status, 'eta');
  settings.showExamples = false;
  assert.equal(service.sessions().length, 0);
  assert.equal(service.projection('avg', 80).status, 'few');
});

test('rep targets start relaxed (100) and go down to the open target, then back up', () => {
  const session = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  session.advance(0.01);
  session.targets.forEach((t) => assert.ok(t > 99));
  session.advance(2.6);                              // end of the opening phase -> hold
  assert.equal(session.phase, 'hold');
  assert.deepEqual(session.targets.map(Math.round), [15, 10, 10, 10, 15]);
  session.advance(1.2 + 2.4);                        // through closing -> rest
  assert.equal(session.phase, 'rest');
  session.targets.forEach((t) => assert.equal(t, 100));
});

// ---------------------------------------------------------------- the rep waits for the flex sensors

test('fingersReached: fingers asked to open must be within the tolerance of their target', () => {
  assert.equal(fingersReached([18, 100, 100, 100, 100], [10, 100, 100, 100, 100], 8), true);
  assert.equal(fingersReached([19, 100, 100, 100, 100], [10, 100, 100, 100, 100], 8), false);
  assert.equal(fingersReached([90, 90, 90, 90, 90], [100, 100, 100, 100, 100], 8), true, 'fingers not asked to open never hold it up');
});

/** Runs one session for `seconds`, feeding a finger that stays at `bend` (or follows the target if bend is null). */
function runWithFinger(session, seconds, bend) {
  for (let t = 0; t < seconds - 1e-9; t += 0.1) {
    session.advance(0.1);
    const b = bend ?? session.targets.slice();
    session.recordSample({ bend: b, patient: b });
  }
}

test('the opening phase waits while the finger has barely moved, then moves on after the extra wait', () => {
  const s = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  runWithFinger(s, 2.6 + 0.5, [95, 95, 95, 95, 95]);            // finger stuck nearly closed
  assert.equal(s.phase, 'open', 'still opening after the normal 2.6 s');
  assert.equal(s.waitingForFingers, true);
  assert.equal(s.prompt, 'The glove is still opening your hand');
  assert.deepEqual(s.targets, [15, 10, 10, 10, 15], 'the target waits at the open position');
  runWithFinger(s, FINGER_SYNC.maxWait, [95, 95, 95, 95, 95]);
  assert.equal(s.phase, 'hold', 'gives up waiting after maxWait');
});

test('the hold starts as soon as the finger reaches the target, and lasts its full time', () => {
  const s = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  runWithFinger(s, 2.6 + 1.0, [60, 60, 60, 60, 60]);            // slow finger: not there yet
  assert.equal(s.phase, 'open');
  runWithFinger(s, 0.2, [12, 12, 12, 12, 12]);                  // now it gets there
  assert.equal(s.phase, 'hold');
  runWithFinger(s, 1.0, [12, 12, 12, 12, 12]);
  assert.equal(s.phase, 'hold', 'hold time counts from arrival, not from when the timer ran out');
  runWithFinger(s, 0.3, [12, 12, 12, 12, 12]);
  assert.equal(s.phase, 'close');
});

test('a finger that keeps up with the glove never makes the rep wait', () => {
  const s = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  runWithFinger(s, 2.7, null);
  assert.equal(s.phase, 'hold');
});
