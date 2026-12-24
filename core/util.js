// Small pure helpers shared across modules.

/** Keeps value between min and max. */
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** An array of n zeros. */
export const zeros = (n = 5) => new Array(n).fill(0);

/** Average of the non-null values, or null if there are none. */
export function average(values) {
  const present = values.filter((v) => v != null);
  return present.length ? present.reduce((sum, v) => sum + v, 0) / present.length : null;
}

export const DAY_MS = 864e5;

/** Deterministic pseudo-random generator (linear congruential), for repeatable example data. */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
