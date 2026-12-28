import { clamp, DAY_MS, seededRandom } from '../util.js';

const START_RANGE = [30, 36, 33, 25, 20];   // % per finger on day 0
const PLATEAU = [86, 93, 90, 77, 70];       // % each finger levels off at
const RATE = 0.045;                         // how fast range rises
const START_OPENING = [25, 32, 30, 22, 18];   // hand opening % per finger on day 0
const OPENING_PLATEAU = [86, 93, 90, 79, 72];
const SESSION_DAYS = [0, 2, 4, 6, 8, 10, 13, 15, 17, 20, 22, 24, 27, 29, 31, 34, 36, 38];
const ROTATION = ['open', 'open', 'lift', 'open', 'thumb', 'open'];

/** Own opening per finger during the exercise on a given day: the recovery curve plus a little noise. */
export function exampleRange(day, rand) {
  return START_RANGE.map((s, i) =>
    Math.round(clamp(PLATEAU[i] - (PLATEAU[i] - s) * Math.exp(-RATE * day) + (rand() - 0.5) * 7, 0, 100)));
}

/** Open-hand check result per finger on a given day: the recovery curve plus a little noise. */
export function exampleOpening(day, rand) {
  return START_OPENING.map((s, i) =>
    Math.round(clamp(OPENING_PLATEAU[i] - (OPENING_PLATEAU[i] - s) * Math.exp(-RATE * day) + (rand() - 0.5) * 6, 0, 100)));
}

/** Glove help per finger on a given day: falls from about 70% toward 22%. */
export function exampleAssist(day, rand) {
  return START_RANGE.map(() => Math.round(clamp(22 + 48 * Math.exp(-0.05 * day) + (rand() - 0.5) * 8, 0, 100)));
}

/** Keeps only the thumb value: Thumb out doesn't work the other fingers. */
const thumbOnly = (values) => [values[0], null, null, null, null];

/** One example session record, in the same shape as a saved real session. */
function exampleSession(start, day, index, rand) {
  const range = exampleRange(day, rand);
  const assist = exampleAssist(day, rand);
  const exercise = ROTATION[index % ROTATION.length];
  return {
    date: new Date(start.getTime() + day * DAY_MS).toISOString(),
    exercise,
    mode: 'passive',
    reps: 10,
    durationSec: 300 + Math.round(rand() * 200),
    activeRange: exercise === 'thumb' ? thumbOnly(range) : range,
    assistPct: exercise === 'thumb' ? thumbOnly(assist) : assist,
    independence: exercise === 'lift' ? Math.round(40 + day * 0.9 + (rand() - 0.5) * 6) : null,
    handOpening: exampleOpening(day, rand),
    example: true,
  };
}

/**
 * Simulated history for the demo: 18 sessions over the 5-6 weeks before `end` whose open-hand
 * check results follow the same levelling-off curve the recovery model fits.
 * Every record is marked `example: true` so the UI can label and hide it.
 */
export function generateExampleSessions({ end = new Date(), seed = 7 } = {}) {
  const rand = seededRandom(seed);
  const start = new Date(end.getTime() - 40 * DAY_MS);   // ends two days before `end`
  start.setHours(16, 0, 0, 0);
  return SESSION_DAYS.map((day, index) => exampleSession(start, day, index, rand));
}
