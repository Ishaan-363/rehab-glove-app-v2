// Unit tests for the app's logic modules. Run with: npm test   (Node 18+)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ProgressService } from '../core/analytics/ProgressService.js';
import { projectToGoal, RecoveryCurve } from '../core/analytics/RecoveryModel.js';
import { fingerIndependence, summarizeSession } from '../core/analytics/SessionSummarizer.js';
import { MemoryStore } from '../core/ports.js';
import { generateExampleSessions } from '../core/data/exampleSessions.js';
import { ProfileRepository, SessionRepository, SettingsRepository } from '../core/data/repositories.js';
import { ExerciseSession } from '../core/domain/ExerciseSession.js';
import { peakTargets, getExercise } from '../core/domain/exercises.js';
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
  const status = new DataView(new Uint8Array([255, 2, 1, 0b00101]).buffer);
  assert.deepEqual(decodeStatusPacket(status), { battery: null, gloveMode: 2, estop: true, stallMask: 5 });
  assert.equal(Commands.targets([10.4, 120, -3, 50, 0]), 'T:10,100,0,50,0');
  assert.equal(decodeFingerPacket(new DataView(new ArrayBuffer(4))), null);
});

test('safety cap and finger focus applied to targets', () => {
  assert.deepEqual(peakTargets(getExercise('fist'), 0), [70, 85, 85, 85, 85]);
  assert.deepEqual(peakTargets(getExercise('finger'), 2), [0, 0, 85, 0, 0]);
  assert.deepEqual(peakTargets(getExercise('range'), 0), [100, 100, 100, 100, 100]);
});

function runSession(opts, glove = new SimulatedGlove({ random: () => 0.5 })) {
  glove.connect();
  const session = new ExerciseSession(opts);
  let completed = 0;
  session.on('complete', () => completed++);
  for (let i = 0; i < 10000 && !session.finished; i++) {
    session.advance(0.05);
    glove.tick(0.05, session.finished ? null : session.gloveContext);
    session.recordSample(glove.reading);
  }
  return { session, completed };
}

test('exercise session completes all reps and summarizes', () => {
  const { session, completed } = runSession({ exerciseId: 'fist', modeId: 'assist', repsPerSet: 3 });
  assert.equal(completed, 1);
  assert.equal(session.records.length, 3);
  const summary = summarizeSession(session);
  assert.equal(summary.reps, 3);
  summary.activeRange.forEach((v) => assert.ok(v > 0 && v <= 100));
  summary.assistPct.forEach((v) => assert.ok(v >= 0 && v <= 100));
});

test('finger-by-finger runs reps for each finger and scores independence', () => {
  const { session } = runSession({ exerciseId: 'finger', modeId: 'passive', repsPerSet: 2 });
  assert.equal(session.records.length, 10);
  assert.deepEqual(session.records.map((r) => r.focus), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const summary = summarizeSession(session);
  assert.ok(summary.independence > 50, `independence=${summary.independence}`);
});

test('range test forces "on my own" mode with no glove help', () => {
  const { session } = runSession({ exerciseId: 'range', modeId: 'assist', repsPerSet: 3 });
  assert.equal(session.mode.id, 'active');
  assert.deepEqual(summarizeSession(session).assistPct, [0, 0, 0, 0, 0]);
});

test('stopping before a rep finishes gives no summary', () => {
  const session = new ExerciseSession({ exerciseId: 'fist', modeId: 'assist', repsPerSet: 3 });
  session.advance(1);
  session.stop();
  assert.ok(session.stoppedEarly);
  assert.equal(summarizeSession(session), null);
});

test('independence is 100 when other fingers stay still', () => {
  assert.equal(fingerIndependence([{ focus: 1, peakBend: [0, 80, 0, 0, 0] }]), 100);
});

test('repositories persist and normalize', () => {
  const storage = new MemoryStore();
  const sessions = new SessionRepository(storage);
  sessions.add({ date: '2026-11-01T10:00:00Z', exercise: 'fist', activeRange: [50, 50, 50, 50, 50] });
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
