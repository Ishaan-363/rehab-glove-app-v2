import { FINGER_COUNT } from '../config.js';
import { average, clamp } from '../util.js';

/**
 * Turns a finished ExerciseSession into the summary that is saved and charted.
 *
 *   activeRange[i]  best own-effort peak for finger i across its reps (% of range)
 *   assistPct[i]    average share of each rep the glove finished (0 when the glove never helps)
 *   independence    finger-by-finger only: 100 - (other fingers' bend / target finger's bend x 100)
 *
 * Fingers the exercise does not target are null. Returns null if no rep was completed.
 */
export function summarizeSession(session) {
  const { exercise, mode, records } = session;
  if (!records.length) return null;
  const fingers = Array.from({ length: FINGER_COUNT }, (_, i) => repsForFinger(session, i));
  return {
    date: session.startedAt.toISOString(),
    exercise: exercise.id,
    mode: mode.id,
    reps: records.length,
    durationSec: Math.round(session.elapsed),
    activeRange: fingers.map((reps, i) => activeRange(reps, i)),
    assistPct: fingers.map((reps, i) => assistPercent(reps, i, mode.gloveHelps)),
    independence: exercise.setsPerFinger ? fingerIndependence(records) : null,
    stoppedEarly: session.stoppedEarly,
  };
}

/** The completed reps that worked finger i. */
export function repsForFinger(session, i) {
  return session.records.filter((rec) => session.exercise.isTargeted(i, rec.focus));
}

/** Best own-effort bend for finger i, or null if no rep worked it. */
export function activeRange(reps, i) {
  return reps.length ? Math.round(Math.max(...reps.map((r) => r.peakOwn[i]))) : null;
}

/** Average share of each rep the glove finished for finger i (0 when the glove never helps). */
export function assistPercent(reps, i, gloveHelps) {
  if (!reps.length) return null;
  if (!gloveHelps) return 0;
  const shares = reps.map((r) => (r.peakBend[i] - r.peakOwn[i]) / Math.max(r.peakBend[i], 1));
  return Math.round(average(shares) * 100);
}

/** 100 = the other fingers stayed still while the target finger moved. */
export function fingerIndependence(records) {
  const scores = records.map(({ focus, peakBend }) => {
    const others = peakBend.filter((_, j) => j !== focus);
    return 100 - (average(others) / Math.max(peakBend[focus], 1)) * 100;
  });
  return Math.round(clamp(average(scores), 0, 100));
}
