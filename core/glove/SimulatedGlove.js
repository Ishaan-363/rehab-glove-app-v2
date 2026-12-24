import { FINGER_COUNT } from '../config.js';
import { clamp, zeros } from '../util.js';
import { GloveSource } from './GloveSource.js';

/**
 * Demo glove: a simulated patient who can bend each finger part of the way
 * (`ability`), with the glove filling the gap in Assist and Passive modes.
 * Produces readings in the same shape as the real glove.
 */
export class SimulatedGlove extends GloveSource {
  #ownBend = zeros(FINGER_COUNT).map(() => 2);
  #assist = zeros(FINGER_COUNT);
  #clock = 0;
  #calibration = {
    open: [1180, 1210, 1195, 1225, 1240],
    fist: [2620, 2890, 2940, 2760, 2480],
  };

  // Default ability matches where the example history ends (about 6 weeks in),
  // so a demo session saved today fits the example trend.
  constructor({ ability = [0.76, 0.82, 0.8, 0.68, 0.61], random = Math.random } = {}) {
    super('demo');
    this.ability = ability;
    this.random = random;
  }

  /** The demo glove connects instantly, with a fixed battery level. */
  async connect() {
    this.updateStatus({ connected: true, battery: 87, estop: false, stallMask: 0 });
  }

  /** Marks the demo glove as disconnected. */
  disconnect() {
    this.updateStatus({ connected: false });
  }

  /** Ignores commands: the simulator's behaviour comes from tick(). */
  send() {
    // Commands need no transport in the simulator; behaviour comes from tick().
  }

  /** Records the current raw readings as the open or fist position. */
  calibrate(which) {
    this.#calibration[which === 'open' ? 'open' : 'fist'] = this.reading.raw.slice();
  }

  /** Clears the stall and emergency-stop flags. */
  resetFlags() {
    this.updateStatus({ estop: false, stallMask: 0 });
  }

  /** Moves every finger one step and occasionally lowers the battery. */
  tick(dt, exercise) {
    this.#clock += dt;
    for (let i = 0; i < FINGER_COUNT; i++) this.#moveFinger(i, dt, exercise);
    this.#drainBattery();
  }

  /** Updates one finger: the patient's own bend, the glove's help, and the sensor readings. */
  #moveFinger(i, dt, exercise) {
    const target = exercise ? exercise.targets[i] : 0;
    this.#ownBend[i] = approach(this.#ownBend[i], this.#ownGoal(i, target, exercise), dt, 0.6);
    const assistSeconds = exercise?.mode === 'passive' ? 0.25 : 0.35;
    this.#assist[i] = approach(this.#assist[i], this.#assistGoal(i, target, exercise), dt, assistSeconds);

    const own = clamp(this.#ownBend[i] + (this.random() - 0.5) * 1.2, 0, 100);
    const total = clamp(own + this.#assist[i], 0, 100);
    this.reading.patient[i] = own;
    this.reading.bend[i] = total;
    this.reading.raw[i] = this.#rawReading(i, total);
  }

  /** How far the patient's own muscles try to bend finger i. */
  #ownGoal(i, target, exercise) {
    if (!exercise) return 2 + 1.5 * Math.sin(this.#clock * 1.11 + i * 1.3);   // small resting drift
    const ability = this.ability[i] * 100;
    return exercise.mode === 'passive' ? Math.min(target, ability * 0.3) : Math.min(target, ability);
  }

  /** How much bend the glove adds: always in Passive, only once the patient is stuck in Assist. */
  #assistGoal(i, target, exercise) {
    const shortfall = Math.max(0, target - this.#ownBend[i]);
    if (exercise?.mode === 'passive') return shortfall;
    if (exercise?.mode === 'assist' && isStuck(exercise)) return shortfall;
    return 0;
  }

  /** Raw sensor value for a bend %, using the calibration and a little noise. */
  #rawReading(i, bendPercent) {
    const { open, fist } = this.#calibration;
    return Math.round(open[i] + (fist[i] - open[i]) * bendPercent / 100 + (this.random() - 0.5) * 10);
  }

  /** Very rarely drops the battery by 1%, so the demo display changes over time. */
  #drainBattery() {
    if (this.random() < 0.0005) this.updateStatus({ battery: Math.max(20, this.status.battery - 1) });
  }
}

/** Move value toward goal, reaching it in about `seconds`. */
export const approach = (value, goal, dt, seconds) => value + (goal - value) * Math.min(1, dt / seconds);

/** In Assist mode the simulated patient gets stuck late in the closing phase and during the hold. */
export const isStuck = (exercise) => (exercise.phase === 'close' && exercise.phaseTime > 1.1) || exercise.phase === 'hold';
