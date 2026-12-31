import { FINGER_COUNT, FINGER_SYNC, MODES, PHASES } from '../config.js';
import { EventEmitter } from '../events.js';
import { zeros } from '../util.js';
import { getExercise, openTargets, totalReps } from './exercises.js';
import { OpenHandCheck } from './OpenHandCheck.js';

const PHASE_PROMPTS = {
  hold: () => 'Hold it open',
  close: () => 'Relax. The springs will close your hand',
  rest: () => 'Rest',
};

/** True when every finger that's asked to open (target below 100) is within `tolerance` of its target bend. */
export function fingersReached(bend, targets, tolerance) {
  return targets.every((target, i) => target >= 100 || bend[i] <= target + tolerance);
}

/** A fresh record of one rep's extremes: lowest bend (most open), lowest own bend, highest bend. */
const emptyRep = () => ({ lowestBend: zeros(FINGER_COUNT).fill(100), lowestOwn: zeros(FINGER_COUNT).fill(100), highestBend: zeros(FINGER_COUNT) });

/**
 * One run of an exercise. Has no DOM or Bluetooth code: it moves through the
 * phases of each rep, produces target bends, and records for every completed rep how far each
 * finger opened (lowest bend), how far it opened by the patient's own effort, and the highest
 * bend (so finger-by-finger can tell how much the other fingers moved). After the last rep it runs
 * the open-hand check (motors off), whose result is the recovery measurement.
 *
 * The opening phase waits for the flex sensors: it only ends once the fingers reach their target
 * (or after FINGER_SYNC.maxWait extra seconds), so the hold starts when the hand is really open.
 *
 * Events: 'phase' (session), 'rep' (session), 'check' (session: the open-hand check began),
 *         'complete' (session)
 */
export class ExerciseSession extends EventEmitter {
  #rep = emptyRep();
  #check = null;
  #lastBend = null;   // latest bend reading, used to wait for the fingers at the end of the opening phase

  /** Sets up one run of an exercise: its mode, total reps, and empty records. */
  constructor({ exerciseId, modeId, repsPerSet, openingLimits = null, phases = PHASES, now = () => new Date() }) {
    super();
    this.exercise = getExercise(exerciseId);
    this.mode = MODES[this.exercise.fixedMode ?? modeId] ?? MODES.passive;   // older 'assist' sessions run as Passive
    this.repsPerSet = repsPerSet;
    this.openingLimits = openingLimits;   // opening % per finger the glove may reach (null = no extra limit)
    this.totalReps = totalReps(this.exercise, repsPerSet);
    this.phases = phases;
    this.startedAt = now();

    this.repsDone = 0;
    this.focus = 0; // finger being worked in finger-by-finger
    this.phaseIndex = 0;
    this.phaseTime = 0;
    this.elapsed = 0;
    this.targets = zeros(FINGER_COUNT);
    this.records = []; // [{ focus, lowestBend[5], lowestOwn[5], highestBend[5] }]
    this.finished = false;
    this.stoppedEarly = false;

  }

