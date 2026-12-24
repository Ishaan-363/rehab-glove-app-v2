import { protocol } from '../../core/index.js';
import { elements, escapeHtml, View } from './dom.js';

/**
 * Glove tab: source, connection, calibration, live sensor table, patient profile.
 * Events: 'sourceChange' ('demo'|'ble'), 'connect', 'resetFlags', 'calibrate' ('open'|'fist'), 'profileChange' (patch)
 */
export class GloveView extends View {
  /** Finds the Glove tab's elements, fills in the protocol text, and listens for taps. */
  constructor() {
    super();
    this.el = elements({
      connect: 'connectBtn', help: 'bleHelp', status: 'kvStatus', battery: 'kvBatt', estop: 'kvEstop', stall: 'kvStall', reset: 'resetBtn',
      calOpenRow: 'cal1', calFistRow: 'cal2', calOpen: 'calOpen', calFist: 'calFist', calNote: 'calNote',
      raw: 'rawTable', name: 'pName', protocol: 'protoPre',
    });
    this.el.protocol.textContent = protocol.describeProtocol();
    document.querySelectorAll('input[name="src"]').forEach((r) => r.addEventListener('change', (e) => this.emit('sourceChange', e.target.value)));
    document.querySelectorAll('input[name="hand"]').forEach((r) => r.addEventListener('change', (e) => this.emit('profileChange', { hand: e.target.value })));
    this.el.name.addEventListener('input', (e) => this.emit('profileChange', { name: e.target.value }));
    this.el.connect.addEventListener('click', () => this.emit('connect'));
    this.el.reset.addEventListener('click', () => this.emit('resetFlags'));
    this.el.calOpen.addEventListener('click', () => this.emit('calibrate', 'open'));
    this.el.calFist.addEventListener('click', () => this.emit('calibrate', 'fist'));
  }

  /** Shows the profile's name and hand. */
  setProfile({ name, hand }) {
    if (this.el.name.value !== name) this.el.name.value = name;   // don't move the caret while typing
    const radio = document.getElementById(`h-${hand}`);
    if (radio) radio.checked = true;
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

  /** @param vm calibrationViewModel() */
  renderCalibration(vm) {
    this.el.calOpenRow.classList.toggle('done', vm.open);
    this.el.calFistRow.classList.toggle('done', vm.fist);
    this.el.calNote.textContent = vm.note;
  }

  /** @param rows readingsViewModel(reading) */
  renderReadings(rows) {
    this.el.raw.innerHTML = '<tr><th>Finger</th><th class="n">Raw ADC</th><th class="n">Bend</th><th class="n">Own effort</th></tr>'
      + rows.map((r) => `<tr><td>${escapeHtml(r.finger)}</td><td class="n">${r.raw}</td><td class="n">${r.bend}</td><td class="n">${r.own}</td></tr>`).join('');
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
