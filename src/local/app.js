// Megacity Tycoon on one PC: setup screen, the turn loop on screen, and mouse controls.
// The rules run in Match (src/local/match.js); this file only draws and listens.
//
// Mouse: click a highlighted board square to buy it, build on it or sell it (a small menu
// opens when one square offers several actions), or click a button in the side panel.
// Keyboard: 1–9 pick the numbered buttons, Space / Enter rolls or takes the only choice.
// The "?" (main menu, top right; side panel in a game) or F1 opens the rules showcase.

import * as THREE from 'three';
import { Stage } from '../../renderer/stage.js';
import { createRenderer } from '../../games/megacity/renderer.js';
import { squarePolygon } from '../../games/megacity/board.js';
import { SQUARES, DISTRICTS, TYPE_NAMES } from '../../games/megacity/logic.js';
import { Match, SEATS, MODES, MIN_PLAYERS, MAX_PLAYERS } from './match.js';
import { SaveSlots, ago } from './saves.js';
import { Sfx } from '../../renderer/audio.js';
import { Music } from './music.js';
import { openRules, toggleRules, rulesOpen, whenRulesClosed } from './rules.js';
import { createBoardFx } from './board-fx.js';
import { createBoardNetworks } from './board-networks.js';
import { loadModels } from './models.js';
import { createCitySkyline } from './city-skyline.js';
import { createCityLife } from './city-life.js';
import { openCredits } from './credits.js';
import { history, openHistory } from './history-view.js';
import { simulateRest, hideSimulation } from './simulate-view.js';
import { hasFeedbackForm, openFeedback } from '../feedback.js';
import { mountSettings, attachStage, openSettings, getSettings, onSettingsChange, isDesktopApp } from '../settings/settings.js';

const BOARD_TOP = 0.402; // height of the board's top face in the renderer (THICK + BEVEL + 0.002)
const SETUP_KEY = 'megacity.setup.v1';
const SPEED_KEY = 'megacity.speed.v1';
const SPEEDS = { normal: { bot: 750, city: 1400, auto: 450 }, fast: { bot: 220, city: 600, auto: 200 } };

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } },
};

const saves = new SaveSlots();
let speed = store.get(SPEED_KEY, 'normal') in SPEEDS ? store.get(SPEED_KEY, 'normal') : 'normal';

// ── Setup screen ──

function defaultSetup() {
  return {
    modeId: MODES[0].id,
    players: [
      { name: 'Player 1', bot: false, seat: SEATS[0].id },
      { name: 'Bot Cyan', bot: true, seat: SEATS[1].id },
      { name: 'Bot Lime', bot: true, seat: SEATS[2].id },
      { name: 'Bot Violet', bot: true, seat: SEATS[3].id },
    ],
  };
}

let setup = store.get(SETUP_KEY, null);
if (!setup?.players?.length || !MODES.some((m) => m.id === setup.modeId)) setup = defaultSetup();

