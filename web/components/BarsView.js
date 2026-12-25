import { FINGERS } from '../../core/index.js';
import { byId } from './dom.js';

/** Five live bars of opening %. Draws liveFingersViewModel(): teal = own opening, amber = extra opening from the glove, dashed = target. */
export class BarsView {
  #rows = [];

  /** Builds the five bars inside the container. */
  constructor(containerId = 'bars') {
    byId(containerId).innerHTML = FINGERS.map((name, i) => `<div class="bar" id="bar${i}">
      <div class="val" id="bv${i}">0</div>
      <div class="track"><div class="fill-p" id="bp${i}"></div><div class="fill-a" id="ba${i}"></div><div class="tgt" id="bt${i}" hidden></div></div>
      <div class="nm">${name}</div></div>`).join('');
    this.#rows = FINGERS.map((_, i) => ({ bar: byId(`bar${i}`), value: byId(`bv${i}`), own: byId(`bp${i}`), help: byId(`ba${i}`), target: byId(`bt${i}`) }));
  }

  /** Draws each finger's own opening, glove help, target line and focus. */
  render(fingers) {
    fingers.forEach((f, i) => {
      const row = this.#rows[i];
      row.value.textContent = f.valueText;
      row.own.style.height = `${f.own}%`;
      row.help.style.bottom = `${f.own}%`;
      row.help.style.height = `${f.help}%`;
      row.target.hidden = f.target == null;
      if (f.target != null) row.target.style.bottom = `${f.target}%`;
      row.bar.classList.toggle('focus', f.focused);
    });
  }
}
