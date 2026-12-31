// Tests for the hand questions and the opening limits they lead to.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EXERCISES, ExerciseSession, FakeBleTransport, MemoryStore, calibrationViewModel, createRehabCore, openTargets, openingPlanViewModel,
  setupChecklistViewModel,
} from '../core/index.js';
import {
  fingerLimits, latestHandOpening, motorsNotAdvised, needsDoctorOk, normalizeAnswers, openingPlan, startingLevel,
} from '../core/domain/openingLimits.js';
import { profileToRow, rowToProfile } from '../core/sync/rowMapping.js';

const answers = (over = {}) => ({ since: '3to12', stiffness: 'easy', opening: 'full', pain: 'no', ...over });

// ---------------------------------------------------------------- starting level
test('startingLevel: how far the hand opens sets the level', () => {
  assert.equal(startingLevel(answers({ opening: 'full' })), 4);
  assert.equal(startingLevel(answers({ opening: 'half' })), 3);
  assert.equal(startingLevel(answers({ opening: 'little' })), 2);
  assert.equal(startingLevel(answers({ opening: 'none' })), 1);
});

test('startingLevel: the most cautious answer wins', () => {
  assert.equal(startingLevel(answers({ opening: 'half', stiffness: 'very' })), 2);    // the example from the plan
  assert.equal(startingLevel(answers({ opening: 'full', stiffness: 'some' })), 3);
  assert.equal(startingLevel(answers({ opening: 'full', pain: 'little' })), 2);
});

test('startingLevel: a stroke over a year ago lowers the level by one, but never below 1', () => {
  assert.equal(startingLevel(answers({ since: 'over12' })), 3);
  assert.equal(startingLevel(answers({ since: 'over12', opening: 'none' })), 1);
});

test('fingers that can\'t be opened, or pain, mean the motors shouldn\'t be used; a recent stroke needs an OK', () => {
  assert.equal(motorsNotAdvised(answers({ stiffness: 'cannot' })), true);
  assert.equal(motorsNotAdvised(answers({ pain: 'yes' })), true);
  assert.equal(motorsNotAdvised(answers()), false);
  assert.equal(needsDoctorOk(answers({ since: 'under3' })), true);
  assert.equal(needsDoctorOk(answers()), false);
});

test('normalizeAnswers keeps only known questions and answers', () => {
  assert.deepEqual(normalizeAnswers({ since: 'over12', pain: 'maybe', color: 'red' }), { since: 'over12' });
  assert.equal(normalizeAnswers({ pain: 'maybe' }), null);
  assert.equal(normalizeAnswers(null), null);
});

// ---------------------------------------------------------------- limits per finger
test('fingerLimits: own opening + 10, never below the starting level, never above 90', () => {
  // level 2 starts at 60%
  assert.deepEqual(fingerLimits(2, [55, 30, 85, null, 74.6]), [65, 60, 90, 60, 85]);
  assert.deepEqual(fingerLimits(2, null), [60, 60, 60, 60, 60]);
});

test('latestHandOpening uses the newest saved check and ignores example sessions', () => {
  const sessions = [
    { handOpening: [10, 10, 10, 10, 10] },
    { handOpening: null },
    { handOpening: [50, 50, 50, 50, 50] },
    { example: true, handOpening: [99, 99, 99, 99, 99] },
  ];
  assert.deepEqual(latestHandOpening(sessions), [50, 50, 50, 50, 50]);
  assert.equal(latestHandOpening([]), null);
});

test('openingPlan: unanswered questions use the cautious level 1 (40%)', () => {
  const plan = openingPlan(null, []);
  assert.deepEqual([plan.complete, plan.stop, plan.level], [false, false, 1]);
  assert.deepEqual(plan.limits, [40, 40, 40, 40, 40]);
  assert.equal(openingPlanViewModel(plan).tone, 'warn');
});

test('openingPlan: answered questions plus the last check give each finger its own limit', () => {
  const plan = openingPlan(answers({ opening: 'half', stiffness: 'very' }), [{ handOpening: [70, 40, 40, 40, 40] }]);
  assert.equal(plan.level, 2);
  assert.deepEqual(plan.limits, [80, 60, 60, 60, 60]);
  const vm = openingPlanViewModel(plan);
  assert.match(vm.levelText, /level 2.*60%/);
  assert.match(vm.limitsText, /Thumb 80%/);
  assert.equal(vm.warning, null);
});

// ---------------------------------------------------------------- exercise targets
test('openTargets never asks a finger to open past its limit (bend = 100 - limit), or past the safety limit', () => {
  // Open hand asks for bend 15/10/10/10/15 (85–90% open); limits of 60% open → bend 40
  assert.deepEqual(openTargets(EXERCISES.open, 0, [60, 60, 95, 60, 60]), [40, 40, 10, 40, 40]);
  assert.deepEqual(openTargets(EXERCISES.open, 0), [15, 10, 10, 10, 15]);
});

