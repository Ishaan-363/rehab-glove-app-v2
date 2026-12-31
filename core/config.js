// App-wide constants. Change values here rather than inside modules.

export const FINGERS = Object.freeze(['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']);
export const FINGER_COUNT = FINGERS.length;

/** Bluetooth IDs. Must match RehabGlove.ino. */
export const BLE_UUID = Object.freeze({
  service: '6e1d0001-8c3a-4b7e-9f2a-3c5d7e9a1b20',
  fingerData: '6e1d0002-8c3a-4b7e-9f2a-3c5d7e9a1b20',
  command: '6e1d0003-8c3a-4b7e-9f2a-3c5d7e9a1b20',
  status: '6e1d0004-8c3a-4b7e-9f2a-3c5d7e9a1b20',
});

/** Glove modes. `code` is the letter sent in the MODE: command. */
export const MODES = Object.freeze({
  passive: Object.freeze({ id: 'passive', name: 'Passive', code: 'P', gloveHelps: true }),
  active: Object.freeze({ id: 'active', name: 'On my own', code: 'R', gloveHelps: false }),
});

/**
 * One repetition = these phases in order (seconds). The glove's motors pull the fingers open from
 * the back and springs on the palm side pull them closed, so each rep opens the hand (with help
 * when needed), holds it open, then lets the springs close it.
 */
export const PHASES = Object.freeze([
  Object.freeze({ name: 'open', duration: 2.6 }),
  Object.freeze({ name: 'hold', duration: 1.2 }),
  Object.freeze({ name: 'close', duration: 2.4 }),
  Object.freeze({ name: 'rest', duration: 1.0 }),
]);

/**
 * Keeps each rep in step with the flex sensors: the opening phase doesn't end until the worked
 * fingers have actually reached their target, so the glove doesn't switch from opening to letting
 * go while the finger has barely moved. It waits at most maxWait extra seconds, then moves on.
 */
export const FINGER_SYNC = Object.freeze({
  tolerance: 8,   // % bend: a finger this close to its target counts as there
  maxWait: 5,     // s: longest the opening phase waits for the fingers after its normal 2.6 s
});

/**
 * Open-hand check, run after the last rep of every exercise with the motors off.
 * Each try: make a loose fist, then open as wide as possible. The widest opening of the
 * tries is the day's recovery measurement.
 */
export const OPEN_HAND_CHECK = Object.freeze({
  tries: 3,
  waitForSprings: true, // pause first so the springs can be unhooked (they would pull the hand closed)
  fistBend: 60, // target shown for the loose fist (%)
  phases: Object.freeze([
    Object.freeze({ name: 'fist', duration: 2.5 }),
    Object.freeze({ name: 'spread', duration: 4.0 }),
    Object.freeze({ name: 'relax', duration: 1.5 }),
  ]),
});

export const SAFETY = Object.freeze({
  minBendPercent: 5, // the glove never pulls a finger straighter than this (protects against over-straightening)
});

/**
 * How far the glove may open the fingers, as opening % (100 = fully open). The hand questions pick a
 * starting level; after that each finger's limit follows its own last open-hand check.
 */
export const OPENING_LIMIT = Object.freeze({
  levels: Object.freeze({ 1: 40, 2: 60, 3: 75, 4: 90 }),   // starting level -> opening %
  step: 10,       // each finger may open this much further than it did on its own in the last check
  max: 90,        // never more than this (the glove also keeps SAFETY.minBendPercent)
  unanswered: 1,  // level used until the hand questions are answered
});

export const TIMING = Object.freeze({
  tickMs: 50, // app loop
  pingMs: 500, // keep-alive to the glove's watchdog
  targetSendMs: 150, // how often targets are sent during an exercise
  gloveViewRefreshTicks: 4,
});

export const REPS = Object.freeze({ min: 3, max: 30, default: 10 });

export const PROJECTION = Object.freeze({
  defaultGoal: 80,
  minGoal: 30,
  maxGoal: 100,
  minSessionsForCurve: 3,
  minSessionsForEstimate: 7,
  maxDaysAhead: 365,
});

export const STORAGE_KEYS = Object.freeze({
  sessions: 'rg_sessions',
  profile: 'rg_profile',
  showExamples: 'rg_showEx',
  calibratedAt: 'rg_calibratedAt',
});

export const DEFAULT_PROFILE = Object.freeze({ name: 'Demo patient', hand: 'right', goal: PROJECTION.defaultGoal, answers: null });