function renderMenu() {
  const menu = $('#menu');
  const list = saves.list();
  const seatOf = (id) => SEATS.find((s) => s.id === id) ?? SEATS[0];
  menu.innerHTML = `
    <div class="menu-card">
      <button class="help" title="How to play (F1)" aria-label="How to play">?</button>
      <button class="history-btn top" title="Charts and cash flow of your last games">Match history</button>
      <h1><span>Megacity</span> Tycoon</h1>
      <p class="tag">${esc('Buy the neon city: build towers in a district, or rule one trade across all of them.')}</p>
      ${list.length ? `<section class="continue"><h2>Continue</h2>${list.map((s) => `
        <button class="save-row" data-slot="${s.slot}">
          <span class="dots">${s.players.map((p) => `<i style="--c:${esc(seatOf(p.seat).color)}"></i>`).join('')}</span>
          <span class="what"><b>${esc(MODES.find((m) => m.id === s.modeId)?.name ?? s.modeId)}</b> · ${esc(s.label ?? '')}<small>${s.slot === 'auto' ? 'Autosave' : 'Saved'} ${esc(ago(s.savedAt))} · ${esc(s.players.map((p) => p.name).join(', '))}</small></span>
          <span class="go">▶</span>
        </button>`).join('')}</section>` : ''}
      <section><h2>New game</h2>
        <div class="modes">${MODES.map((m) => `
          <button class="mode ${m.id === setup.modeId ? 'on' : ''}" data-mode="${m.id}"><b>${esc(m.name)}</b><small>${esc(m.description)}</small></button>`).join('')}
        </div>
        <div class="players">${setup.players.map((p, k) => `
          <div class="player-row" data-k="${k}">
            <button class="swatch" title="Change colour" style="--c:${esc(seatOf(p.seat).color)}"></button>
            <input class="pname" maxlength="20" value="${esc(p.name)}" aria-label="Player ${k + 1} name">
            <div class="seg">
              <button class="${p.bot ? '' : 'on'}" data-bot="0">Human</button><button class="${p.bot ? 'on' : ''}" data-bot="1">Bot</button>
            </div>
            <button class="remove" title="Remove" ${setup.players.length <= MIN_PLAYERS ? 'disabled' : ''}>✕</button>
          </div>`).join('')}
        </div>
        <div class="row-actions">
          <button class="add" ${setup.players.length >= MAX_PLAYERS ? 'disabled' : ''}>+ Add player</button>
          <span class="grow"></span>
          ${hasFeedbackForm() ? '<button class="feedback" title="Tell us what you think (opens in your browser)">Send feedback</button>' : ''}
          <button class="settings" title="Settings (F10)">Settings</button>
          ${isDesktopApp() ? '<button class="quit" title="Quit to desktop">Quit game</button>' : ''}
          <button class="start primary">Start game</button>
        </div>
        <p class="note">Players take turns at this screen. Click the board or the buttons on the right to play.<button class="credits-btn" title="Who made the 3D models and other parts of the game">Credits</button></p>
      </section>
    </div>`;
}

function saveSetup() { store.set(SETUP_KEY, setup); }

function freeSeat(except = null) {
  const used = new Set(setup.players.map((p) => p.seat).filter((s) => s !== except));
  return SEATS.find((s) => !used.has(s.id));
}

function wireMenu() {
  const menu = $('#menu');
  menu.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const row = t.closest('.player-row');
    const k = row ? Number(row.dataset.k) : -1;
    if (t.classList.contains('help')) return openRules(rulesFor());
    if (t.dataset.slot) return continueGame(t.dataset.slot);
    if (t.classList.contains('settings')) return openSettings();
    if (t.classList.contains('history-btn')) return openHistory({ onClose: renderMenu });
    if (t.classList.contains('feedback')) return openFeedback();
    if (t.classList.contains('credits-btn')) return openCredits();
    if (t.classList.contains('quit')) return quitGame();
    if (t.dataset.mode) { setup.modeId = t.dataset.mode; saveSetup(); return renderMenu(); }
    if (t.dataset.bot != null && row) {
      const p = setup.players[k];
      const bot = t.dataset.bot === '1';
      const colour = SEATS.find((s) => s.id === p.seat)?.name;
      if (bot && !p.bot && /^Player \d+$/.test(p.name)) p.name = `Bot ${colour}`;
      if (!bot && p.bot && /^Bot /.test(p.name)) p.name = `Player ${k + 1}`;
      p.bot = bot;
      saveSetup();
      return renderMenu();
    }
    if (t.classList.contains('swatch') && row) {
      const p = setup.players[k];
      const used = new Set(setup.players.map((x) => x.seat));
      const start = SEATS.findIndex((s) => s.id === p.seat);
      for (let n = 1; n <= SEATS.length; n++) {
        const s = SEATS[(start + n) % SEATS.length];
        if (!used.has(s.id)) {
          if (p.name === `Bot ${SEATS[start].name}`) p.name = `Bot ${s.name}`;
          p.seat = s.id;
          break;
        }
      }
      saveSetup();
      return renderMenu();
    }
    if (t.classList.contains('remove') && row && setup.players.length > MIN_PLAYERS) {
      setup.players.splice(k, 1);
      saveSetup();
      return renderMenu();
    }
    if (t.classList.contains('add') && setup.players.length < MAX_PLAYERS) {
      const s = freeSeat();
      setup.players.push({ name: `Bot ${s.name}`, bot: true, seat: s.id });
      saveSetup();
      return renderMenu();
    }
    if (t.classList.contains('start')) return newGame();
  });
  menu.addEventListener('input', (e) => {
    if (!e.target.classList.contains('pname')) return;
    const k = Number(e.target.closest('.player-row').dataset.k);
    setup.players[k].name = e.target.value;
    saveSetup();
  });
}

