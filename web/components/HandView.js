import { FINGER_COUNT } from '../../core/index.js';
import { byId } from './dom.js';

/** Finger geometry in the glove drawing: base position, angle, length, width. */
const FINGER_SHAPES = [
  { x: 80, y: 228, r: -50, L: 92, w: 30 },
  { x: 104, y: 142, r: -9, L: 116, w: 27 },
  { x: 140, y: 134, r: -2, L: 132, w: 28 },
  { x: 176, y: 138, r: 5, L: 120, w: 27 },
  { x: 208, y: 152, r: 13, L: 94, w: 24 },
];

/** SVG drawing of the glove that curls each finger by its bend %. */
export class HandView {
  #svg;
  #flip;
  #fingers = [];
  #sensors = [];

  /** Draws the glove picture and keeps a reference to each finger. */
  constructor(svgId = 'handSvg') {
    this.#svg = byId(svgId);
    this.#svg.innerHTML = HandView.markup();
    this.#flip = this.#svg.querySelector('#handFlip');
    for (let i = 0; i < FINGER_COUNT; i++) {
      this.#fingers.push(this.#svg.querySelector(`#hf${i}`));
      this.#sensors.push(this.#svg.querySelector(`#hs${i}`));
    }
  }

  /** SVG markup for the glove: brace, servos, palm and five fingers. */
  static markup() {
    let s = '<g id="handFlip">';
    s += '<rect class="g-brace" x="88" y="300" width="146" height="38" rx="10"/>';
    for (let i = 0; i < FINGER_COUNT; i++) s += `<circle class="g-servo" cx="${106 + i * 27.5}" cy="319" r="8"/>`;
    s += '<path class="g-palm" d="M96 132 Q160 116 226 146 L222 252 Q218 304 160 306 Q102 306 96 262 Z"/>';
    FINGER_SHAPES.forEach((f, i) => {
      s += `<g transform="translate(${f.x} ${f.y}) rotate(${f.r})"><g id="hf${i}">
        <rect class="g-fing" x="${-f.w / 2}" y="${-f.L}" width="${f.w}" height="${f.L + 8}" rx="${f.w / 2}"/>
        <rect class="g-sensor" id="hs${i}" x="-3" y="${-f.L + 30}" width="6" height="${f.L - 40}" rx="3" opacity=".25"/>
        <rect class="g-tip" x="${-f.w / 2}" y="${-f.L}" width="${f.w}" height="24" rx="${f.w / 2}"/></g></g>`;
    });
    s += '</g><text class="g-label" x="150" y="296" text-anchor="middle">back of hand</text>';
    return s;
  }

  /** Mirrors the drawing for a left hand. */
  setHand(hand) {
    this.#flip.setAttribute('transform', hand === 'left' ? 'translate(300 0) scale(-1 1)' : '');
  }

  /** Curls each finger and brightens its sensor according to its bend %. */
  render(bend) {
    for (let i = 0; i < FINGER_COUNT; i++) {
      this.#fingers[i].setAttribute('transform', `scale(1 ${(1 - 0.58 * bend[i] / 100).toFixed(3)})`);
      this.#sensors[i].setAttribute('opacity', (0.25 + 0.75 * bend[i] / 100).toFixed(2));
    }
  }
}
