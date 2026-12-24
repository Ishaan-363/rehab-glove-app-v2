import { FINGERS, SAFETY } from '../config.js';

/** 'thumb' or 'index finger', used in prompts. */
const fingerPhrase = (focus) => (focus === 0 ? 'thumb' : `${FINGERS[focus].toLowerCase()} finger`);

/**
 * Exercise catalogue.
 *   peaks          target bend % per finger at the top of each rep
 *   setsPerFinger  true = the rep count repeats once per finger
 *   fixedMode      forces a glove mode (the range test never lets the glove help)
 *   capToSafety    clamp peaks to the glove's safe pulling limit
 *   isTargeted     which fingers count toward this rep's results
 *   closePrompt    what to tell the patient during the closing phase
 */
export const EXERCISES = Object.freeze({
  fist: {
    id: 'fist',
    name: 'Full fist',
    hint: 'All five fingers close together, hold, then open. The main daily exercise.',
    peaks: [70, 85, 85, 85, 85],
    setsPerFinger: false,
    fixedMode: null,
    capToSafety: true,
    showTargets: true,
    isTargeted: () => true,
    closePrompt: () => 'Close your hand slowly',
  },
  finger: {
    id: 'finger',
    name: 'Finger by finger',
    hint: 'Each finger bends on its own while the others stay relaxed. Measures finger independence.',
    peaks: [80, 85, 85, 85, 85],
    setsPerFinger: true,
    fixedMode: null,
    capToSafety: true,
    showTargets: true,
    isTargeted: (finger, focus) => finger === focus,
    closePrompt: (focus) => `Bend your ${fingerPhrase(focus)} slowly`,
  },
  pinch: {
    id: 'pinch',
    name: 'Pinch',
    hint: 'Thumb and index finger move toward each other. Practises fine grip.',
    peaks: [60, 65, 0, 0, 0],
    setsPerFinger: false,
    fixedMode: null,
    capToSafety: true,
    showTargets: true,
    isTargeted: (finger) => finger < 2,
    closePrompt: () => 'Bring thumb and index finger together',
  },
  range: {
    id: 'range',
    name: 'Active range test',
    hint: 'The glove stays slack and only measures. Close the hand as far as possible. Best for tracking recovery.',
    peaks: [100, 100, 100, 100, 100],
    setsPerFinger: false,
    fixedMode: 'active',
    capToSafety: false,
    showTargets: false,
    isTargeted: () => true,
    closePrompt: () => 'Close your hand as far as you can on your own',
  },
});

/** Looks up an exercise by id; throws if the id is unknown. */
export const getExercise = (id) => {
  const exercise = EXERCISES[id];
  if (!exercise) throw new Error(`Unknown exercise "${id}"`);
  return exercise;
};

/** Peak targets for one rep, with the safety cap and the finger-by-finger focus applied. */
export function peakTargets(exercise, focus) {
  return exercise.peaks.map((peak, i) => {
    if (!exercise.isTargeted(i, focus)) return 0;
    return exercise.capToSafety ? Math.min(peak, SAFETY.maxBendPercent) : peak;
  });
}

/** Total reps: finger-by-finger repeats the count once for each finger. */
export const totalReps = (exercise, repsPerSet) => (exercise.setsPerFinger ? repsPerSet * FINGERS.length : repsPerSet);