// ── Starting and continuing ──

function newGame() {
  const match = Match.create({ players: setup.players, modeId: setup.modeId });
  saves.remove('auto');
  play(match);
}

function continueGame(slot) {
  const save = saves.get(slot);
  if (!save) return renderMenu();
  try {
    play(Match.resume(save));
  } catch (err) {
    console.error(err);
    toast('That save could not be loaded.');
    saves.remove(slot);
    renderMenu();
  }
}

// ── The game screen ──

let current = null; // { match, view, fx, turnSeat }
let stage = null;
let runToken = 0;
let picker = null;   // resolves the human's pick for the current decision
let presenting = false;

function getStage() {
  if (!stage) {
    stage = new Stage($('#stage'), { panelOffsets: false, maxPixelRatio: 2 });
    stage.sfx = sfx;
    attachStage(stage); // display settings: render resolution, FPS limit
    wireBoardMouse();
  }
  return stage;
}

async function play(match) {
  const token = ++runToken;
  if (current) quitView();
  document.body.classList.add('playing');
  music.play('game');
  $('#menu').hidden = true;
  $('#game').hidden = false;
  $('#winner').hidden = true;
  const st = getStage();
  st.resize();
  const seats = match.players.map((p) => ({ id: p.seat, name: p.name, color: p.color }));
  // The 3D models (bots, apartments, vehicles); null → the built-in shapes.
  const models = await loadModels(st);
  if (token !== runToken) return;
  models?.setAmbient(getSettings().boardFx, st);
  const view = createRenderer(st, { seats, networks: false, models, skyline: !models?.snapKit });
  // Created before the intro so its light is part of the first shader compile (no stutter later).
  const fx = createBoardFx(st);
  // watch: the player chose to watch the bots play the rest out instead of simulating it.
  current = { match, view, fx, nets: null, sky: null, models, turnSeat: null, watch: false };
  logLines = [];
  renderLog();
  renderPlayers();
  renderDecision(null);
  presenting = true;
  await view.intro(match.game);
  presenting = false;
  if (token !== runToken) return;
  // Property networks as roads, monorail, conduits and fiber (replaces the renderer's arcs),
  // added once the board has risen into place.
  current.nets = createBoardNetworks(st, { colors: seats.map((p) => p.color), models });
  current.nets.setAnimated(getSettings().boardFx);
  current.nets.setSpeed(getSettings().trafficSpeed);
  current.nets.sync(match.game);
  // The plaza skyline from the BuildSnap kit, growing with the city (models only).
  if (models?.snapKit) {
    current.sky = createCitySkyline(st, { kit: models.snapKit, landmark: models.landmark, roadKit: models.roadKit, colors: seats.map((p) => p.color) });
    current.sky.setAnimated(getSettings().boardFx);
    current.sky.sync(match.game);
    // Street life (traffic, people, set pieces): its models load in the background.
    const here = current;
    models.life?.().then((lib) => {
      if (!lib || token !== runToken || current !== here) return;
      here.life = createCityLife(st, { lib });
      here.life.setAnimated(getSettings().boardFx);
      here.life.setSpeed(getSettings().trafficSpeed);
      here.life.sync(here.match.game);
    });
  }
  loop(token);
}

