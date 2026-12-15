// Debug mode: the bots' decision log, a panel on the left of the game screen. Shows what each bot
// is building toward (its plan) and, newest first, every decision it made: what it picked, what
// it tried to achieve, and the numbers behind it. Only on the PC that runs the bots (hot-seat,
// or the host of an online game): joined players never see it. Toggle: Settings → Game, or F9.

import { personaById, levelById } from './personas.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHOWN = 80;

export function createBotLog(parent = document.body) {
  const el = document.createElement('section');
  el.id = 'bot-log';
  el.className = 'ui-scaled';
  el.hidden = true;
  el.setAttribute('aria-label', 'Bot decision log (debug mode)');
  parent.append(el);
  let match = null;
  let off = null;
  let visible = false;
  let filter = null; // seat shown, or null = all bots
  let queued = false;

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-g]');
    if (!b) return;
    const g = b.dataset.g === '' ? null : Number(b.dataset.g);
    filter = filter === g ? null : g;
    render();
  });

  function render() {
    queued = false;
    el.hidden = !visible || !match;
    if (el.hidden) return;
    const bots = match.players.map((p, g) => ({ ...p, g })).filter((p) => p.bot);
    const latest = new Map();
    for (const t of match.thoughts) latest.set(t.g, t);
    const list = match.thoughts.filter((t) => filter == null || t.g === filter).slice(-SHOWN).reverse();
    const colour = (g) => match.players[g]?.color ?? '#fff';
    el.innerHTML = `
      <header><b>Bot brain</b><span>debug mode · F9 hides</span></header>
      <div class="bl-bots">${bots.length ? bots.map((p) => {
        const pz = personaById(p.persona);
        const out = match.state.players[p.g]?.out;
        return `<button class="bl-bot${filter === p.g ? ' on' : ''}" data-g="${p.g}" title="Show only ${esc(p.name)}'s decisions" style="--c:${esc(colour(p.g))}">
          <i></i><b>${esc(p.name)}</b><small>${pz ? `${esc(pz.focus === 'balanced' ? 'Balanced' : pz.focus === 'district' ? 'District' : 'Type')} · ${esc(pz.style.charAt(0).toUpperCase() + pz.style.slice(1))} · ${esc(levelById(p.level).name)}` : 'classic bot'}${out ? ' · bankrupt' : ''}</small>
          <span>${esc(out ? '' : latest.get(p.g)?.plan ?? 'No decisions yet')}</span></button>`;
      }).join('') : '<p class="bl-empty">No bots in this game.</p>'}</div>
      <ol class="bl-list">${list.map((t) => `
        <li style="--c:${esc(colour(t.g))}">
          <div class="bl-head"><i></i><b>${esc(t.name)}</b><small>R${t.round} · ${esc(t.prompt.replace(/^[^:]*:\s*/, ''))}</small></div>
          <div class="bl-pick">→ ${esc(t.pick)}</div>
          ${t.intent ? `<div class="bl-intent">${esc(t.intent)}</div>` : ''}
          ${t.notes.length ? `<ul>${t.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        </li>`).join('') || '<li class="bl-empty">The bots haven\'t decided anything yet.</li>'}</ol>`;
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };

  return {
    // The match to follow (null: none).
    follow(m) {
      off?.();
      match = m;
      filter = null;
      off = m ? m.on('thought', later) : null;
      later();
    },
    setVisible(v) { visible = !!v; later(); },
    refresh: later,
    dispose() { off?.(); el.remove(); },
  };
}