  /** The open-hand check while it runs (after the last rep), otherwise null. */
  get check() { return this.#check; }
  /** True while the glove's motors may help: never during the open-hand check. */
  get motorsOn() { return this.mode.gloveHelps && !this.#check; }
  /** Widest opening per finger from the open-hand check, or null if it didn't finish a try. */
  get handOpening() { return this.#check?.result ?? null; }

  /** Name of the current phase: close, hold, open, rest, or the check's fist, spread, relax. */
  get phase() { return this.#check ? this.#check.phase : this.phases[this.phaseIndex].name; }
  /** Length of the current phase in seconds. */
  get phaseDuration() { return this.#check ? this.#check.phaseDuration : this.phases[this.phaseIndex].duration; }
  /** True while the opening phase has run its normal time and is waiting for the fingers to get there. */
  get waitingForFingers() { return !this.#check && this.phase === 'open' && this.phaseTime >= this.phaseDuration; }
  /** How far through the current phase, from 0 to 1. */
  get phaseProgress() { return this.#check ? this.#check.phaseProgress : Math.min(1, this.phaseTime / this.phaseDuration); }
  /** The rep number to show (starts at 1, never past the total). */
  get currentRep() { return Math.min(this.repsDone + 1, this.totalReps); }

  /** What to tell the patient right now. */
  get prompt() {
    if (this.#check) return this.#check.prompt;
    if (this.phase !== 'open') return PHASE_PROMPTS[this.phase]();
    if (this.waitingForFingers) return this.mode.id === 'passive' ? 'The glove is still opening your hand' : 'Keep going, open a little more';
    return this.mode.id === 'passive' ? 'Relax. The glove will open your hand' : this.exercise.openPrompt(this.focus);
  }

  /** Context the glove driver needs each tick. */
  get gloveContext() {
    const mode = this.#check ? 'active' : this.mode.id;      // the check is always on the patient's own
    return { mode, phase: this.phase, phaseTime: this.#check ? this.#check.phaseTime : this.phaseTime, targets: this.targets };
  }

  /** Advance time and update targets. */
  advance(dt) {
    if (this.finished) return;
    if (this.#check) return this.#advanceCheck(dt);
    this.phaseTime += dt;
    this.elapsed += dt;

    while (this.phaseTime >= this.phaseDuration) {
      if (this.#fingersNotThereYet()) break;             // keep the target where it is and wait
      const overflow = this.phaseTime - this.phaseDuration;
      this.phaseTime = this.phase === 'open' ? Math.min(overflow, dt) : overflow;   // the hold starts on arrival
      this.phaseIndex += 1;
      if (this.phaseIndex >= this.phases.length) {
        this.phaseIndex = 0;
        this.#completeRep();
        if (this.finished || this.#check) return;    // the check sets its own targets from here on
      }
      this.emit('phase', this);
    }
    this.targets = this.#targetsNow();
  }

  /** Feed the latest glove reading so each rep's extremes are tracked. Own bend is never below the total. */
  recordSample({ bend, patient }) {
    if (this.finished) return;
    if (this.#check) return this.#check.recordSample({ bend });
    this.#lastBend = bend;
    const rep = this.#rep;
    for (let i = 0; i < FINGER_COUNT; i++) {
      rep.lowestBend[i] = Math.min(rep.lowestBend[i], bend[i]);
      rep.lowestOwn[i] = Math.min(rep.lowestOwn[i], Math.max(patient[i], bend[i]));
      rep.highestBend[i] = Math.max(rep.highestBend[i], bend[i]);
    }
  }

  /** The person tapped Continue after unhooking the springs: the open-hand check starts. */
  continueCheck() {
    if (!this.#check?.waiting) return;
    this.#check.begin();
    this.emit('phase', this);
  }

  /** Stop before all reps are done. */
  stop() {
    if (this.finished) return;
    this.stoppedEarly = true;
    this.#finish();
  }

  /** Opening phase only: true while the fingers haven't reached their target and the extra wait isn't used up. */
  #fingersNotThereYet() {
    if (this.phase !== 'open' || !this.#lastBend) return false;
    if (this.phaseTime - this.phaseDuration >= FINGER_SYNC.maxWait) return false;      // move on anyway
    const goals = openTargets(this.exercise, this.focus, this.openingLimits);
    return !fingersReached(this.#lastBend, goals, FINGER_SYNC.tolerance);
  }

  /** Target bend for each finger at this moment of the rep: from 100 (relaxed) down to the open target and back. */
  #targetsNow() {
    const eased = 0.5 - 0.5 * Math.cos(Math.PI * this.phaseProgress);
    const openness = { open: eased, hold: 1, close: 1 - eased, rest: 0 }[this.phase];
    return openTargets(this.exercise, this.focus, this.openingLimits).map((goal) => 100 - (100 - goal) * openness);
  }

  /** Saves the finished rep's extremes, moves on to the next finger if needed, and ends the run after the last rep. */
  #completeRep() {
    this.records.push({ focus: this.focus, ...this.#rep });
    this.#rep = emptyRep();
    this.repsDone += 1;
    if (this.exercise.setsPerFinger) this.focus = Math.min(FINGER_COUNT - 1, Math.floor(this.repsDone / this.repsPerSet));
    this.emit('rep', this);
    if (this.repsDone >= this.totalReps) this.#startCheck();
  }

  /** All reps done: start the open-hand check with the motors off. */
  #startCheck() {
    this.#check = new OpenHandCheck();
    this.targets = this.#check.targets;
    this.emit('check', this);
  }

  /** Moves the open-hand check along and ends the session when its last try is done. */
  #advanceCheck(dt) {
    this.elapsed += dt;
    const changed = this.#check.advance(dt);
    this.targets = this.#check.targets;
    if (this.#check.finished) return this.#finish();
    if (changed) this.emit('phase', this);
  }

  /** Marks the session finished and tells listeners. */
  #finish() {
    this.finished = true;
    this.targets = zeros(FINGER_COUNT);
    this.emit('complete', this);
  }
}