async function loop(token) {
  const { view } = current;
  let { match } = current;
  for (;;) {
    await whenRulesClosed(); // the game waits while the rules are open
    if (token !== runToken) return;
    const d = match.decision();
    if (!d) return finish(token);
    // Only bots left: simulate the rest instead of playing it out (unless the player watches).
    if (!current.watch && match.onlyBotsLeft()) {
      await runSimulation(token);
      if (token !== runToken) return;
      ({ match } = current); // Watch instead rewinds to a copy of the match
      continue;
    }
    turnStartFx();
    view.showDecision(d, match.game);
    renderPlayers();
    renderDecision(d);
    const who = match.controllerOf(d);
    let index;
    if (who === 'human') {
      const enabled = match.enabledOptions(d);
      const squares = match.clickableSquares(d);
      // A single possible move (e.g. selling your only property to pay a debt) plays itself.
      if (enabled.length === 1 && !d.options.some((o) => o.hidden) && d.kind !== 'roll' && d.kind !== 'tradeAnswer' && squares.size <= 1) {
        await wait(SPEEDS[speed].auto + 500);
        index = enabled[0];
      } else {
        index = await new Promise((resolve) => { picker = { resolve, decision: d }; });
        picker = null;
      }
    } else {
      await wait(who === 'city' ? SPEEDS[speed].city : SPEEDS[speed].bot);
      await whenRulesClosed();
      index = match.autoChoice(d);
      if (who === 'city') addLog(`The city decides: ${match.text(d.options[index]?.label ?? '')}`, 'city');
    }
    if (token !== runToken) return;
    closePopup();
    view.clearDecision?.();
    let result;
    try {
      result = match.choose(index);
    } catch (err) {
      console.warn(err);
      continue; // the decision is still open; ask again
    }
    for (const line of result.log) addLog(match.text(line));
    presenting = true;
    renderDecision(d, { busy: true });
    renderPlayers();
    try { await view.present(result.events, match.game); } catch (err) { console.error('[present]', err); }
    presenting = false;
    if (token !== runToken) return;
    current.nets.sync(match.game);
    current.sky?.sync(match.game);
    current.life?.sync(match.game);
    if (result.events.some((e) => e.type === 'round')) saves.put('auto', match.save());
  }
}

// Simulates the rest of the match under a progress card, then brings the board up to date (the
// simulated moves weren't animated). Every move still goes through Match.choose(), so match
// history records each round and its cash flow as in a played game.
async function runSimulation(token) {
  let { match } = current;
  const { view } = current;
  const from = match.state.round;
  const before = match.save(); // "Watch instead" goes back to here
  closePopup();
  current.fx.cancel();
  view.clearDecision?.();
  view.showDecision(null, match.game);
  renderDecision(null);
  const humansPlayed = match.players.some((p) => !p.bot);
  const how = await simulateRest(match, { cancelled: () => token !== runToken, humansPlayed, onSlice: renderPlayers });
  if (token !== runToken || how === 'cancelled') return;
  if (how === 'watch') {
    // Watch from where only bots were left: the same game (same dice), played out on the board.
    current.watch = true;
    current.match = match = Match.resume(before);
  }
  const rounds = match.state.round - from;
  addLog(how === 'watch'
    ? 'Only bots are left: watching them play it out.'
    : `Only bots were left: the rest was simulated (${rounds} round${rounds === 1 ? '' : 's'}).`, 'city');
  current.turnSeat = null;
  presenting = true;
  try { await view.present([], match.game); } catch (err) { console.error('[present]', err); } // sync only
  presenting = false;
  if (token !== runToken) return;
  current.nets.sync(match.game);
  current.sky?.sync(match.game);
  current.life?.sync(match.game);
  renderPlayers();
  if (match.decision()) saves.put('auto', match.save());
}

