import { FINGER_COUNT } from '../config.js';
import { average, clamp } from '../util.js';

/**
 * Turns a finished ExerciseSession into the summary that is saved and charted.
 *
 *   activeRange[i]  furthest finger i opened by the patient's own effort during the reps
 *                   (opening % = 100 - bend %)
 *   assistPct[i]    average share of each rep's opening the glove did (0 when the glove never helps)
 *   independence    finger-by-finger only: 100 - (other fingers' movement / worked finger's movement x 100)
 *   handOpening[i]  widest own opening for finger i in the open-hand check (null = check not done);
 *                   this is the recovery measurement
 *
 * activeRange and assistPct are only estimates (the glove can't measure the motor's force), so the
 * app no longer shows them; they are still saved so the database and older sessions stay the same.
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
    handOpening: session.handOpening,
    stoppedEarly: session.stoppedEarly,
  };
}

/** The completed reps that worked finger i. */
export function repsForFinger(session, i) {
  return session.records.filter((rec) => session.exercise.isTargeted(i, rec.focus));
}

/** Furthest own-effort opening for finger i (100 - lowest own bend), or null if no rep worked it. */
export function activeRange(reps, i) {
  return reps.length ? Math.round(100 - Math.min(...reps.map((r) => r.lowestOwn[i]))) : null;
}

/** Average share of each rep's opening the glove did for finger i (0 when the glove never helps). */
export function assistPercent(reps, i, gloveHelps) {
  if (!reps.length) return null;
  if (!gloveHelps) return 0;
  const shares = reps.map((r) => {
    const total = 100 - r.lowestBend[i];
    const own = 100 - r.lowestOwn[i];
    return (total - own) / Math.max(total, 1);
  });
  return Math.round(average(shares) * 100);
}

/** How much a finger moved during one rep (highest bend - lowest bend). */
const movement = (rep, i) => rep.highestBend[i] - rep.lowestBend[i];

/** 100 = the other fingers stayed still while the worked finger moved. */
export function fingerIndependence(records) {
  const scores = records.map((rep) => {
    const others = [0, 1, 2, 3, 4].filter((j) => j !== rep.focus).map((j) => movement(rep, j));
    return 100 - (average(others) / Math.max(movement(rep, rep.focus), 1)) * 100;
  });
  return Math.round(clamp(average(scores), 0, 100));
}
