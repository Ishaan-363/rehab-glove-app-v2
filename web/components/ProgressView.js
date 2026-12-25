import { PROJECTION } from '../../core/index.js';
import { assistChartSvg, rangeChartSvg } from './charts.js';
import { elements, escapeHtml, View } from './dom.js';

/**
 * Progress tab. Draws progressViewModel().
 * Events: 'fingerChange' ('avg' | 0..4), 'goalChange' (number), 'toggleExamples' (boolean)
 */
export class ProgressView extends View {
  /** Finds the Progress tab's elements and listens for chip, goal and example changes. */
  constructor() {
    super();
    this.el = elements({
      showExamples: 'showEx', latest: 'tLatest', change: 'tChange', count: 'tCount', span: 'tSpan',
      chips: 'fChips', goal: 'goalIn', rangeChart: 'romChart', projection: 'projBox', assistChart: 'asChart', history: 'histTable',
    });
    this.el.goal.min = PROJECTION.minGoal;
    this.el.goal.max = PROJECTION.maxGoal;
    this.el.showExamples.addEventListener('change', (e) => this.emit('toggleExamples', e.target.checked));
    this.el.goal.addEventListener('change', (e) => this.emit('goalChange', Number(e.target.value)));
    this.el.chips.addEventListener('click', (e) => {
      const chip = e.target.closest('.fchip');
      if (chip) this.emit('fingerChange', chip.dataset.finger === 'avg' ? 'avg' : Number(chip.dataset.finger));
    });
  }

  /** Draws the tiles, chips, both charts, the projection text and the history table. */
  render(vm, { showExamples }) {
    const { el } = this;
    el.showExamples.checked = showExamples;
    el.goal.value = vm.goal;
    el.latest.innerHTML = `${vm.tiles.latest.value}${vm.tiles.latest.unit ? `<small>${vm.tiles.latest.unit}</small>` : ''}`;
    el.change.innerHTML = `${vm.tiles.change.value}${vm.tiles.change.unit ? `<small>${vm.tiles.change.unit}</small>` : ''}`;
    el.count.textContent = vm.tiles.count;
    el.span.textContent = vm.tiles.span;
    el.chips.innerHTML = vm.fingerChips
      .map((c) => `<button class="fchip" data-finger="${c.value}" aria-pressed="${c.selected}">${escapeHtml(c.label)}</button>`).join('');
    el.rangeChart.innerHTML = rangeChartSvg(vm.rangeChart);
    el.projection.innerHTML = `<b>${escapeHtml(vm.projection.headline)}</b><p class="hint">${escapeHtml(vm.projection.detail)}</p>`;
    el.assistChart.innerHTML = assistChartSvg(vm.assistChart);
    el.history.innerHTML = '<tr><th>Date</th><th>Exercise</th><th class="n">Opening</th><th class="n">Help</th><th></th></tr>'
      + (vm.history.length
        ? vm.history.map((r) => `<tr><td>${r.date}</td><td>${escapeHtml(r.exercise)}</td><td class="n">${r.range}</td><td class="n">${r.help}</td>`
          + `<td><span class="chip ${r.tag === 'Saved' ? 'saved' : ''}">${r.tag}</span></td></tr>`).join('')
        : `<tr><td colspan="5" class="muted">${vm.historyEmptyText}</td></tr>`);
  }
}
