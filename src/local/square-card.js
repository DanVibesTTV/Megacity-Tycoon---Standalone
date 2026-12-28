// Mobile version: tapping any square opens its stat card over the board, with an ✕ to close it.
// Properties show the game's own card (games/megacity/card.js); corners show what they do. When the
// player can do something with the square right now (buy it, build, sell …) the card has a button for it.
//
//   const card = createSquareCard({ stageEl, html, actions, onAction, corner });
//   card.open(sq), card.refresh() (after a move or a new decision), card.close(), card.sq
//
// html(sq) → the property card's HTML. corner(sq) → { title, subtitle, text: [] } (rulebook).
// actions(sq) → [{ index, label }]; onAction(index).

import { SQUARES } from '../../games/megacity/logic.js';
import { DISTRICT_COLORS, drawCornerIcon } from '../../games/megacity/board.js';

const CORNER_COLOR = '#22d3ee';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// The rulebook marks key words with **stars**.
export const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function icon(id) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 96;
  const g = cv.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  drawCornerIcon(g, id, 48, 48, 72, CORNER_COLOR);
  return cv.toDataURL();
}

function cornerHtml(sq, info) {
  return `<header><div class="num">${sq}</div><div><div class="name">${esc(info.title)}</div><div class="sub">Corner square</div></div><img src="${icon(SQUARES[sq].id)}" alt=""></header>
    <div class="effect">${info.text.map((t) => `<p>${rich(t)}</p>`).join('')}</div>`;
}

export function createSquareCard({ stageEl, html, corner, actions, onAction }) {
  const el = document.createElement('div');
  el.id = 'square-card';
  el.className = 'mc-card';
  el.setAttribute('role', 'dialog');
  el.hidden = true;
  document.body.append(el);
  let sq = -1;
  let drawn = '';

  function render() {
    const q = SQUARES[sq];
    const acts = actions(sq);
    const next = `<div class="box"><button class="x" aria-label="Close">✕</button>
      <div class="scroll">${q.kind === 'property' ? html(sq) : cornerHtml(sq, corner(sq))}</div>
      ${acts.length ? `<div class="acts">${acts.map((a) => `<button data-i="${a.index}">${esc(a.label)}</button>`).join('')}</div>` : ''}</div>`;
    if (next === drawn) return; // unchanged: keep the scroll position and a press in progress
    drawn = next;
    el.innerHTML = next;
    el.setAttribute('aria-label', q.name);
    el.style.setProperty('--d', q.kind === 'property' ? DISTRICT_COLORS[q.district] : CORNER_COLOR);
  }

  // Over the middle of the board, whatever side the panel is on.
  function place() {
    const r = stageEl.getBoundingClientRect();
    el.style.left = `${r.left + r.width / 2}px`;
    el.style.top = `${r.top + r.height / 2}px`;
    el.style.setProperty('--max-h', `${Math.max(220, r.height - 16)}px`);
  }

  function close() {
    sq = -1;
    drawn = '';
    el.hidden = true;
    el.classList.remove('show');
    document.body.classList.remove('square-open');
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.i != null) onAction(Number(b.dataset.i));
    close();
  });
  window.addEventListener('resize', place);

  return {
    get sq() { return sq; },
    open(i) {
      sq = i;
      place();
      render();
      el.hidden = false;
      el.classList.add('show');
      document.body.classList.add('square-open'); // the game's own card steps aside meanwhile
    },
    refresh() { if (sq !== -1) render(); },
    close,
    dispose() { close(); window.removeEventListener('resize', place); el.remove(); },
  };
}