test('an exercise session holds the fingers at the limited opening', () => {
  const s = new ExerciseSession({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3, openingLimits: [40, 40, 40, 40, 40] });
  while (s.phase !== 'hold') s.advance(0.05);
  s.advance(0.05);
  assert.deepEqual(s.targets, [60, 60, 60, 60, 60]);
});

// ---------------------------------------------------------------- app and storage
test('the glove won\'t start moving the fingers when the answers say not to, but On my own mode still works', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  core.app.start('demo');
  core.app.updateProfile({ answers: answers({ pain: 'yes' }) });
  const notices = [];
  core.app.on('notice', (n) => notices.push(n.text));
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  assert.equal(core.app.session, null);
  assert.match(notices[0], /therapist/);
  core.app.startExercise({ exerciseId: 'open', modeId: 'active', repsPerSet: 3 });
  assert.ok(core.app.session, 'On my own mode starts');
});

test('answers are saved in the profile and sent to the database only once answered', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  core.app.updateProfile({ answers: answers() });
  assert.deepEqual(core.app.profile.answers, answers());
  assert.equal('hand_answers' in profileToRow({ name: 'P1', hand: 'left', goal: 80, answers: null }, 'u1'), false);
  assert.deepEqual(profileToRow({ name: 'P1', hand: 'left', goal: 80, answers: answers() }, 'u1').hand_answers, answers());
  // a database without the new column leaves the answers on the device alone
  assert.equal('answers' in rowToProfile({ display_name: 'P1', hand: 'left', goal: 80 }), false);
  assert.deepEqual(rowToProfile({ display_name: 'P1', hand: 'left', goal: 80, hand_answers: answers() }).answers, answers());
});

// ---------------------------------------------------------------- setup checklist and calibration
test('setup checklist: shown until the glove is calibrated and the questions are answered', () => {
  const unanswered = openingPlan(null, []);
  const answered = openingPlan(answers(), []);
  let vm = setupChecklistViewModel({ plan: unanswered, calibration: { savedAt: null }, demo: false });
  assert.equal(vm.visible, true);
  assert.deepEqual(vm.steps.map((s) => [s.id, s.done]), [['calibrate', false], ['questions', false]]);
  vm = setupChecklistViewModel({ plan: answered, calibration: { savedAt: '2026-12-30T12:00:00Z' }, demo: false });
  assert.equal(vm.visible, false);
  vm = setupChecklistViewModel({ plan: unanswered, calibration: { savedAt: null }, demo: true });
  assert.equal(vm.steps[0].done, true, 'the demo glove needs no calibration');
  assert.match(vm.steps[0].detail, /demo/);
});

test('calibration is remembered once open and fist are both recorded', () => {
  const core = createRehabCore({ store: new MemoryStore() });
  core.app.start('demo');
  assert.equal(core.app.calibration.savedAt, null);
  assert.equal(calibrationViewModel(core.app.calibration).needed, true);
  core.app.calibrate('open');
  assert.equal(core.app.calibration.savedAt, null, 'open alone is not enough');
  core.app.calibrate('fist');
  assert.ok(core.app.calibration.savedAt);
  const vm = calibrationViewModel(core.app.calibration);
  assert.equal(vm.needed, false);
  assert.match(vm.note, /only redo it if a sensor moves/);
});

test('a real glove won\'t move the fingers until it has been calibrated; On my own mode still works', async () => {
  const core = createRehabCore({ store: new MemoryStore(), bleTransport: new FakeBleTransport() });
  core.app.start('ble');
  await core.app.connectGlove();
  const notices = [];
  core.app.on('notice', (n) => notices.push(n.text));
  core.app.startExercise({ exerciseId: 'open', modeId: 'passive', repsPerSet: 3 });
  assert.equal(core.app.session, null);
  assert.match(notices.at(-1), /Calibrate the glove first/);
  core.app.startExercise({ exerciseId: 'open', modeId: 'active', repsPerSet: 3 });
  assert.ok(core.app.session);
  core.app.stopExercise();
  core.app.glove.disconnect?.();
});

test('a glove that reports a saved calibration (status flag bit 1) counts as calibrated', async () => {
  const { BLE_UUID } = await import('../core/index.js');
  const transport = new FakeBleTransport();
  const core = createRehabCore({ store: new MemoryStore(), bleTransport: transport });
  core.app.start('ble');
  await core.app.connectGlove();
  assert.equal(core.app.isCalibrated, false);
  const status = new DataView(new ArrayBuffer(4));
  status.setUint8(0, 255); status.setUint8(1, 0); status.setUint8(2, 0b10); status.setUint8(3, 0);
  transport.push(BLE_UUID.status, status);
  assert.equal(core.app.isCalibrated, true);
  assert.equal(core.app.glove.status.estop, false);
  assert.match(calibrationViewModel(core.app.calibration).note, /already has a saved calibration/);
  core.app.glove.disconnect?.();
});
