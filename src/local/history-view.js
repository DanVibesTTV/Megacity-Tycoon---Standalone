// The "Match history" screen: the last few finished games, and charts for one of them.
// Opened from the main menu and from the winner screen. Charts are plain SVG drawn here
// (no chart library, works offline). Data comes from src/local/history.js.

import { HistoryStore, FLOW, totals, perRound, leadInfo, peak } from './history.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');
const MUTED = '#7b6f96';

export const history = new HistoryStore();

const KINDS = {
  takeover: 'Takeover', bankrupt: 'Bankrupt', tier: 'Top tier', stake: 'Stake', council: 'Council',
  wheel: 'Wheel', glitch: 'Glitch', swap: 'Swap', coin: 'Jackpot', trade: 'Trade',
};
const KEY_KINDS = new Set(['takeover', 'bankrupt', 'tier', 'stake', 'wheel', 'swap']);

let ui = null; // { onClose, id, seat, lineMetric, growthMetric, allHighlights }

function el() {
  let box = $('#history');
  if (!box) {
    box = document.createElement('div');
    box.id = 'history';
    box.hidden = true;
    document.body.append(box);
    box.addEventListener('click', onClick);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); close(); } }, true);
  }
  return box;
}

// Opens the screen; id picks a game (default: the newest). onClose runs when it closes.
export function openHistory({ id = null, onClose = null } = {}) {
  const games = history.list();
  ui = { onClose, id: id ?? games[0]?.id ?? null, seat: null, lineMetric: 'net', growthMetric: 'props', allHighlights: false };
  render();
  el().hidden = false;
}

export function historyOpen() { return !!ui && !el().hidden; }

function close() {
  el().hidden = true;
  hideTip();
  const cb = ui?.onClose;
  ui = null;
  cb?.();
}

function render() {
  const box = el();
  const games = history.list();
  const game = games.find((g) => g.id === ui.id) ?? games[0] ?? null;
  ui.id = game?.id ?? null;
  if (game && (ui.seat == null || ui.seat >= game.players.length)) ui.seat = game.ranking[0] ?? 0;
  const winnerOf = (g) => g.players[g.ranking[0]];
  box.innerHTML = `
    <div class="hx">
      <header class="hx-head">
        <h1>Match history</h1>
        <span class="grow"></span>
        <label class="hx-switch" title="Keep a record of finished games on this PC"><input type="checkbox" class="rec" ${history.enabled ? 'checked' : ''}> Record games</label>
        <button class="clear" ${games.length ? '' : 'disabled'}>Delete all</button>
        <button class="close primary">Back</button>
      </header>
      <div class="hx-body">
        <aside class="hx-list">
          ${games.length ? games.map((g) => `
            <button class="hx-game ${g.id === ui.id ? 'on' : ''}" data-id="${esc(g.id)}">
              <span class="dots">${g.players.map((p) => `<i style="--c:${esc(p.color)}"></i>`).join('')}</span>
              <b>${esc(winnerOf(g)?.name ?? '?')} won</b>
              <small>${esc(g.modeName)} · ${g.rounds} rounds · ${esc(when(g.endedAt))}</small>
            </button>`).join('') : `<p class="hx-empty">${history.enabled ? 'No finished games yet. Play one to the end and it shows up here.' : 'Recording is off. Turn on Record games to keep your next games.'}</p>`}
          <p class="hx-note">The last 10 finished games are kept on this PC only.</p>
        </aside>
        <main class="hx-main">${game ? detail(game) : ''}</main>
      </div>
    </div>`;
  if (game) wireCharts(game);
}

