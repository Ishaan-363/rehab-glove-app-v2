import { View } from './dom.js';

/**
 * Tabs in the sidebar (Training, Learn, Account) and on the Training page (Exercise, Progress, Glove).
 * Emits 'change' (tabName). Supports arrow keys and #tab deep links.
 */
export class TabsView extends View {
  /** Finds the tab buttons and listens for clicks and arrow keys. */
  constructor(names = ['live', 'progress', 'glove', 'learn', 'account']) {
    super();
    this.names = names;
    this.buttons = [...document.querySelectorAll('.tab[data-tab]')];
    this.current = names[0];

    this.buttons.forEach((btn) => {
      btn.addEventListener('click', () => this.select(btn.dataset.tab));
      btn.addEventListener('keydown', (e) => this.#onKey(e));
    });
  }

  /** Open the tab named in the URL hash, if any. */
  restoreFromHash() {
    const name = (location.hash || '').slice(1);
    if (this.names.includes(name)) this.select(name);
  }

  /** Shows one tab, updates the URL hash, and tells listeners. */
  select(name, { focus = false } = {}) {
    if (!this.names.includes(name)) return;
    this.current = name;
    for (const btn of this.buttons) {
      const active = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
      if (active && focus) btn.focus();
    }
    for (const n of this.names) document.getElementById(`tab-${n}`).hidden = n !== name;
    document.body.dataset.tab = name;                 // lets the CSS highlight Training and show its tab bar
    try { history.replaceState(null, '', `#${name}`); } catch { /* not allowed in some frames */ }
    this.emit('change', name);
  }

  /** Left and right arrow keys move between tabs. */
  #onKey(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = this.names.indexOf(this.current);
    this.select(this.names[(i + step + this.names.length) % this.names.length], { focus: true });
  }
}