// A new turn (the current player changed, or the game just started or resumed): the rail light
// sweeps once in that player's colour and the rail stays that colour until the next turn starts;
// their properties blink once. Not awaited, so it never slows the game down.
function turnStartFx() {
  const { match, fx } = current;
  const s = match.state;
  const g = s.current;
  if (g === current.turnSeat || g == null || s.players[g]?.out) return;
  current.turnSeat = g;
  if (!getSettings().boardFx) return;
  const owned = s.owner.flatMap((o, i) => (o === g ? [i] : []));
  fx.turnStart({ color: match.players[g].color, owned, pos: s.players[g].pos, fast: speed === 'fast', isCancelled: rulesOpen });
}

function pick(index) {
  if (!picker || presenting) return false;
  const d = picker.decision;
  if (!current.match.canChoose(index, d)) return false;
  picker.resolve(index);
  return true;
}

function finish(token) {
  if (token !== runToken) return;
  const { match, view } = current;
  current.fx.cancel();
  view.showDecision(null, match.game);
  renderPlayers();
  renderDecision(null);
  saves.remove('auto');
  // Match history: keep this game (local only, last 10) unless recording is turned off.
  let recorded = null;
  try {
    const entry = match.history?.finish();
    if (entry && history.add(entry)) recorded = entry.id;
  } catch (err) { console.warn('[history]', err); }
  const res = match.results();
  const w = $('#winner');
  w.innerHTML = `<div class="menu-card win">
    <h2>${esc(res[0].name)} wins!</h2>
    <ol>${res.map((r) => `<li><i style="--c:${esc(r.color)}"></i><b>${esc(r.name)}</b><span>${esc(r.line)}</span></li>`).join('')}</ol>
    <div class="row-actions">${recorded ? '<button class="history-btn" title="Cash flow, net worth and highlights of this game">Analyze this game</button>' : ''}<button class="again primary">Play again</button><button class="to-menu">Main menu</button></div>
  </div>`;
  w.hidden = false;
  sfx.play('win');
  $('.again', w).onclick = () => { w.hidden = true; play(Match.create({ players: match.players, modeId: match.modeId })); };
  $('.to-menu', w).onclick = () => toMenu();
  if (recorded) $('.history-btn', w).onclick = () => openHistory({ id: recorded });
}

function quitView() {
  closePopup();
  hideSimulation();
  if (picker) picker = null;
  try { current?.fx.dispose(); } catch (err) { console.warn(err); }
  try { current?.nets?.dispose(); } catch (err) { console.warn(err); }
  try { current?.sky?.dispose(); } catch (err) { console.warn(err); }
  try { current?.life?.dispose(); } catch (err) { console.warn(err); }
  try { current?.view.dispose(); } catch (err) { console.warn(err); }
  document.querySelectorAll('.mc-card').forEach((el) => el.remove());
  current = null;
}

function toMenu() {
  runToken++;
  quitView();
  document.body.classList.remove('playing');
  music.play('menu');
  $('#game').hidden = true;
  $('#winner').hidden = true;
  $('#menu').hidden = false;
  renderMenu();
}

// ── Side panel ──

function renderPlayers() {
  if (!current) return;
  const { match } = current;
  const d = match.decision();
  const s = match.state;
  const active = d ? (d.kind === 'tradeAnswer' ? d.seat : d.seat ?? s.current) : -1;
  $('#round').textContent = match.label();
  $('#mode').textContent = match.mode.name;
  $('#players').innerHTML = match.players.map((p, g) => {
    const out = s.players[g].out;
    return `<li class="${g === active ? 'active' : ''} ${out ? 'out' : ''}" style="--c:${esc(p.color)}">
      <div class="top"><i></i><b>${esc(p.name)}</b>${p.bot ? '<em>bot</em>' : ''}</div>
      <div class="sub"><span>${esc(match.status(g))}</span><small>${out ? '' : `net worth ${match.netWorth(g).toLocaleString('en-US')}`}</small></div>
    </li>`;
  }).join('');
}

