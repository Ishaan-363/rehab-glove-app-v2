import { HAND_QUESTIONS, protocol } from '../../core/index.js';
import { elements, escapeHtml, View } from './dom.js';

/**
 * Glove tab: source, connection, calibration, live sensor table, patient profile, hand questions.
 * Events: 'sourceChange' ('demo'|'ble'), 'connect', 'resetFlags', 'calibrate' ('open'|'fist'), 'profileChange' (patch)
 */
export class GloveView extends View {
  /** Finds the Glove tab's elements, fills in the protocol text, and listens for taps. */
  constructor() {
    super();
    this.el = elements({
      connect: 'connectBtn', help: 'bleHelp', status: 'kvStatus', battery: 'kvBatt', estop: 'kvEstop', stall: 'kvStall', reset: 'resetBtn',
      calOpenRow: 'cal1', calFistRow: 'cal2', calOpen: 'calOpen', calFist: 'calFist', calNote: 'calNote',
      raw: 'rawTable', name: 'pName', protocol: 'protoPre', questions: 'hqFields', plan: 'hqResult', calPanel: 'calPanel', hqPanel: 'hqPanel',
    });
    this.#buildQuestions();
    this.el.protocol.textContent = protocol.describeProtocol();
    document.querySelectorAll('input[name="src"]').forEach((r) => r.addEventListener('change', (e) => this.emit('sourceChange', e.target.value)));
    document.querySelectorAll('input[name="hand"]').forEach((r) => r.addEventListener('change', (e) => this.emit('profileChange', { hand: e.target.value })));
    this.el.name.addEventListener('input', (e) => this.emit('profileChange', { name: e.target.value }));
    this.el.connect.addEventListener('click', () => this.emit('connect'));
    this.el.reset.addEventListener('click', () => this.emit('resetFlags'));
    this.el.calOpen.addEventListener('click', () => this.emit('calibrate', 'open'));
    this.el.calFist.addEventListener('click', () => this.emit('calibrate', 'fist'));
  }

  /** Draws one drop-down per hand question; any change sends all the answers as a profile change. */
  #buildQuestions() {
    this.el.questions.innerHTML = HAND_QUESTIONS.map((q) => `<div class="field"><label for="hq-${q.id}">${escapeHtml(q.text)}</label>`
      + `<select id="hq-${q.id}" data-question="${q.id}"><option value="">Choose an answer</option>`
      + q.options.map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('')
      + '</select></div>').join('');
    this.el.questions.addEventListener('change', () => this.emit('profileChange', { answers: this.#answers() }));
  }

  /** The answers picked in the drop-downs, e.g. { since: 'over12', pain: 'no' } (unanswered ones left out). */
  #answers() {
    const picked = [...this.el.questions.querySelectorAll('select')].filter((s) => s.value);
    return Object.fromEntries(picked.map((s) => [s.dataset.question, s.value]));
  }

  /** Shows the profile's name, hand and hand-question answers. */
  setProfile({ name, hand, answers }) {
    if (this.el.name.value !== name) this.el.name.value = name;   // don't move the caret while typing
    const radio = document.getElementById(`h-${hand}`);
    if (radio) radio.checked = true;
    for (const select of this.el.questions.querySelectorAll('select')) select.value = answers?.[select.dataset.question] ?? '';
  }

  /** @param vm openingPlanViewModel(plan): the starting level, any warning, and each finger's limit. */
  renderOpeningPlan(vm) {
    this.el.plan.className = `plan plan-${vm.tone}`;
    this.el.plan.innerHTML = `<b>${escapeHtml(vm.levelText)}</b>`
      + (vm.warning ? `<p>${escapeHtml(vm.warning)}</p>` : '')
      + `<p>${escapeHtml(vm.limitsText)}</p>`;
  }

  /** @param vm gloveStatusViewModel(glove) */
  renderStatus(vm) {
    const radio = document.getElementById(vm.source === 'ble' ? 's-ble' : 's-demo');
    if (radio) radio.checked = true;
    this.el.connect.hidden = !vm.showConnectButton;
    this.el.status.textContent = vm.statusText;
    this.el.battery.textContent = vm.batteryText;
    this.el.estop.textContent = vm.estopText;
    this.el.stall.textContent = vm.stalledText;
    if (vm.source === 'demo') this.hideHelp();
  }

  /** Scrolls to the calibration panel or the hand questions and briefly highlights it. */
  focusSection(id) {
    const panel = id === 'calibrate' ? this.el.calPanel : this.el.hqPanel;
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    panel.classList.remove('flash');
    void panel.offsetWidth;                      // restart the highlight if it's tapped twice
    panel.classList.add('flash');
  }

  /** @param vm calibrationViewModel() */
  renderCalibration(vm) {
    this.el.calPanel.classList.toggle('needed', vm.needed);
    this.el.calOpenRow.classList.toggle('done', vm.open);
    this.el.calFistRow.classList.toggle('done', vm.fist);
    this.el.calNote.textContent = vm.note;
  }

  /** @param rows readingsViewModel(reading) */
  renderReadings(rows) {
    this.el.raw.innerHTML = '<tr><th>Finger</th><th class="n">Raw ADC</th><th class="n">Bend</th></tr>'
      + rows.map((r) => `<tr><td>${escapeHtml(r.finger)}</td><td class="n">${r.raw}</td><td class="n">${r.bend}</td></tr>`).join('');
  }

  /** Explains where Web Bluetooth works. */
  showBluetoothHelp() {
    this.el.help.hidden = false;
    this.el.help.innerHTML = '<b>Bluetooth can\u2019t run here.</b> Web Bluetooth works in Chrome or Edge on a computer or Android phone, '
      + 'when this app is opened from <span class="mono">https://</span> or <span class="mono">localhost</span>. '
      + 'iPhone browsers don\u2019t support it (the Bluefy browser app does, and the planned iOS app will). '
      + 'Serve the app folder locally, for example with <span class="mono">python3 -m http.server</span>, '
      + 'then open <span class="mono">localhost:8000</span> in Chrome.';
  }

  /** Hides the Bluetooth help. */
  hideHelp() { this.el.help.hidden = true; }
}
