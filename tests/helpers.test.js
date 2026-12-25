// One small test per helper: each helper can be checked on its own, without the rest of the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { approach, isStuck } from '../core/glove/SimulatedGlove.js';
import { exampleAssist, exampleRange } from '../core/data/exampleSessions.js';
import { activeRange, assistPercent, repsForFinger } from '../core/analytics/SessionSummarizer.js';
import { fitForRate, logGridRate, sumSquaredError } from '../core/analytics/RecoveryModel.js';
import { chartEndDay, fingerChipsViewModel, historyRowViewModel, sampleCurve, tilesViewModel, weekTicks } from '../core/viewmodels/progressViewModel.js';
import { cloudNotice, loginViewModel, moveOffer, syncPill } from '../core/viewmodels/accountViewModel.js';

const always = (value) => () => value;              // a "random" source that always returns value

// ---------------------------------------------------------------- simulated glove
test('approach moves part way toward the goal, and never past it', () => {
  assert.equal(approach(0, 100, 0.5, 1), 50);
  assert.equal(approach(0, 100, 5, 1), 100);
  assert.equal(approach(80, 20, 0, 1), 80);
});

test('isStuck is true late in the opening phase and during hold', () => {
  assert.equal(isStuck({ phase: 'open', phaseTime: 0.5 }), false);
  assert.equal(isStuck({ phase: 'open', phaseTime: 1.5 }), true);
  assert.equal(isStuck({ phase: 'hold', phaseTime: 0 }), true);
  assert.equal(isStuck({ phase: 'close', phaseTime: 3 }), false);
});

// ---------------------------------------------------------------- example history
test('exampleRange starts at the starting range and rises toward the plateau', () => {
  const noNoise = always(0.5);
  assert.deepEqual(exampleRange(0, noNoise), [30, 36, 33, 25, 20]);
  const later = exampleRange(300, noNoise);
  assert.deepEqual(later, [86, 93, 90, 77, 70]);
});

test('exampleAssist falls from about 70% toward 22%', () => {
  const noNoise = always(0.5);
  assert.deepEqual(exampleAssist(0, noNoise), [70, 70, 70, 70, 70]);
  assert.deepEqual(exampleAssist(300, noNoise), [22, 22, 22, 22, 22]);
});

// ---------------------------------------------------------------- session summary
const rep = (focus, lowestBend, lowestOwn) => ({ focus, lowestBend, lowestOwn });

test('repsForFinger keeps only the reps that worked that finger', () => {
  const session = {
    exercise: { isTargeted: (i, focus) => i === focus },
    records: [rep(0, [], []), rep(1, [], []), rep(0, [], [])],
  };
  assert.equal(repsForFinger(session, 0).length, 2);
  assert.equal(repsForFinger(session, 4).length, 0);
});

test('activeRange is the furthest own opening (100 - lowest own bend), or null with no reps', () => {
  const reps = [rep(0, [10], [59.6]), rep(0, [10], [44.4])];
  assert.equal(activeRange(reps, 0), 56);
  assert.equal(activeRange([], 0), null);
});

test('assistPercent is the average share of the opening the glove did', () => {
  const reps = [rep(0, [0], [50]), rep(0, [0], [30])];   // fully open; patient opened 50% and 70% alone
  assert.equal(assistPercent(reps, 0, true), 40);
  assert.equal(assistPercent(reps, 0, false), 0);
  assert.equal(assistPercent([], 0, true), null);
});

// ---------------------------------------------------------------- recovery curve fit
test('logGridRate runs from kMin to kMax', () => {
  assert.ok(Math.abs(logGridRate(0, 10, 0.01, 1) - 0.01) < 1e-12);
  assert.ok(Math.abs(logGridRate(10, 10, 0.01, 1) - 1) < 1e-12);
  assert.ok(Math.abs(logGridRate(5, 10, 0.01, 1) - 0.1) < 1e-12);   // halfway on a log scale
});

test('fitForRate recovers A and B exactly from perfect data', () => {
  const A = 90, B = 30, k = 0.05;
  const points = [0, 5, 10, 20, 40].map((t) => ({ t, y: A - (A - B) * Math.exp(-k * t) }));
  const fit = fitForRate(points, k);
  assert.ok(Math.abs(fit.A - A) < 1e-6 && Math.abs(fit.B - B) < 1e-6);
  assert.ok(fit.sse < 1e-9);
});

test('fitForRate rejects a plateau outside 0-100%', () => {
  const points = [0, 5, 10].map((t) => ({ t, y: 20 + 8 * t }));   // straight line up: plateau far above 100
  assert.equal(fitForRate(points, 0.003), null);
});

test('sumSquaredError adds up squared misses', () => {
  const points = [{ t: 0, y: 32 }, { t: 0, y: 27 }];   // curve value at t=0 is B = 30
  assert.equal(sumSquaredError(points, 90, 30, 0.1), 4 + 9);
});

