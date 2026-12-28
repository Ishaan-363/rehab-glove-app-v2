import { FINGERS } from '../config.js';

/** Opening % from bend % (0 bend = fully open = 100% opening). */
const opening = (bend) => 100 - bend;

/**
 * One entry per finger for the live bars, shown as OPENING % (taller = more open).
 * total = how open the finger is now, target = dashed line (null = hidden).
 */
export function liveFingersViewModel({ bend }, session) {
  return FINGERS.map((name, i) => {
    const total = opening(bend[i]);
    const inExercise = !!session && !session.check;           // the open-hand check shows no target lines
    const targeted = inExercise && session.exercise.isTargeted(i, session.focus);
    return {
      name,
      total,
      valueText: String(Math.round(total)),
      target: targeted ? opening(session.targets[i]) : null,
      focused: targeted && !session.exercise.allFingers,
    };
  });
}
