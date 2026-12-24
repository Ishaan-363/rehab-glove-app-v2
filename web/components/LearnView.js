import { byId, escapeHtml } from './dom.js';

/** Learn tab: renders education cards from data. */
export class LearnView {
  /** Draws the education cards. */
  constructor(cards, containerId = 'cards') {
    byId(containerId).innerHTML = cards.map((c) => `<article class="card${c.warning ? ' warn' : ''}">
      <span class="tag">${escapeHtml(c.tag)}</span><h3>${escapeHtml(c.title)}</h3><p>${escapeHtml(c.body)}</p></article>`).join('');
  }
}
