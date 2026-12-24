import { elements } from './dom.js';

/** Header: patient line, connection pill, battery, sync pill, and the demo banner. */
export class HeaderView {
  /** Finds the header's elements. */
  constructor() {
    this.el = elements({
      who: 'whoLine', pill: 'connPill', text: 'connText', batteryPill: 'battPill', battery: 'battText',
      demoNote: 'demoNote', syncPill: 'syncPill', syncText: 'syncText',
    });
  }

  /** @param vm headerViewModel(glove, profile) */
  render(vm) {
    this.el.who.textContent = vm.patientLine;
    this.el.pill.className = `pill ${vm.connection.tone}`;
    this.el.text.textContent = vm.connection.text;
    this.el.battery.textContent = vm.battery.text;
    this.el.batteryPill.hidden = !vm.battery.visible;
    this.el.demoNote.hidden = !vm.showDemoBanner;
  }

  /** @param pill accountViewModel().pill */
  renderSync(pill) {
    this.el.syncPill.className = `pill ${pill.tone}`.trim();
    this.el.syncText.textContent = pill.text;
  }
}