function when(t) {
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function seatChips(game, cls, current) {
  return `<div class="hx-chips ${cls}">${game.players.map((p, g) => `
    <button data-seat="${g}" class="${g === current ? 'on' : ''}" style="--c:${esc(p.color)}"><i></i>${esc(p.name)}</button>`).join('')}</div>`;
}

function seg(name, value, opts) {
  return `<div class="seg hx-seg" data-seg="${name}">${opts.map(([v, label]) => `<button data-v="${v}" class="${v === value ? 'on' : ''}">${label}</button>`).join('')}</div>`;
}

function detail(game) {
  const P = game.players;
  const win = game.ranking[0];
  const last = game.points[game.points.length - 1];
  const lead = leadInfo(game);
  const top = peak(game);
  const big = game.biggest;
  const g = ui.seat;
  const tot = totals(game, g);
  const sum = (ids) => ids.reduce((a, c) => a + (tot[c] ?? 0), 0);
  const income = sum(FLOW.in.map((c) => c.id));
  const spent = -sum(FLOW.out.map((c) => c.id));
  const lights = ui.allHighlights ? game.highlights : game.highlights.filter((h) => KEY_KINDS.has(h.kind));
  const name = (k) => `<b style="--c:${esc(P[k]?.color)}" class="who-dot"><i></i>${esc(P[k]?.name ?? '?')}</b>`;
  return `
    <div class="hx-title">
      <h2>${name(win)} won ${esc(game.modeName)}</h2>
      <span>${game.rounds} rounds · ${esc(when(game.startedAt))} · ${P.map((p) => esc(p.name)).join(', ')}</span>
      <button class="del" data-id="${esc(game.id)}" title="Delete this game from the history">Delete</button>
    </div>
    <div class="hx-tiles">
      <div class="tile"><small>Winning net worth</small><b>${fmt(last.net[win])} cr</b></div>
      <div class="tile"><small>Peak net worth</small><b>${fmt(top.value)} cr</b><span>${esc(P[top.seat]?.name)}, round ${top.round}</span></div>
      <div class="tile"><small>Lead changes</small><b>${lead.changes}</b><span>${esc(P[lead.led.indexOf(Math.max(...lead.led))]?.name ?? '')} led ${Math.max(...lead.led)} of ${game.points.length - 1} rounds</span></div>
      <div class="tile"><small>Biggest fee</small><b>${big ? `${fmt(big.amount)} cr` : '—'}</b><span>${big ? `${esc(P[big.seat]?.name)} paid ${esc(P[big.to]?.name)}, round ${big.round}` : 'No fees paid'}</span></div>
    </div>

    <section class="hx-card">
      <div class="hx-card-head"><h3>${ui.lineMetric === 'net' ? 'Net worth' : 'Cash'} over the game</h3><span class="grow"></span>${seg('line', ui.lineMetric, [['net', 'Net worth'], ['cash', 'Cash']])}</div>
      <div class="hx-chart" data-chart="line"></div>
    </section>

    <section class="hx-card">
      <div class="hx-card-head"><h3>Cash flow per round</h3><span class="grow"></span>${seatChips(game, 'flow-seat', g)}</div>
      <div class="hx-legend"><span><i class="sw" style="--c:${esc(P[g].color)}"></i>Money in</span><span><i class="sw" style="--c:${MUTED}"></i>Money out</span><span><i class="ln"></i>Net for the round</span></div>
      <div class="hx-chart" data-chart="flow"></div>
    </section>

    <div class="hx-two">
      <section class="hx-card">
        <div class="hx-card-head"><h3>Where ${esc(P[g].name)}'s money came from</h3><span class="hx-sum">${fmt(income)} cr</span></div>
        ${bars(FLOW.in, tot, P[g].color, 1)}
      </section>
      <section class="hx-card">
        <div class="hx-card-head"><h3>Where it went</h3><span class="hx-sum">${fmt(spent)} cr</span></div>
        ${bars(FLOW.out, tot, MUTED, -1)}
      </section>
    </div>

    <section class="hx-card">
      <div class="hx-card-head"><h3>Everyone's money, whole game</h3></div>
      ${table(game)}
    </section>

    <section class="hx-card">
      <div class="hx-card-head"><h3>City growth</h3><span class="grow"></span>${seg('growth', ui.growthMetric, [['props', 'Properties'], ['apts', 'Apartments'], ['tiers', 'Trade tiers']])}</div>
      <div class="hx-chart" data-chart="growth"></div>
    </section>

    <section class="hx-card">
      <div class="hx-card-head"><h3>Highlights</h3><span class="grow"></span>${seg('lights', ui.allHighlights ? 'all' : 'key', [['key', 'Key moments'], ['all', 'Everything']])}</div>
      ${lights.length ? `<ol class="hx-lights">${lights.map((h) => `
        <li style="--c:${esc(P[h.seat]?.color ?? '#e879f9')}"><span class="r">R${h.round}</span><span class="k">${esc(KINDS[h.kind] ?? h.kind)}</span><span class="t">${esc(h.text)}</span></li>`).join('')}</ol>` : '<p class="hx-empty">Nothing dramatic happened.</p>'}
    </section>`;
}

function bars(cats, tot, color, sign) {
  const rows = cats.map((c) => ({ ...c, v: (tot[c.id] ?? 0) * sign })).filter((c) => c.v > 0).sort((a, b) => b.v - a.v);
  if (!rows.length) return '<p class="hx-empty">None.</p>';
  const max = rows[0].v;
  return `<ul class="hx-bars">${rows.map((c) => `
    <li><span class="l">${esc(c.label)}</span><span class="b"><i style="width:${Math.max(1.5, (c.v / max) * 100)}%;--c:${esc(color)}"></i></span><span class="v">${fmt(c.v)}</span></li>`).join('')}</ul>`;
}

function table(game) {
  const P = game.players;
  const t = P.map((_, g) => totals(game, g));
  const rows = [...FLOW.in.map((c) => ({ ...c, dir: 'in' })), ...FLOW.out.map((c) => ({ ...c, dir: 'out' }))]
    .filter((c) => t.some((x) => x[c.id]));
  const net = P.map((_, g) => Object.values(t[g]).reduce((a, b) => a + b, 0));
  return `<div class="hx-table-wrap"><table class="hx-table">
    <thead><tr><th></th>${P.map((p) => `<th><i style="--c:${esc(p.color)}"></i>${esc(p.name)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((c) => `<tr class="${c.dir}"><th>${c.dir === 'in' ? 'In' : 'Out'} · ${esc(c.label)}</th>${t.map((x) => `<td>${x[c.id] ? signed(x[c.id]) : ''}</td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th>Cash change</th>${net.map((v) => `<td>${signed(v)}</td>`).join('')}</tr>
    <tr><th>Final net worth</th>${P.map((_, g) => `<td>${fmt(game.points[game.points.length - 1].net[g])}</td>`).join('')}</tr></tfoot>
  </table></div>`;
}

// ── SVG charts ──

const W = 760;
const PAD = { l: 52, r: 96, t: 14, b: 28 };

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function ticks(lo, hi, n = 4) {
  const step = (hi - lo) / n;
  return Array.from({ length: n + 1 }, (_, k) => lo + step * k);
}

function short(v) {
  const a = Math.abs(v);
  if (a >= 10000) return `${(v / 1000).toFixed(0)}k`;
  if (a >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(v));
}

// Lines per player over the rounds. series: [{ color, name, values }], x: round labels.
function lineChart(box, { x, series, unit = 'cr', H = 260, integer = false }) {
  const all = series.flatMap((s) => s.values);
  const step = integer ? Math.max(1, Math.ceil(niceMax(Math.max(...all, 1)) / 4)) : 0;
  const hi = integer ? step * 4 : niceMax(Math.max(...all, 0));
  const lo = Math.min(0, ...all);
  const xs = (i) => PAD.l + (x.length < 2 ? 0 : (i / (x.length - 1)) * (W - PAD.l - PAD.r));
  const ys = (v) => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const yt = ticks(lo, hi);
  const every = Math.ceil(x.length / 16);
  // End labels, nudged apart so they don't overlap.
  const ends = series.map((s, k) => ({ k, y: ys(s.values[s.values.length - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  const floor = H - PAD.b - 4;
  for (let i = ends.length - 1; i >= 0; i--) {
    const limit = i === ends.length - 1 ? floor : ends[i + 1].y - 13;
    if (ends[i].y > limit) ends[i].y = limit;
  }
  const endY = Object.fromEntries(ends.map((e) => [e.k, e.y]));
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart">
    ${yt.map((v) => `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${ys(v)}" y2="${ys(v)}"/><text class="ax" x="${PAD.l - 8}" y="${ys(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}
    ${x.map((r, i) => (i % every === 0 || i === x.length - 1 ? `<text class="ax" x="${xs(i)}" y="${H - 8}" text-anchor="middle">${r}</text>` : '')).join('')}
    ${series.map((s) => `<polyline class="ln" style="--c:${esc(s.color)}" points="${s.values.map((v, i) => `${xs(i)},${ys(v)}`).join(' ')}"/>`).join('')}
    ${series.map((s, k) => `<circle class="end" style="--c:${esc(s.color)}" cx="${xs(s.values.length - 1)}" cy="${ys(s.values[s.values.length - 1])}" r="4"/>
      <text class="lab ${s.out ? 'out' : ''}" x="${xs(s.values.length - 1) + 9}" y="${endY[k] + 4}">${esc(s.name.slice(0, 12))}${s.out ? ' (out)' : ''}</text>`).join('')}
    <line class="cross" y1="${PAD.t}" y2="${H - PAD.b}" visibility="hidden"/>
  </svg>`;
  const svg = box.firstElementChild;
  const cross = $('.cross', svg);
  hover(svg, x.length, xs, (i) => {
    cross.setAttribute('x1', xs(i)); cross.setAttribute('x2', xs(i)); cross.setAttribute('visibility', 'visible');
    const rows = series.map((s) => ({ s, v: s.values[i] })).sort((a, b) => b.v - a.v);
    return `<b>${i === 0 && x[0] === 0 ? 'Start' : `After round ${x[i]}`}</b>${rows.map(({ s, v }) => `<div><i style="--c:${esc(s.color)}"></i>${esc(s.name)}<span>${integer ? v : `${fmt(v)} ${unit}`}</span></div>`).join('')}`;
  }, () => cross.setAttribute('visibility', 'hidden'));
}

// In (up) and out (down) bars per round, with the round's net as a line.
function flowChart(box, { rows, color, H = 240 }) {
  const hi = niceMax(Math.max(1, ...rows.map((r) => r.in)));
  const lo = -niceMax(Math.max(1, ...rows.map((r) => -r.out)));
  const n = rows.length;
  const band = (W - PAD.l - PAD.r) / Math.max(1, n);
  const bw = Math.max(3, Math.min(28, band - 4));
  const xc = (i) => PAD.l + band * (i + 0.5);
  const ys = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const y0 = ys(0);
  const every = Math.ceil(n / 16);
  const bar = (i, v, c) => {
    if (!v) return '';
    const h = Math.abs(ys(v) - y0);
    const r = Math.min(4, bw / 2, h);
    const x = xc(i) - bw / 2;
    // Rounded at the data end, square at the baseline.
    return v > 0
      ? `<path style="fill:${c}" d="M${x},${y0 - 1} V${y0 - h + r} Q${x},${y0 - h} ${x + r},${y0 - h} H${x + bw - r} Q${x + bw},${y0 - h} ${x + bw},${y0 - h + r} V${y0 - 1} Z"/>`
      : `<path style="fill:${c}" d="M${x},${y0 + 1} V${y0 + h - r} Q${x},${y0 + h} ${x + r},${y0 + h} H${x + bw - r} Q${x + bw},${y0 + h} ${x + bw},${y0 + h - r} V${y0 + 1} Z"/>`;
  };
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cash flow per round">
    ${[...ticks(lo, 0, 2), ...ticks(0, hi, 2).slice(1)].map((v) => `<line class="grid ${v === 0 ? 'zero' : ''}" x1="${PAD.l}" x2="${W - PAD.r}" y1="${ys(v)}" y2="${ys(v)}"/><text class="ax" x="${PAD.l - 8}" y="${ys(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}
    <rect class="hl" y="${PAD.t}" height="${H - PAD.t - PAD.b}" width="${band}" visibility="hidden"/>
    ${rows.map((r, i) => bar(i, r.in, esc(color)) + bar(i, r.out, MUTED)).join('')}
    <polyline class="net" points="${rows.map((r, i) => `${xc(i)},${ys(r.net)}`).join(' ')}"/>
    ${rows.map((r, i) => `<circle class="netdot" cx="${xc(i)}" cy="${ys(r.net)}" r="3.5"/>`).join('')}
    ${rows.map((r, i) => (i % every === 0 || i === n - 1 ? `<text class="ax" x="${xc(i)}" y="${H - 8}" text-anchor="middle">${r.round}</text>` : '')).join('')}
  </svg>`;
  const svg = box.firstElementChild;
  const hl = $('.hl', svg);
  hover(svg, n, xc, (i) => {
    hl.setAttribute('x', xc(i) - band / 2); hl.setAttribute('visibility', 'visible');
    const r = rows[i];
    return `<b>Round ${r.round}</b><div>Money in<span>${fmt(r.in)} cr</span></div><div>Money out<span>${fmt(-r.out)} cr</span></div><div class="sum">Net<span>${signed(r.net)} cr</span></div>`;
  }, () => hl.setAttribute('visibility', 'hidden'));
}

// Crosshair hover: picks the nearest x index under the mouse and shows a tooltip.
function hover(svg, n, xAt, show, hide) {
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(xAt(i) - vx) < Math.abs(xAt(best) - vx)) best = i;
    showTip(show(best), e.clientX, e.clientY);
  });
  svg.addEventListener('pointerleave', () => { hide(); hideTip(); });
}

function tip() {
  let t = $('#hx-tip');
  if (!t) { t = document.createElement('div'); t.id = 'hx-tip'; t.hidden = true; document.body.append(t); }
  return t;
}
function showTip(html, x, y) {
  const t = tip();
  t.innerHTML = html;
  t.hidden = false;
  const w = t.offsetWidth;
  const h = t.offsetHeight;
  t.style.left = `${x + 16 + w > window.innerWidth ? x - w - 16 : x + 16}px`;
  t.style.top = `${Math.min(y + 12, window.innerHeight - h - 8)}px`;
}
function hideTip() { const t = $('#hx-tip'); if (t) t.hidden = true; }

function wireCharts(game) {
  const box = el();
  const x = game.points.map((p) => p.round);
  const named = (key) => game.players.map((p, g) => ({ color: p.color, name: p.name, out: p.out, values: game.points.map((pt) => pt[key][g]) }));
  lineChart($('[data-chart="line"]', box), { x, series: named(ui.lineMetric) });
  flowChart($('[data-chart="flow"]', box), { rows: perRound(game, ui.seat), color: game.players[ui.seat].color });
  lineChart($('[data-chart="growth"]', box), { x, series: named(ui.growthMetric), integer: true });
}

function onClick(e) {
  const b = e.target.closest('button, input');
  if (!b || !ui) return;
  if (b.classList.contains('close')) return close();
  if (b.classList.contains('rec')) { history.setEnabled(b.checked); return render(); }
  if (b.classList.contains('clear')) {
    if (!b.dataset.confirm) { b.dataset.confirm = '1'; b.textContent = 'Click again to delete all'; b.classList.add('danger'); return; }
    history.clear();
    return render();
  }
  if (b.classList.contains('del')) {
    if (!b.dataset.confirm) { b.dataset.confirm = '1'; b.textContent = 'Click again to delete'; b.classList.add('danger'); return; }
    history.remove(b.dataset.id);
    ui.id = null;
    ui.seat = null;
    return render();
  }
  if (b.classList.contains('hx-game')) { ui.id = b.dataset.id; ui.seat = null; render(); $('.hx-main', el()).scrollTop = 0; return; }
  if (b.dataset.seat != null) { ui.seat = Number(b.dataset.seat); return keepScroll(render); }
  const segName = b.closest('[data-seg]')?.dataset.seg;
  if (segName === 'line') ui.lineMetric = b.dataset.v;
  if (segName === 'growth') ui.growthMetric = b.dataset.v;
  if (segName === 'lights') ui.allHighlights = b.dataset.v === 'all';
  if (segName) keepScroll(render);
}

function keepScroll(fn) {
  const main = $('.hx-main', el());
  const top = main?.scrollTop ?? 0;
  fn();
  const m2 = $('.hx-main', el());
  if (m2) m2.scrollTop = top;
}
