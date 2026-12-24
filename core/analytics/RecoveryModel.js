import { PROJECTION } from '../config.js';

/**
 * Recovery curve that rises and levels off:
 *     range(t) = A - (A - B) * e^(-k t)
 * B = starting range, A = plateau, k = rate, t = days since the first session.
 */
export class RecoveryCurve {
  /** Holds the fitted values: plateau A, starting range B, rate k, and the fit error. */
  constructor({ A, B, k, sse }) {
    Object.assign(this, { A, B, k, sse });
  }

  /** Predicted active range (%) on day t. */
  valueAt(t) {
    return this.A - (this.A - this.B) * Math.exp(-this.k * t);
  }

  /** Day on which the curve reaches `goal`, or null if it never does. */
  dayReaching(goal) {
    if (this.A <= goal) return null;
    if (this.B >= goal) return 0;
    return -Math.log((this.A - goal) / (this.A - this.B)) / this.k;
  }

  /**
   * Least-squares fit to points [{t, y}]: tries each rate k on a log grid and keeps the best.
   */
  static fit(points, { kMin = 0.003, kMax = 0.5, steps = 240 } = {}) {
    if (points.length < 2) return null;
    let best = null;
    for (let j = 0; j <= steps; j++) {
      const candidate = fitForRate(points, logGridRate(j, steps, kMin, kMax));
      if (candidate && (!best || candidate.sse < best.sse)) best = candidate;
    }
    return best ? new RecoveryCurve(best) : null;
  }

}

/** The j-th of steps+1 rates spaced evenly on a log scale between kMin and kMax. */
export function logGridRate(j, steps, kMin, kMax) {
  return Math.exp(Math.log(kMin) + (Math.log(kMax) - Math.log(kMin)) * (j / steps));
}

/**
 * Best A and B for a fixed rate k. With k fixed the curve is linear in A and B,
 * so ordinary least squares solves them exactly. Returns null if unsolvable or A is outside 0-100.
 */
export function fitForRate(points, k) {
  let s11 = 0, s12 = 0, s22 = 0, b1 = 0, b2 = 0;
  for (const { t, y } of points) {
    const e = Math.exp(-k * t);
    const f = 1 - e;
    s11 += f * f; s12 += f * e; s22 += e * e;
    b1 += f * y; b2 += e * y;
  }
  const det = s11 * s22 - s12 * s12;
  if (Math.abs(det) < 1e-9) return null;
  const A = (b1 * s22 - b2 * s12) / det;
  const B = (s11 * b2 - s12 * b1) / det;
  if (A < 0 || A > 100) return null;
  return { A, B, k, sse: sumSquaredError(points, A, B, k) };
}

/** How far the curve A, B, k is from the points (smaller is better). */
export function sumSquaredError(points, A, B, k) {
  return points.reduce((sum, { t, y }) => sum + (A - (A - B) * Math.exp(-k * t) - y) ** 2, 0);
}

/**
 * Projection to a goal from points [{t, y}] sorted by t.
 * status:
 *   'few'      not enough sessions (needed = how many more)
 *   'reached'  fitted value today is already at the goal
 *   'plateau'  curve levels off at or below the goal
 *   'far'      goal is more than maxDaysAhead away
 *   'eta'      dayGoal and weeksLeft are set
 */
export function projectToGoal(points, goal, options = PROJECTION) {
  const { minSessionsForCurve, minSessionsForEstimate, maxDaysAhead } = { ...PROJECTION, ...options };
  const curve = points.length >= minSessionsForCurve ? RecoveryCurve.fit(points) : null;
  const lastDay = points.length ? points[points.length - 1].t : 0;
  const base = { goal, curve, lastDay, sessions: points.length };

  if (points.length < minSessionsForEstimate || !curve) {
    return { ...base, status: 'few', needed: Math.max(0, minSessionsForEstimate - points.length) };
  }
  if (curve.valueAt(lastDay) >= goal) return { ...base, status: 'reached' };
  if (curve.A <= goal + 0.5) return { ...base, status: 'plateau', plateau: curve.A };

  const dayGoal = curve.dayReaching(goal);
  if (dayGoal - lastDay > maxDaysAhead) return { ...base, status: 'far' };
  const weeksLeft = Math.max(1, Math.round((dayGoal - lastDay) / 7));
  return { ...base, status: 'eta', dayGoal, weeksLeft };
}
