// SVG drawing of the chart models from core/viewmodels/progressViewModel.js.
// The models are in real units (days, percent); only this file knows about pixels.

/** One decimal place, to keep the SVG small. */
const f1 = (n) => n.toFixed(1);

/** Draws the active-range chart (points, fitted curve, projection, goal) as SVG markup. */
export function rangeChartSvg(m, { width = 680, height = 280 } = {}) {
  const box = { L: 44, R: 14, T: 14, B: 34, width, height };
  const X = (t) => box.L + (t / m.tMax) * (width - box.L - box.R);
  const Y = (v) => box.T + (1 - v / 100) * (height - box.T - box.B);
  return [
    ...rangeAxes(m, box, X, Y),
    ...curveLines(m, X, Y),
    ...pointMarks(m, X, Y),
    m.emptyText ? `<text class="c-axis" x="${width / 2}" y="${height / 2}" text-anchor="middle">${m.emptyText}</text>` : '',
  ].join('');
}

/** Grid lines, % labels, week labels and the dashed goal line. */
function rangeAxes(m, box, X, Y) {
  const parts = [];
  for (const v of m.yTicks) {
    parts.push(`<line class="c-grid" x1="${box.L}" x2="${box.width - box.R}" y1="${Y(v)}" y2="${Y(v)}"/>`,
      `<text class="c-axis" x="${box.L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}%</text>`);
  }
  for (const tick of m.weekTicks) parts.push(`<text class="c-axis" x="${X(tick.t)}" y="${box.height - 12}" text-anchor="middle">${tick.label}</text>`);
  parts.push(`<line class="c-goal" x1="${box.L}" x2="${box.width - box.R}" y1="${Y(m.goal)}" y2="${Y(m.goal)}"/>`,
    `<text class="c-goal-t" x="${box.L + 6}" y="${Y(m.goal) - 6}">goal ${m.goal}%</text>`);
  return parts;
}

/** The fitted curve through the data and the dashed projection beyond it. */
function curveLines(m, X, Y) {
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${f1(X(p.t))} ${f1(Y(p.y))}`).join('');
  const parts = [];
  if (m.fit.length) parts.push(`<path class="c-fit" d="${path(m.fit)}"/>`);
  if (m.projection.length) parts.push(`<path class="c-proj" d="${path(m.projection)}"/>`);
  return parts;
}

/** One dot per session, plus the marker where the projection reaches the goal. */
function pointMarks(m, X, Y) {
  const parts = m.points.map((p) =>
    `<circle class="c-pt${p.saved ? ' saved' : ''}" cx="${f1(X(p.t))}" cy="${f1(Y(p.y))}" r="${p.saved ? 5 : 4.5}"><title>${p.label}</title></circle>`);
  if (m.goalMarker) parts.push(`<circle class="c-goal-dot" cx="${f1(X(m.goalMarker.t))}" cy="${f1(Y(m.goalMarker.y))}" r="6"/>`);
  return parts;
}

/** Draws the glove-help bar chart as SVG markup. */
export function assistChartSvg(m, { width = 420, height = 200 } = {}) {
  const L = 36, R = 8, T = 10, B = 24;
  const w = width - L - R, h = height - T - B;
  const parts = [];
  for (const v of m.yTicks) {
    const y = T + (1 - v / 100) * h;
    parts.push(`<line class="c-grid" x1="${L}" x2="${width - R}" y1="${y}" y2="${y}"/>`,
      `<text class="c-axis" x="${L - 6}" y="${y + 4}" text-anchor="end">${v}</text>`);
  }
  const bw = m.bars.length ? w / m.bars.length : 0;
  m.bars.forEach((b, i) => {
    const bh = (b.value / 100) * h;
    parts.push(`<rect class="c-bar${b.saved ? ' saved' : ''}" x="${f1(L + i * bw + bw * 0.18)}" y="${f1(T + h - bh)}" width="${f1(bw * 0.64)}" height="${f1(bh)}" rx="2"><title>${b.label}</title></rect>`);
  });
  parts.push(`<text class="c-axis" x="${L}" y="${height - 6}">oldest</text>`,
    `<text class="c-axis" x="${width - R}" y="${height - 6}" text-anchor="end">newest</text>`);
  if (m.emptyText) parts.push(`<text class="c-axis" x="${width / 2}" y="${height / 2}" text-anchor="middle">${m.emptyText}</text>`);
  return parts.join('');
}