// ---------------------------------------------------------------- progress screen
test('chartEndDay leaves room for the projection or the plateau', () => {
  assert.equal(chartEndDay({ status: 'few', lastDay: 3 }), 17);
  assert.equal(chartEndDay({ status: 'plateau', lastDay: 30 }), 72);
  assert.equal(chartEndDay({ status: 'eta', lastDay: 30, dayGoal: 60 }), 67);
});

test('weekTicks labels every week on short charts and thins out on long ones', () => {
  assert.deepEqual(weekTicks(14).map((w) => w.label), ['wk 0', 'wk 1', 'wk 2']);
  assert.deepEqual(weekTicks(100).map((w) => w.t), [0, 28, 56, 84]);
});

test('sampleCurve returns evenly spaced points from start to end', () => {
  const points = sampleCurve({ valueAt: (t) => t * 2 }, 10, 20, 4);
  assert.deepEqual(points, [{ t: 10, y: 20 }, { t: 12.5, y: 25 }, { t: 15, y: 30 }, { t: 17.5, y: 35 }, { t: 20, y: 40 }]);
});

test('tilesViewModel shows dashes before any session', () => {
  const tiles = tilesViewModel({ latestRange: null, change: null, count: 0 });
  assert.equal(tiles.latest.value, '–');
  assert.equal(tiles.change.value, '–');
  assert.equal(tiles.span, 'Save a session to begin');
});

test('tilesViewModel rounds and signs the numbers', () => {
  const tiles = tilesViewModel({ latestRange: 61.6, change: 12.2, count: 3, firstDate: '2026-11-01T12:00:00Z', lastDate: '2026-11-20T12:00:00Z' });
  assert.deepEqual(tiles.latest, { value: '62', unit: '%' });
  assert.deepEqual(tiles.change, { value: '+12', unit: ' pts' });
  assert.equal(tiles.count, '3');
});

test('fingerChipsViewModel marks only the chosen chip', () => {
  const chips = fingerChipsViewModel(2);
  assert.equal(chips.length, 6);
  assert.deepEqual(chips.filter((c) => c.selected).map((c) => c.value), [2]);
});

test('historyRowViewModel shows the hand opening, and a dash for help in active-range sessions', () => {
  const row = historyRowViewModel({ date: '2026-11-01T12:00:00Z', exercise: 'open', mode: 'active', activeRange: [50, 60, 70, 80, 90], assistPct: [0, 0, 0, 0, 0], handOpening: [60, 70, 80, 70, 70] });
  assert.equal(row.range, '70%');
  assert.equal(row.help, '–');
  assert.equal(row.tag, 'Saved');
});

// ---------------------------------------------------------------- account screen
test('cloudNotice explains why cloud backup is off, or is null when it works', () => {
  assert.match(cloudNotice('not-configured').title, /not set up/);
  assert.match(cloudNotice('unavailable').title, /reach/);
  assert.equal(cloudNotice('signed-in'), null);
});

test('syncPill shows where the sessions are', () => {
  assert.deepEqual(syncPill(false, 'synced'), { text: 'On this device', tone: '' });
  assert.deepEqual(syncPill(true, 'synced'), { text: 'Backed up', tone: 'sync-ok' });
  assert.equal(syncPill(true, 'error').tone, 'sync-error');
  assert.equal(syncPill(true, 'pending').text, 'Not backed up yet');
});

test('moveOffer appears only when signed in with sessions saved on the device', () => {
  assert.equal(moveOffer(false, 3).visible, false);
  assert.equal(moveOffer(true, 0).visible, false);
  assert.match(moveOffer(true, 1).text, /^1 session was saved/);
  assert.match(moveOffer(true, 3).text, /^3 sessions were saved/);
});

test('loginViewModel: waits while checking for a saved sign-in', () => {
  const vm = loginViewModel({ cloudStatus: 'signed-out', ready: false, onDevice: false });
  assert.deepEqual(vm, { locked: true, checking: true, showForm: false, notice: null, showOnDevice: false });
});

test('loginViewModel: shows the form when signed out, and unlocks when signed in', () => {
  assert.equal(loginViewModel({ cloudStatus: 'signed-out', ready: true, onDevice: false }).showForm, true);
  assert.equal(loginViewModel({ cloudStatus: 'signed-in', ready: true, onDevice: false }).locked, false);
});

test('loginViewModel: offers "use on this device" only when sign-in is impossible', () => {
  const off = loginViewModel({ cloudStatus: 'not-configured', ready: true, onDevice: false });
  assert.equal(off.showOnDevice, true);
  assert.equal(off.showForm, false);
  assert.ok(off.notice);
  assert.equal(loginViewModel({ cloudStatus: 'signed-out', ready: true, onDevice: false }).showOnDevice, false);
  assert.equal(loginViewModel({ cloudStatus: 'not-configured', ready: true, onDevice: true }).locked, false);
});
