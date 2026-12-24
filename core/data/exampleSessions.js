import { clamp, DAY_MS, seededRandom } from '../util.js';

const START_RANGE = [30, 36, 33, 25, 20];   // % per finger on day 0
const PLATEAU = [86, 93, 90, 77, 70];       // % each finger levels off at
const RATE = 0.045;                         // how fast range rises
const SESSION_DAYS = [0, 2, 4, 6, 8, 10, 13, 15, 17, 20, 22, 24, 27, 29, 31, 34, 36, 38];
const ROTATION = ['range', 'fist', 'finger', 'fist', 'range', 'pinch'];

/** Active range per finger on a given day: the recovery curve plus a little noise. */
export function exampleRange(day, rand) {
  return START_RANGE.map((s, i) =>
    Math.round(clamp(PLATEAU[i] - (PLATEAU[i] - s) * Math.exp(-RATE * day) + (rand() - 0.5) * 7, 0, 100)));
}

/** Glove help per finger on a given day: falls from about 70% toward 22%. */
export function exampleAssist(day, rand) {
  return START_RANGE.map(() => Math.round(clamp(22 + 48 * Math.exp(-0.05 * day) + (rand() - 0.5) * 8, 0, 100)));
}

/** Keeps only thumb and index values: a pinch doesn't work the other fingers. */
const pinchOnly = (values) => [values[0], values[1], null, null, null];

/** One example session record, in the same shape as a saved real session. */
function exampleSession(start, day, index, rand) {
  const range = exampleRange(day, rand);
  const assist = exampleAssist(day, rand);
  const exercise = ROTATION[index % ROTATION.length];
  return {
    date: new Date(start.getTime() + day * DAY_MS).toISOString(),
    exercise,
    mode: exercise === 'range' ? 'active' : 'assist',
    reps: 10,
    durationSec: 300 + Math.round(rand() * 200),
    activeRange: exercise === 'pinch' ? pinchOnly(range) : range,
    assistPct: exercise === 'range' ? [0, 0, 0, 0, 0] : exercise === 'pinch' ? pinchOnly(assist) : assist,
    independence: exercise === 'finger' ? Math.round(40 + day * 0.9 + (rand() - 0.5) * 6) : null,
    example: true,
  };
}

/**
 * Simulated history for the demo: 18 sessions over the 5-6 weeks before `end` whose active
 * range follows the same levelling-off curve the recovery model fits.
 * Every record is marked `example: true` so the UI can label and hide it.
 */
export function generateExampleSessions({ end = new Date(), seed = 7 } = {}) {
  const rand = seededRandom(seed);
  const start = new Date(end.getTime() - 40 * DAY_MS);   // ends two days before `end`
  start.setHours(16, 0, 0, 0);
  return SESSION_DAYS.map((day, index) => exampleSession(start, day, index, rand));
}
