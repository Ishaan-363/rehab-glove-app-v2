import { FINGERS, PROJECTION } from '../config.js';
import { exerciseName } from '../domain/exercises.js';
import { average } from '../util.js';
import { DASH, percentText, plural, shortDateText } from './format.js';

/** How the projection text names a finger: 'the thumb', 'the index finger' or 'the average finger'. */
export const fingerLabel = (finger) => {
  if (finger === 'avg') return 'the average finger';
  return finger === 0 ? 'the thumb' : `the ${FINGERS[finger].toLowerCase()} finger`;
};

/** Plain-language projection: { headline, detail }. */
export function projectionMessage(p, who) {
  switch (p.status) {
    case 'few':
      return { headline: `Need ${plural(p.needed, 'more open-hand check')} for an estimate.`,
        detail: `The estimate appears after ${PROJECTION.minSessionsForEstimate} open-hand checks so it rests on a real trend. Each finished exercise adds one.` };
    case 'reached':
      return { headline: `Goal reached for ${who}.`, detail: 'Consider setting a higher goal with the therapist.' };
    case 'plateau':
      return { headline: `The trend for ${who} is levelling off near ${Math.round(p.plateau)}%, below the ${p.goal}% goal.`,
        detail: 'A good time to review the exercise plan with the therapist. Plateaus are common and can shift with new exercises.' };
    case 'far':
      return { headline: `Progress for ${who} is slow at the current pace.`, detail: 'The trend is too flat to give a useful date.' };
    default:
      return { headline: `At the current pace, ${who} opens to ${p.goal}% in about ${plural(p.weeksLeft, 'week')}.`,
        detail: `Line of best fit through ${p.sessions} open-hand checks, using a curve that levels off over time. It gets more accurate with every check. This is a trend estimate, not a medical prediction.` };
  }
}

/** Last day shown on the chart: room for the projection, or six weeks past the data when levelling off. */
export function chartEndDay(p) {
  const base = Math.max(14, p.lastDay + 14);
  if (p.status === 'eta') return Math.max(base, Math.min(p.dayGoal + 7, p.lastDay + 120));
  if (p.status === 'plateau' || p.status === 'far') return p.lastDay + 42;
  return base;
}

/** Week labels along the x axis, thinned out on long charts. */
export function weekTicks(endDay) {
  const step = endDay > 84 ? 4 : endDay > 42 ? 2 : 1;
  const ticks = [];
  for (let w = 0; w * 7 <= endDay; w += step) ticks.push({ t: w * 7, label: `wk ${w}` });
  return ticks;
}

/** Evenly spaced points along the recovery curve between two days. */
export function sampleCurve(curve, fromDay, toDay, samples = 60) {
  return Array.from({ length: samples + 1 }, (_, i) => {
    const t = fromDay + ((toDay - fromDay) * i) / samples;
    return { t, y: curve.valueAt(t) };
  });
}

/**
 * Chart data in real units (days, percent). Each platform maps it to its own drawing:
 * SVG on the web, Swift Charts on iOS.
 */
export function rangeChartModel(p) {
  const tMax = chartEndDay(p);
  const showProjection = p.curve && p.status !== 'few';
  return {
    tMax,
    yTicks: [0, 20, 40, 60, 80, 100],
    weekTicks: weekTicks(tMax),
    goal: p.goal,
    points: p.points.map((pt) => ({ t: pt.t, y: pt.y, saved: pt.saved, label: percentText(pt.y) })),
    fit: p.curve ? sampleCurve(p.curve, 0, p.lastDay) : [],
    projection: showProjection ? sampleCurve(p.curve, p.lastDay, tMax) : [],
    goalMarker: p.status === 'eta' ? { t: p.dayGoal, y: p.goal } : null,
    emptyText: p.points.length ? null : 'No open-hand checks yet. Finish an exercise to add the first point.',
  };
}

/** Bars of glove help per session, for the help chart. */
export function assistChartModel(series) {
  return {
    bars: series.map((s) => ({ value: s.value, saved: s.saved, label: percentText(s.value) })),
    yTicks: [0, 25, 50, 75, 100],
    emptyText: series.length ? null : 'No assisted sessions yet',
  };
}

/** The three summary tiles, from ProgressService.overview(). */
export function tilesViewModel(o) {
  return {
    latest: o.latestRange == null ? { value: DASH, unit: '' } : { value: String(Math.round(o.latestRange)), unit: '%' },
    change: o.change == null ? { value: DASH, unit: '' } : { value: `${o.change >= 0 ? '+' : ''}${Math.round(o.change)}`, unit: ' pts' },
    count: String(o.count),
    span: o.count ? `${shortDateText(o.firstDate)} to ${shortDateText(o.lastDate)}` : 'Save a session to begin',
  };
}

/** "All fingers" plus one chip per finger, with the chosen one marked. */
export function fingerChipsViewModel(finger) {
  const chips = [{ value: 'avg', label: 'All fingers' }, ...FINGERS.map((name, i) => ({ value: i, label: name }))];
  return chips.map((c) => ({ ...c, selected: c.value === finger }));
}

/** One row of the recent-sessions table. */
export function historyRowViewModel(s) {
  return {
    date: shortDateText(s.date),
    exercise: exerciseName(s.exercise),
    range: s.handOpening ? percentText(average(s.handOpening)) : DASH,
    help: s.mode === 'active' ? DASH : percentText(average(s.assistPct)),
    tag: s.example ? 'Example' : 'Saved',
  };
}

/**
 * Everything on the Progress screen.
 * @param service  ProgressService
 * @param finger   'avg' or 0..4
 * @param goal     target hand opening %
 */
export function progressViewModel(service, { finger = 'avg', goal }) {
  const projection = service.projection(finger, goal);
  return {
    tiles: tilesViewModel(service.overview()),
    fingerChips: fingerChipsViewModel(finger),
    goal,
    rangeChart: rangeChartModel(projection),
    projection: projectionMessage(projection, fingerLabel(finger)),
    assistChart: assistChartModel(service.assistanceSeries()),
    history: service.recent(8).map(historyRowViewModel),
    historyEmptyText: 'Finish an exercise and press Save to see it here.',
  };
}
