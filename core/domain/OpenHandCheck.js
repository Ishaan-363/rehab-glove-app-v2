import { FINGER_COUNT, OPEN_HAND_CHECK } from '../config.js';
import { zeros } from '../util.js';

const PROMPTS = {
  unhook: 'Unhook the springs, then tap Continue',
  fist: 'Make a loose fist',
  spread: 'Now open your hand as wide as you can',
  relax: 'Relax',
};

/**
 * The open-hand check at the end of an exercise: the recovery measurement.
 * The glove's motors are off, and it first waits (phase 'unhook') until the springs are unhooked
 * and begin() is called, so every bit of opening is the patient's own.
 * Opening % = 100 - the lowest bend reached while spreading (100 = fully open, as calibrated).
 * The widest opening per finger across the tries is the result.
 */
export class OpenHandCheck {
  #lowestBend = zeros(FINGER_COUNT).fill(100);
  #best = zeros(FINGER_COUNT).fill(null);

  /** Starts at the first try's fist phase. */
  constructor({ tries = OPEN_HAND_CHECK.tries, phases = OPEN_HAND_CHECK.phases, fistBend = OPEN_HAND_CHECK.fistBend,
    waitForSprings = OPEN_HAND_CHECK.waitForSprings } = {}) {
    this.waiting = waitForSprings;
    this.tries = tries;
    this.phases = phases;
    this.fistBend = fistBend;
    this.tryIndex = 0;
    this.phaseIndex = 0;
    this.phaseTime = 0;
    this.finished = false;
  }

  /** Name of the current phase: unhook (waiting for Continue), then fist, spread, relax per try. */
  get phase() { return this.waiting ? 'unhook' : this.phases[this.phaseIndex].name; }
  /** Length of the current phase in seconds (waiting has no length). */
  get phaseDuration() { return this.waiting ? Infinity : this.phases[this.phaseIndex].duration; }
  /** How far through the current phase, from 0 to 1. */
  get phaseProgress() { return this.waiting ? 0 : Math.min(1, this.phaseTime / this.phaseDuration); }
  /** The try number to show, starting at 1. */
  get currentTry() { return Math.min(this.tryIndex + 1, this.tries); }
  /** What to tell the patient right now. */
  get prompt() { return PROMPTS[this.phase]; }

  /** Guide bend per finger: relaxed, a loose fist, then fully open. Used by the simulator, never sent to motors. */
  get targets() {
    const bend = { fist: this.fistBend, spread: 0 }[this.phase] ?? 100;
    return zeros(FINGER_COUNT).fill(bend);
  }

  /** Widest opening per finger (0-100) from the finished tries, or null if no try finished. */
  get result() {
    return this.#best[0] == null ? null : this.#best.slice();
  }

  /** The springs are unhooked: start the first try. */
  begin() {
    this.waiting = false;
  }

  /** Advance time (nothing happens while waiting). Returns true when the phase changed. */
  advance(dt) {
    if (this.finished || this.waiting) return false;
    this.phaseTime += dt;
    let changed = false;
    while (!this.finished && this.phaseTime >= this.phaseDuration) {
      this.phaseTime -= this.phaseDuration;
      this.#nextPhase();
      changed = true;
    }
    return changed;
  }

  /** Feed the latest glove reading; only the spread phase counts. */
  recordSample({ bend }) {
    if (this.finished || this.phase !== 'spread') return;
    for (let i = 0; i < FINGER_COUNT; i++) this.#lowestBend[i] = Math.min(this.#lowestBend[i], bend[i]);
  }

  /** Moves to the next phase; saves the try when its spread phase ends; finishes after the last try. */
  #nextPhase() {
    if (this.phase === 'spread') this.#saveTry();
    this.phaseIndex += 1;
    if (this.phaseIndex < this.phases.length) return;
    this.phaseIndex = 0;
    this.tryIndex += 1;
    if (this.tryIndex >= this.tries) this.finished = true;
  }

  /** Keeps the widest opening so far for each finger, then resets for the next try. */
  #saveTry() {
    for (let i = 0; i < FINGER_COUNT; i++) {
      const opening = Math.round(Math.max(0, Math.min(100, 100 - this.#lowestBend[i])));
      this.#best[i] = Math.max(this.#best[i] ?? 0, opening);
    }
    this.#lowestBend.fill(100);
  }
}
