import { average, DAY_MS } from '../util.js';
import { projectToGoal } from './RecoveryModel.js';

/**
 * Read model for the Progress tab. Combines saved sessions with the optional
 * example history and derives every number the tab shows.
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

  /** Active range points for one finger index or 'avg'. t = days since the first session. */
  rangePoints(finger = 'avg') {
    const sessions = this.sessions();
    if (!sessions.length) return [];
    const t0 = new Date(sessions[0].date).getTime();
    const points = [];
    for (const s of sessions) {
      const y = finger === 'avg' ? average(s.activeRange) : s.activeRange[finger];
      if (y != null) points.push({ t: (new Date(s.date).getTime() - t0) / DAY_MS, y, saved: !s.example });
    }
    return points;
  }

  /** Range points for one finger (or 'avg') plus the projection to the goal. */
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

  /** Headline numbers for the tiles. */
  overview() {
    const sessions = this.sessions();
    const withRange = sessions.filter((s) => s.exercise !== 'pinch');
    const first = withRange[0];
    const last = withRange[withRange.length - 1];
    return {
      count: sessions.length,
      firstDate: sessions[0]?.date ?? null,
      lastDate: sessions[sessions.length - 1]?.date ?? null,
      latestRange: sessions.length ? average(sessions[sessions.length - 1].activeRange) : null,
      change: first && last && first !== last ? average(last.activeRange) - average(first.activeRange) : null,
    };
  }

  /** The newest sessions first, up to `limit`. */
  recent(limit = 8) {
    return this.sessions().slice(-limit).reverse();
  }
}
