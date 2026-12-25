import { average, DAY_MS } from '../util.js';
import { projectToGoal } from './RecoveryModel.js';

/**
 * The recovery measurement of a session for one finger (0-4) or 'avg': its open-hand check result.
 * Null when the session has no check (older sessions, or stopped before the check).
 */
export function recoveryValue(session, finger = 'avg') {
  const opening = session.handOpening;
  if (!opening) return null;
  return finger === 'avg' ? average(opening) : opening[finger];
}

/**
 * Read model for the Progress tab. Combines saved sessions with the optional
 * example history and derives every number the tab shows. Recovery (chart, line of best
 * fit, estimate, tiles) uses only the open-hand check: the same unassisted test every time.
 */
export class ProgressService {
  #sessions;
  #examples;
  #settings;

  /** Needs the saved sessions, the example history, and the settings (to show or hide examples). */
  constructor({ sessionRepository, exampleSessions, settings }) {
    this.#sessions = sessionRepository;
    this.#examples = exampleSessions;
    this.#settings = settings;
  }

  /** All sessions in date order, oldest first. */
  sessions() {
    const examples = this.#settings.showExamples ? this.#examples : [];
    return [...examples, ...this.#sessions.list()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  /** Sessions that have an open-hand check result, oldest first. */
  measuredSessions() {
    return this.sessions().filter((s) => recoveryValue(s) != null);
  }

  /** Hand-opening points for one finger index or 'avg'. t = days since the first measurement. */
  rangePoints(finger = 'avg') {
    const sessions = this.measuredSessions();
    if (!sessions.length) return [];
    const t0 = new Date(sessions[0].date).getTime();
    return sessions
      .map((s) => ({ t: (new Date(s.date).getTime() - t0) / DAY_MS, y: recoveryValue(s, finger), saved: !s.example }))
      .filter((p) => p.y != null);
  }

  /** Opening points for one finger (or 'avg') plus the line of best fit and the projection to the goal. */
  projection(finger, goal) {
    const points = this.rangePoints(finger);
    return { points, ...projectToGoal(points, goal) };
  }

  /** Average glove help per assisted session (range tests excluded: the glove never helps there). */
  assistanceSeries() {
    return this.sessions()
      .filter((s) => s.exercise !== 'range' && s.mode !== 'active')
      .map((s) => ({ value: average(s.assistPct), saved: !s.example, date: s.date }))
      .filter((s) => s.value != null);
  }

  /** Headline numbers for the tiles: latest hand opening and its change since the first check. */
  overview() {
    const sessions = this.sessions();
    const measured = this.measuredSessions();
    const first = measured[0];
    const last = measured[measured.length - 1];
    return {
      count: sessions.length,
      firstDate: sessions[0]?.date ?? null,
      lastDate: sessions[sessions.length - 1]?.date ?? null,
      latestRange: last ? recoveryValue(last) : null,
      change: first && last && first !== last ? recoveryValue(last) - recoveryValue(first) : null,
    };
  }

  /** The newest sessions first, up to `limit`. */
  recent(limit = 8) {
    return this.sessions().slice(-limit).reverse();
  }
}