function renderDecision(d, { busy = false } = {}) {
  const box = $('#decision');
  if (!current || !d) { box.innerHTML = ''; return; }
  const { match } = current;
  const who = match.controllerOf(d);
  const g = match.deciderOf(d);
  const p = g != null ? match.players[g] : null;
  const mine = who === 'human' && !busy;
  const squares = match.clickableSquares(d);
  let n = 0;
  const buttons = d.options.map((o, i) => {
    if (o.hidden) return '';
    n++;
    const key = n <= 9 ? `<kbd>${n}</kbd>` : '';
    return `<button class="opt" data-i="${i}" ${o.disabled || !mine ? 'disabled' : ''}>${key}<span>${esc(match.text(o.label))}</span></button>`;
  }).join('');
  let hint = '';
  if (mine) {
    if (d.kind === 'roll') hint = 'Click Roll or press Space.';
    else if (d.kind === 'build') hint = squares.size ? 'Click one of your squares to build on it or sell it, or pick an action.' : 'Pick an action, or End turn.';
    else if (squares.size) hint = 'Click a highlighted square on the board, or a button.';
    if (d.kind === 'tradeAnswer') hint = `${p?.name ?? 'Player'}, take the mouse: accept or decline the offer.`;
  } else if (who === 'bot') hint = `${p?.name ?? 'A bot'} is thinking…`;
  else if (who === 'city') hint = 'The city decides…';
  const skip = current.watch && match.onlyBotsLeft() ? '<button class="skip-sim" title="Simulate the rest of the match and show the results">Skip to the results</button>' : '';
  box.style.setProperty('--c', p?.color ?? '#e879f9');
  // Re-drawing the same decision (e.g. busy while it plays out) keeps the list where it was scrolled.
  const prev = box.querySelector('.opts');
  const keep = prev && box.dataset.prompt === d.prompt ? prev.scrollTop : 0;
  box.dataset.prompt = d.prompt;
  box.innerHTML = `
    <div class="who">${p ? `<i></i>${esc(p.name)}${who === 'bot' ? ' <em>bot</em>' : ''}` : '<i></i>The city'}</div>
    <div class="prompt">${esc(match.text(d.prompt))}</div>
    ${hint ? `<div class="hint">${esc(hint)}</div>` : ''}${skip}
    <div class="opts ${d.layout === 'list' || d.options.length > 3 ? 'list' : ''}">${buttons}</div>`;
  const opts = box.querySelector('.opts');
  opts.scrollTop = keep;
  markScroll(opts);
}

// A choice list taller than the panel scrolls: .scrolls fades its bottom edge as a cue that more
// is below, until it is scrolled to the end (.at-end).
function markScroll(opts) {
  if (!opts?.isConnected) return;
  const more = opts.scrollHeight - opts.clientHeight;
  opts.classList.toggle('scrolls', more > 1);
  opts.classList.toggle('at-end', opts.scrollTop >= more - 1);
}

// The rules of the game on screen (its mode), or of the mode picked in the menu.
function rulesFor() { return current ? { modeId: current.match.modeId } : { modeId: setup.modeId, chapter: 'goal' }; }

