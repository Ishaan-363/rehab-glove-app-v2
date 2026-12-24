import { FINGERS } from '../config.js';

/**
 * One entry per finger for the live bars and hand drawing.
 * total = bend %, own = patient's part, help = glove's part, target = dashed line (null = hidden).
 */
export function liveFingersViewModel({ bend, patient }, session) {
  return FINGERS.map((name, i) => {
    const total = bend[i];
    const own = Math.min(patient[i], total);
    const targeted = !!session && session.exercise.isTargeted(i, session.focus);
    return {
      name,
      total,
      own,
      help: Math.max(0, total - own),
      valueText: String(Math.round(total)),
      target: targeted && session.exercise.showTargets ? session.targets[i] : null,
      focused: targeted && session.exercise.id !== 'fist' && session.exercise.id !== 'range',
    };
  });
}
