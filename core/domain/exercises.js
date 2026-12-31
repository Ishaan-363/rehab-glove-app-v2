import { FINGERS, SAFETY } from '../config.js';

/** 'thumb' or 'index finger', used in prompts. */
const fingerPhrase = (focus) => (focus === 0 ? 'thumb' : `${FINGERS[focus].toLowerCase()} finger`);

/**
 * Exercise catalogue. The glove helps fingers OPEN (motors on the back of the hand); springs on the
 * palm side close them again. Targets are bend % (0 = open, 100 = fist), the same scale the glove uses.
 *   openTargets    bend % to reach at the most open point of each rep, per finger (null = finger rests)
 *   setsPerFinger  true = the rep count repeats once per finger
 *   allFingers     true = every finger works together (no single finger is highlighted)
 *   isTargeted     which fingers count toward this rep's results
 *   openPrompt     what to tell the patient while opening
 */
export const EXERCISES = Object.freeze({
  open: {
    id: 'open',
    name: 'Open hand',
    hint: 'All five fingers open together, hold, then the springs close the hand. The main daily exercise.',
    openTargets: [15, 10, 10, 10, 15],
    setsPerFinger: false,
    allFingers: true,
    fixedMode: null,
    isTargeted: () => true,
    openPrompt: () => 'Open your hand slowly',
  },
  lift: {
    id: 'lift',
    name: 'Finger by finger',
    hint: 'Each finger straightens on its own while the others stay relaxed. Measures finger independence.',
    openTargets: [15, 10, 10, 10, 15],
    setsPerFinger: true,
    allFingers: false,
    fixedMode: null,
    isTargeted: (finger, focus) => finger === focus,
    openPrompt: (focus) => `Straighten your ${fingerPhrase(focus)} slowly`,
  },
  thumb: {
    id: 'thumb',
    name: 'Thumb out',
    hint: 'The thumb moves out and away from the palm. Helps a thumb that stays tucked in.',
    openTargets: [10, null, null, null, null],
    setsPerFinger: false,
    allFingers: false,
    fixedMode: null,
    isTargeted: (finger) => finger === 0,
    openPrompt: () => 'Move your thumb out, away from your palm',
  },
});

/** Names of exercises from the earlier glove design, so older saved sessions still show a name. */
const OLD_EXERCISE_NAMES = Object.freeze({
  fist: 'Full fist (earlier glove)',
  finger: 'Finger by finger (earlier glove)',
  pinch: 'Pinch (earlier glove)',
  range: 'Active range test (earlier glove)',
});

/** Display name for any saved exercise id, including ones from the earlier design. */
export const exerciseName = (id) => EXERCISES[id]?.name ?? OLD_EXERCISE_NAMES[id] ?? id;

/** Looks up an exercise by id; throws if the id is unknown. */
export const getExercise = (id) => {
  const exercise = EXERCISES[id];
  if (!exercise) throw new Error(`Unknown exercise "${id}"`);
  return exercise;
};

/**
 * Bend % to reach at the most open point of one rep. Fingers not worked in this rep get 100
 * (no opening asked, so the motor stays slack). Never below the safety limit, and never more open
 * than the finger's opening limit (opening %, from the hand questions and the last check).
 */
export function openTargets(exercise, focus, limits = null) {
  return exercise.openTargets.map((bend, i) => {
    if (bend == null || !exercise.isTargeted(i, focus)) return 100;
    return Math.max(bend, SAFETY.minBendPercent, 100 - (limits?.[i] ?? 100));
  });
}

/** Total reps: finger-by-finger repeats the count once for each finger. */
export const totalReps = (exercise, repsPerSet) => (exercise.setsPerFinger ? repsPerSet * FINGERS.length : repsPerSet);