function wirePanel() {
  $('#decision').addEventListener('scroll', (e) => markScroll(e.target.closest?.('.opts')), true);
  // The room it gets changes with the window, the interface size and the players list.
  new ResizeObserver(() => markScroll($('#decision .opts'))).observe($('#decision'));
  $('#decision').addEventListener('click', (e) => {
    if (e.target.closest('button.skip-sim') && current) { current.watch = false; e.target.closest('button').disabled = true; return; }
    const b = e.target.closest('button.opt');
    if (b && !b.disabled) pick(Number(b.dataset.i));
  });
  $('#btn-settings').onclick = () => openSettings();
  $('#btn-rules').onclick = () => openRules({ modeId: current?.match.modeId });
  $('#btn-save').onclick = () => {
    if (!current) return;
    saves.put('manual', current.match.save());
    toast('Game saved. Continue it from the main menu.');
  };
  $('#btn-menu').onclick = () => {
    if (current && current.match.decision()) saves.put('auto', current.match.save());
    toMenu();
  };
  const sp = $('#btn-speed');
  const label = () => { sp.textContent = speed === 'fast' ? 'Fast bots' : 'Slow bots'; };
  label();
  sp.onclick = () => { speed = speed === 'fast' ? 'normal' : 'fast'; store.set(SPEED_KEY, speed); label(); };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F1') { e.preventDefault(); toggleRules(rulesFor()); }
  });
  window.addEventListener('keydown', (e) => {
    if (!current || !picker || rulesOpen() || e.target.closest?.('input, textarea')) return;
    if (e.key === 'Escape') return closePopup();
    const d = picker.decision;
    const visible = d.options.map((o, i) => (o.hidden ? -1 : i)).filter((i) => i !== -1);
    if (/^[1-9]$/.test(e.key)) {
      const i = visible[Number(e.key) - 1];
      if (i != null && pick(i)) e.preventDefault();
    } else if (e.key === ' ' || e.key === 'Enter') {
      const en = current.match.enabledOptions(d);
      const roll = d.options.findIndex((o) => o.alias === 'roll' && !o.disabled);
      if (roll !== -1 && pick(roll)) e.preventDefault();
      else if (en.length === 1 && pick(en[0])) e.preventDefault();
    }
  });
}

// ── Log ──

let logLines = [];
function addLog(text, cls = '') {
  if (!text) return;
  logLines.push({ text, cls });
  if (logLines.length > 60) logLines.shift();
  renderLog();
}
function renderLog() {
  const el = $('#log');
  el.innerHTML = logLines.slice(-14).map((l) => `<li class="${l.cls}">${esc(l.text)}</li>`).join('');
  el.scrollTop = el.scrollHeight;
}

// ── Mouse on the board ──

const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
const polys = SQUARES.map((_, i) => squarePolygon(i));

function inside([x, z], pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Board square under a screen point, or -1.
function squareAt(clientX, clientY) {
  const el = stage.renderer.domElement;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return -1;
  ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), stage.camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(plane, hit)) return -1;
  return polys.findIndex((pts) => inside([hit.x, hit.z], pts));
}

function squareInfo(sq) {
  const q = SQUARES[sq];
  if (!current) return '';
  const s = current.match.state;
  if (q.kind !== 'property') return `<b>${esc(q.name)}</b>`;
  const owner = s.owner[sq];
  const who = owner >= 0 ? current.match.players[owner] : null;
  const apts = s.apts[sq] ? ` · ${s.apts[sq]} apt` : '';
  return `<b>${esc(q.name)}</b><small>${esc(DISTRICTS[q.district].name)} · ${esc(TYPE_NAMES[q.type])} · ${q.price} cr${apts}</small>
    <small>${who ? `Owner: <span style="color:${esc(who.color)}">${esc(who.name)}</span>` : 'Unowned'}</small>`;
}

function wireBoardMouse() {
  const el = stage.renderer.domElement;
  const tip = $('#tip');
  let down = null;
  el.addEventListener('pointermove', (e) => {
    if (!current) return;
    const sq = squareAt(e.clientX, e.clientY);
    const clickable = picker && !presenting && sq !== -1 && current.match.optionsForSquare(sq, picker.decision).length > 0;
    const badge = picker && !presenting && stage.pickTap(e.clientX, e.clientY, 0) !== -1;
    el.style.cursor = clickable || badge ? 'pointer' : '';
    if (sq === -1) { tip.hidden = true; return; }
    tip.innerHTML = squareInfo(sq) + (clickable ? '<small class="act">Click to choose</small>' : '');
    tip.style.left = `${e.clientX + 16}px`;
    tip.style.top = `${e.clientY + 16}px`;
    tip.hidden = false;
  });
  el.addEventListener('pointerleave', () => { tip.hidden = true; el.style.cursor = ''; });
  el.addEventListener('pointerdown', (e) => { if (e.button === 0) down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', (e) => {
    if (!down || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 8 || !current || !picker || presenting) return;
    closePopup();
    // Number badges the renderer put over choosable things come first, then the square itself.
    const badge = stage.pickTap(e.clientX, e.clientY, 0);
    if (badge !== -1 && pick(badge)) return;
    const sq = squareAt(e.clientX, e.clientY);
    if (sq === -1) return;
    const opts = current.match.optionsForSquare(sq, picker.decision);
    // One plain choice (buy this square, pick it as the target) plays at once. Build-phase
    // shortcuts open a small menu instead, so a stray click never sells something.
    if (opts.length === 1 && picker.decision.kind !== 'build') pick(opts[0].index);
    else if (opts.length) openPopup(e.clientX, e.clientY, sq, opts);
  });
}

