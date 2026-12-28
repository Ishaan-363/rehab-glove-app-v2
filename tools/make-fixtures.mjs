// Writes shared test vectors to fixtures/ from the JavaScript core.
// An iOS port (Swift or otherwise) can load these JSON files in its own tests and check that it
// decodes the glove's packets and computes recovery exactly like the web app.
// Run: node tools/make-fixtures.mjs
import { writeFileSync } from 'node:fs';
import { RecoveryCurve, projectToGoal, protocol, summaryViewModel, generateExampleSessions } from '../core/index.js';

const hex = (view) => [...new Uint8Array(view.buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

const reading = { bend: [10, 20, 30, 40, 50], patient: [5, 10, 15, 20, 25], raw: [1200, 1300, 1400, 1500, 4095] };
const statusBytes = new Uint8Array([255, 2, 1, 0b00101]);
const protocolFixture = {
  fingerPacket: { hex: hex(protocol.encodeFingerPacket(reading)), decoded: reading },
  statusPacket: { hex: [...statusBytes].map((b) => b.toString(16).padStart(2, '0')).join(''), decoded: protocol.decodeStatusPacket(new DataView(statusBytes.buffer)) },
  commands: {
    targets: { input: [10.4, 120, -3, 50, 0], output: protocol.Commands.targets([10.4, 120, -3, 50, 0]) },
    passive: protocol.Commands.mode('P'), stop: protocol.Commands.stop(), calibrateOpen: protocol.Commands.calibrate('open'), ping: protocol.Commands.ping(),
  },
};

const truth = new RecoveryCurve({ A: 85, B: 30, k: 0.05 });
const points = [0, 3, 7, 10, 14, 21, 28, 35].map((t) => ({ t, y: Number(truth.valueAt(t).toFixed(4)) }));
const fit = RecoveryCurve.fit(points);
const proj = projectToGoal(points, 80);
const recoveryFixture = {
  points,
  expectedFit: { A: fit.A, B: fit.B, k: fit.k, tolerance: { A: 1, B: 1, k: 0.005 } },
  projectionGoal80: { status: proj.status, weeksLeft: proj.weeksLeft },
  exampleSessions: generateExampleSessions({ end: new Date('2026-12-01T12:00:00Z') }),
};

const summary = { exercise: 'fist', mode: 'passive', reps: 3, durationSec: 75, activeRange: [50, 60, null, 70, 80], assistPct: [10, 0, null, 5, 5], independence: null };
const viewModelFixture = { summaryInput: summary, summaryViewModel: summaryViewModel(summary) };

writeFileSync('fixtures/protocol.json', JSON.stringify(protocolFixture, null, 2));
writeFileSync('fixtures/recovery.json', JSON.stringify(recoveryFixture, null, 2));
writeFileSync('fixtures/viewmodels.json', JSON.stringify(viewModelFixture, null, 2));
console.log('fixtures written');
