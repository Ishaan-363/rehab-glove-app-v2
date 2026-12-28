import { FINGERS } from '../../core/index.js';
import { byId } from './dom.js';

/** Five live bars of opening %. Draws liveFingersViewModel(): filled = how open the finger is, dashed = target. */
export class BarsView {
  #rows = [];

  /** Builds the five bars inside the container. */
  constructor(containerId = 'bars') {
    byId(containerId).innerHTML = FINGERS.map((name, i) => `<div class="bar" id="bar${i}">
      <div class="val" id="bv${i}">0</div>
      <div class="track"><div class="fill" id="bf${i}"></div><div class="tgt" id="bt${i}" hidden></div></div>
      <div class="nm">${name}</div></div>`).join('');
    this.#rows = FINGERS.map((_, i) => ({ bar: byId(`bar${i}`), value: byId(`bv${i}`), fill: byId(`bf${i}`), target: byId(`bt${i}`) }));
  }

  /** Draws each finger's opening, target line and focus. */
  render(fingers) {
    fingers.forEach((f, i) => {
      const row = this.#rows[i];
      row.value.textContent = f.valueText;
      row.fill.style.height = `${f.total}%`;
      row.target.hidden = f.target == null;
      if (f.target != null) row.target.style.bottom = `${f.target}%`;
      row.bar.classList.toggle('focus', f.focused);
    });
  }
}