function openPopup(x, y, sq, opts) {
  const pop = $('#popup');
  pop.innerHTML = `<div class="title">${esc(SQUARES[sq].name)}</div>${opts.map((o) => `<button data-i="${o.index}">${esc(current.match.text(o.label))}</button>`).join('')}<button class="cancel">Cancel</button>`;
  pop.hidden = false;
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  pop.style.left = `${Math.min(x, window.innerWidth - w - 8)}px`;
  pop.style.top = `${Math.min(y, window.innerHeight - h - 8)}px`;
  pop.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    closePopup();
    if (b.dataset.i != null) pick(Number(b.dataset.i));
  };
}

function closePopup() { const p = $('#popup'); if (p) p.hidden = true; }

let toastTimer = null;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ── Boot ──

// Autosave whenever the page is about to go away (closing the window, or display settings
// reopening it), so an unfinished game can always be continued.
function autosaveNow() {
  if (current && current.match.decision()) saves.put('auto', current.match.save());
}
window.addEventListener('megacity:before-reload', autosaveNow);
window.addEventListener('megacity:before-quit', autosaveNow);
window.addEventListener('beforeunload', autosaveNow);

// Desktop app only (a browser tab can't close itself, so the button isn't shown there).
function quitGame() {
  autosaveNow();
  window.megacityDesktop?.quit();
}

// ── Sound ──

// Sound effects are synthesized in code (renderer/audio.js): no audio files, so they work
// offline and in the packaged app. Volume and mute come from the settings.
const sfx = new Sfx({ volume: 0.8, muted: false });
// Music: DanVibes' tracks (src/local/music.js). The theme loops on the menu screens, the rest
// play as a shuffled playlist during a match. Mute silences both.
const music = new Music({ volume: 0.5, muted: false });
function applySound(s) {
  sfx.setVolume(s.sfxVolume);
  sfx.muted = s.muted;
  music.setVolume(s.musicVolume);
  music.muted = s.muted;
}
onSettingsChange((st) => applySound(st.settings));
onSettingsChange((st) => {
  current?.nets?.setAnimated(st.settings.boardFx);
  current?.sky?.setAnimated(st.settings.boardFx);
  current?.life?.setAnimated(st.settings.boardFx);
  current?.models?.setAmbient(st.settings.boardFx);
  current?.nets?.setSpeed(st.settings.trafficSpeed);
  current?.life?.setSpeed(st.settings.trafficSpeed);
  if (!st.settings.boardFx) current?.fx?.cancel(); // drops the rail colour of the turn in progress
});
window.addEventListener('megacity:sound-preview', () => sfx.play('coin'));

await mountSettings({ button: false }); // loads and applies display settings; F10, Alt+Enter
applySound(getSettings());
wireMenu();
wirePanel();
renderMenu();
music.play('menu');
// Debug/testing handle (e.g. automated browser checks). Not used by the game itself.
window.megacity = {
  get match() { return current?.match ?? null; },
  get waiting() { return !!picker && !presenting; },
  get music() { return { mode: music.mode, track: music.nowPlaying, time: music.audio?.currentTime ?? 0, volume: music.audio?.volume ?? 0 }; },
  pick,
  squareAt: (x, y) => (stage ? squareAt(x, y) : -1),
  // Screen point (client px) of a square's centre.
  screenOf(sq) {
    const pts = polys[sq];
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    const v = new THREE.Vector3(c[0], BOARD_TOP, c[1]).project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
};
