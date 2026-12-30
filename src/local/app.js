// Megacity Tycoon on one PC: setup screen, the turn loop on screen, and mouse controls.
// The rules run in Match (src/local/match.js); this file only draws and listens.
//
// Online (src/net/): one PC hosts and runs the game, friends join with a 6-digit code. The host's
// loop below asks the network for joined players' picks; a joined player's PC runs clientLoop(),
// which only shows the host's moves and sends its own picks.
//
// Mouse: click a highlighted board square to buy it, build on it or sell it (a small menu
// opens when one square offers several actions), or click a button in the side panel.
// Keyboard: 1–9 pick the numbered buttons, Space / Enter rolls or takes the only choice.
// The "?" (main menu, top right; side panel in a game) or F1 opens the rules showcase.

import * as THREE from 'three';
import { Stage } from '../../renderer/stage.js';
import { createRenderer } from '../../games/megacity/renderer.js';
import { squarePolygon } from '../../games/megacity/board.js';
import { SQUARES, DISTRICTS, TYPE_NAMES, COM_NAMES } from '../../games/megacity/logic.js';
import { Match, SEATS, MODES, MIN_PLAYERS, MAX_PLAYERS } from './match.js';
import { SaveSlots, ago } from './saves.js';
import { Sfx } from '../../renderer/audio.js';
import { Music } from './music.js';
import { openRules, closeRules, toggleRules, rulesOpen, whenRulesClosed } from './rules.js';
import { createBoardFx } from './board-fx.js';
import { createBoardNetworks } from './board-networks.js';
import { createCommercialView } from './commercial-view.js';
import { loadModels, prefetchModels, modelProgress } from './models.js';
import { createLod } from './lod.js';
import { createFreeCamera } from './free-camera.js';
import { STREET_DENSITY } from '../settings/display.js';
import { createCitySkyline } from './city-skyline.js';
import { createCityLife } from './city-life.js';
import { openCredits } from './credits.js';
import { history, openHistory } from './history-view.js';
import { simulateRest, hideSimulation } from './simulate-view.js';
import { hasFeedbackForm, openFeedback } from '../feedback.js';
import { mountSettings, attachStage, openSettings, getSettings, onSettingsChange, isDesktopApp, onStageFrame, closeSettings, settingsOpen } from '../settings/settings.js';
import { BENCH, benchmarkMatch, frameStats, makeResult, anonymousSystem, settled } from '../bench/benchmark.js';
import { setBenchmarkRunner, recordResult } from '../bench/bench-tab.js';
import { createOnlineScreens } from '../net/online-view.js';
import { streamerMatchStarted, streamerMatchEnded, streamerMatchLeft, streamerFollow, streamerQuiet } from '../streamer/streamer-mode.js';
import { manifest } from './match.js';
import { createBotLog } from '../bots/bot-log.js';
import { isMobile, android } from '../platform.js';
import { splitChoice } from './choice-text.js';
import { createSquareCard } from './square-card.js';
import { rulebook } from '../../games/megacity/rules.js';
import { PERSONAS, LEVELS, RANDOM_PERSONA, DEFAULT_LEVEL, personaById, resolveBots, isAutoName } from '../bots/personas.js';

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
const botLog = createBotLog(document.body); // debug mode (Settings → Game, F9)
let speed = store.get(SPEED_KEY, 'normal') in SPEEDS ? store.get(SPEED_KEY, 'normal') : 'normal';

// ── Setup screen ──

function defaultSetup() {
  return {
    modeId: MODES[0].id,
    players: [
      { name: 'Player 1', bot: false, seat: SEATS[0].id },
      { name: 'DistrictKingBot', bot: true, seat: SEATS[1].id, persona: 'district-aggressive', level: DEFAULT_LEVEL },
      { name: 'BusinessTycoonBot', bot: true, seat: SEATS[2].id, persona: 'type-aggressive', level: DEFAULT_LEVEL },
      { name: 'CityPlannerBot', bot: true, seat: SEATS[3].id, persona: 'balanced-steady', level: DEFAULT_LEVEL },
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
            ${p.bot ? botOptionsHtml(p, k) : ''}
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
        <p class="note">${isMobile ? 'Players take turns on this device. Tap a square to see its card; play with the buttons on the card or in the panel.' : 'Players take turns at this screen. Click the board or the buttons on the right to play.'}<button class="credits-btn" title="Who made the 3D models and other parts of the game">Credits</button></p>
      </section>
      <section class="online-entry"><h2>Online with friends</h2>
        <div class="row-actions">
          <button class="host-online">Host a game</button>
          <button class="join-online">Join with a code</button>
          <span class="grow"></span>
        </div>
        <p class="note">One ${isMobile ? 'device' : 'PC'} hosts and runs the game; friends join with a 6-digit code.</p>
      </section>
    </div>`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// A bot's personality and difficulty, under its name on the setup screen.
function botOptionsHtml(p, k) {
  const pz = personaById(p.persona);
  const group = (focus, label) => `<optgroup label="${label}">${PERSONAS.filter((x) => x.focus === focus).map((x) => `
    <option value="${x.id}" ${p.persona === x.id ? 'selected' : ''} title="${esc(x.blurb)}">${esc(x.name)} · ${esc(cap(x.style))}</option>`).join('')}</optgroup>`;
  return `<div class="bot-opts">
      <select class="persona" aria-label="Player ${k + 1} bot personality">
        <option value="${RANDOM_PERSONA}" ${pz ? '' : 'selected'}>Random personality</option>
        ${group('district', 'District control')}${group('type', 'Type control')}${group('balanced', 'Balanced')}
      </select>
      <select class="level" aria-label="Player ${k + 1} bot difficulty">
        ${LEVELS.map((l) => `<option value="${l.id}" ${(p.level ?? DEFAULT_LEVEL) === l.id ? 'selected' : ''} title="${esc(l.hint)}">${esc(l.name)}</option>`).join('')}
      </select>
      <small>${esc(pz ? pz.blurb : 'A personality is picked when the game starts.')}</small>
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
    if (!t || t.closest('.online')) return; // the online screens wire their own buttons
    const row = t.closest('.player-row');
    const k = row ? Number(row.dataset.k) : -1;
    if (t.classList.contains('help')) return openRules(rulesFor());
    if (t.dataset.slot) return continueGame(t.dataset.slot);
    if (t.classList.contains('settings')) return openSettings();
    if (t.classList.contains('history-btn')) return openHistory({ onClose: renderMenu });
    if (t.classList.contains('feedback')) return openFeedback();
    if (t.classList.contains('credits-btn')) return openCredits();
    if (t.classList.contains('quit')) return quitGame();
    if (t.classList.contains('host-online')) return online.hostSetup();
    if (t.classList.contains('join-online')) return online.joinSetup();
    if (t.dataset.mode) { setup.modeId = t.dataset.mode; saveSetup(); return renderMenu(); }
    if (t.dataset.bot != null && row) {
      const p = setup.players[k];
      const bot = t.dataset.bot === '1';
      const colour = SEATS.find((s) => s.id === p.seat)?.name;
      if (bot && !p.bot && /^Player \d+$/.test(p.name)) p.name = personaById(p.persona)?.name ?? `Bot ${colour}`;
      if (!bot && p.bot && isAutoName(p.name)) p.name = `Player ${k + 1}`;
      p.bot = bot;
      p.level ??= DEFAULT_LEVEL;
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
      setup.players.push({ name: `Bot ${s.name}`, bot: true, seat: s.id, persona: RANDOM_PERSONA, level: DEFAULT_LEVEL });
      saveSetup();
      return renderMenu();
    }
    if (t.classList.contains('start')) return newGame();
  });
  menu.addEventListener('change', (e) => {
    const row = e.target.closest?.('.player-row');
    if (!row || !e.target.matches('select.persona, select.level')) return;
    const p = setup.players[Number(row.dataset.k)];
    if (e.target.matches('.level')) p.level = e.target.value;
    else {
      p.persona = e.target.value;
      if (isAutoName(p.name)) p.name = personaById(p.persona)?.name ?? `Bot ${SEATS.find((s) => s.id === p.seat)?.name}`;
    }
    saveSetup();
    renderMenu();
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
  // Random personalities are settled now; bots keep the names their personalities give them.
  const match = Match.create({ players: resolveBots(setup.players), modeId: setup.modeId });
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

let current = null; // { match, view, fx, turnSeat, net (hosting online), client (joined online) }
let stage = null;
let freeCam = null;  // the free camera (src/local/free-camera.js)
let lod = null;      // level of detail for the stage (graphics quality)
let runToken = 0;
let picker = null;   // resolves the human's pick for the current decision
let presenting = false;

function getStage() {
  if (!stage) {
    stage = new Stage($('#stage'), { panelOffsets: false, maxPixelRatio: 2 });
    stage.sfx = sfx;
    attachStage(stage); // display settings: render resolution, FPS limit
    lod = createLod(stage, getSettings().graphicsQuality);
    wireFreeCamera();
    wireBoardMouse();
  }
  return stage;
}

// "Building the city…" over the stage while models load and are pre-cached. Shown only if that
// takes longer than a blink. Returns a function that hides it.
function showLoading() {
  const el = $('#loading');
  const bar = el.querySelector('i');
  const tick = () => {
    const p = modelProgress();
    bar.style.width = `${p.total ? Math.round((p.done / p.total) * 90) : 0}%`; // the last 10%: the GPU step
  };
  tick();
  const timer = setInterval(tick, 100);
  const show = setTimeout(() => { el.hidden = false; }, 150);
  return () => { clearInterval(timer); clearTimeout(show); bar.style.width = '100%'; el.hidden = true; };
}

// net: hosting online (OnlineHost). client: joined someone's game (OnlineClient; match is its copy).
// bench: the graphics benchmark (bots only, nothing saved or recorded), see benchLoop().
async function play(match, { net = null, client = null, bench = false } = {}) {
  const token = ++runToken;
  if (current) quitView();
  document.body.classList.add('playing');
  music.play('game');
  $('#menu').hidden = true;
  $('#game').hidden = false;
  $('#winner').hidden = true;
  const st = getStage();
  freeCam.reset();
  $('#btn-camera').hidden = bench; // the benchmark moves the camera itself
  st.resize();
  const seats = match.players.map((p) => ({ id: p.seat, name: p.name, color: p.color }));
  // Loading screen: the models are read (usually already done on the menu, see prefetchModels),
  // then pre-cached on the graphics card so nothing new freezes the game mid-match.
  const stopLoading = showLoading();
  // The 3D models (bots, apartments, vehicles); null → the built-in shapes.
  const models = await loadModels(st);
  const lifeLib = await models?.life?.() ?? null; // (null in the mobile version)
  if (token !== runToken) return stopLoading();
  models?.setAmbient(ambientOn(), st);
  // skyline: the renderer's box towers, only without the models. Mobile version: info cards can be closed.
  const view = createRenderer(st, { seats, networks: false, models, skyline: !models && !isMobile, closableCards: isMobile });
  // Created before the intro so its light is part of the first shader compile (no stutter later).
  const fx = createBoardFx(st);
  await models?.warmUp?.(lifeLib, getSettings().graphicsQuality);
  stopLoading();
  if (token !== runToken) return;
  // watch: the player chose to watch the bots play the rest out instead of simulating it.
  current = { match, view, fx, nets: null, com: null, sky: null, card: null, models, turnSeat: null, watch: false, net, client, bench };
  if (isMobile) current.card = squareCardFor(view);
  // Debug mode: the bots' decision log. Only where the bots run (not on a joined player's PC).
  botLog.follow(client ? null : match);
  $('#btn-save').hidden = !!(net || client || bench);   // online games aren't saved
  $('#btn-speed').hidden = !!(client || bench);         // the host's PC plays the bots
  if (net) wireHostEvents(token);
  // Streamer Mode: alerts and the "Who wins?" prediction for games that run on this PC.
  if (!client && !bench) streamerMatchStarted(match);
  logLines = [];
  if (net) addLog(`Online game · code ${net.code.slice(0, 3)} ${net.code.slice(3)}`, 'city');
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
  current.nets.setVehicles(getSettings().networkTraffic);
  current.nets.setSpeed(getSettings().trafficSpeed);
  current.nets.sync(match.game);
  // Commercial buildings in the inner ring (rule "commercial").
  current.com = createCommercialView(st, { colors: seats.map((p) => p.color), models });
  current.com.sync(match.game);
  // The plaza city, growing with the city (models only).
  if (models) {
    showCity(cityOn());
    // Street life (traffic, set pieces, street furniture): loaded and pre-cached with the rest above.
    if (lifeLib) {
      current.life = createCityLife(st, { lib: lifeLib });
      current.life.setDetail(lod.detailFor);
      current.life.setDensity(STREET_DENSITY[getSettings().graphicsQuality]);
      current.life.setAnimated(getSettings().boardFx);
      current.life.setSpeed(getSettings().trafficSpeed);
      current.life.sync(match.game);
    }
  }
  if (bench) benchLoop(token);
  else if (client) clientLoop(token);
  else loop(token);
}

// The plaza city can be switched off in the mobile version (Settings → Graphics → City).
const cityOn = () => !isMobile || getSettings().city;
function showCity(on) {
  if (!current?.nets || !current.models || on === !!current.sky) return; // (nets: the board has been set up)
  if (!on) { current.sky.dispose(); current.sky = null; getStage().invalidate(); return; }
  const { models, match } = current;
  current.sky = createCitySkyline(getStage(), { kit: models.towerKit, landmark: models.landmark, streets: models.streets, megastructure: models.megastructure, colors: match.players.map((p) => p.color) });
  current.sky.setAnimated(getSettings().boardFx);
  current.sky.sync(match.game);
}

// Pawns breathing and drones hovering while nothing else moves: decoration, so not on mobile.
const ambientOn = () => getSettings().boardFx && !isMobile;

// Mobile version: tapping a square opens its stat card, with buttons for what can be done with it now.
function squareCardFor(view) {
  const live = () => current && picker && !presenting;
  return createSquareCard({
    stageEl: $('#stage'),
    html: (sq) => view.cardHtml(sq, current.match.game),
    corner: (sq) => rulebook({ ...current.match.game.rules, touch: true }).square(sq),
    actions: (sq) => (live() ? current.match.optionsForSquare(sq, picker.decision).map((o) => ({ index: o.index, label: current.match.text(o.label) })) : []),
    onAction: (index) => pick(index),
  });
}

// ── Benchmark (Settings → Graphics) ──
// Six bots play a late game at fast speed for BENCH.seconds while the camera circles the city;
// every frame the stage draws is timed. Nothing is saved, recorded or sent to Streamer Mode. The
// result goes to the results file (desktop app) and the settings window opens on it.

function runBenchmark() {
  if (current?.net || current?.client) return;
  autosaveNow(); // a game in progress can be continued from the menu afterwards
  play(benchmarkMatch(), { bench: true });
}

setBenchmarkRunner({
  run: runBenchmark,
  blocked: () => (current?.net || current?.client ? 'Not during an online game.' : current?.bench ? 'The benchmark is running.' : null),
});

// The camera circles the board, once every `ms`, until stopped() (in one-second steps). It also
// keeps the stage drawing every frame, whatever else moves.
function orbitCamera(st, ms, stopped) {
  const axis = new THREE.Vector3(0, 1, 0);
  const pos = st.camera.position.clone();
  const target = st.target.clone();
  const look = new THREE.Vector3();
  const t0 = performance.now();
  const place = () => {
    const a = ((performance.now() - t0) / ms) * Math.PI * 2;
    st.camera.position.copy(pos).applyAxisAngle(axis, a);
    st.camera.lookAt(look.copy(target).applyAxisAngle(axis, a));
  };
  const step = () => {
    if (stopped()) return;
    st.animate(1000, place, (k) => k).then(step);
  };
  step();
}

function benchOverlay(onStop) {
  const el = document.createElement('div');
  el.id = 'bench-overlay';
  el.className = 'ui-scaled';
  el.innerHTML = '<b>Benchmark</b><span class="left"></span><span class="bar"><i></i></span><button title="Stop the benchmark (Esc)">Stop</button>';
  el.querySelector('button').onclick = onStop;
  document.body.append(el);
  return {
    set(text, part) {
      el.querySelector('.left').textContent = text;
      el.querySelector('i').style.width = `${Math.round(part * 100)}%`;
    },
    remove: () => el.remove(),
  };
}

async function benchSystem() {
  const info = (await window.megacityDesktop?.benchmark?.system?.().catch(() => null)) ?? (android ? JSON.parse(android.system()) : null) ?? {
    cores: navigator.hardwareConcurrency, ramGb: navigator.deviceMemory, os: navigator.userAgentData?.platform ?? '',
  };
  try {
    const gl = stage.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    info.gpuRenderer = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    info.gpuVendor = gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR);
  } catch { /* no WebGL info */ }
  return anonymousSystem(info);
}

async function benchLoop(token) {
  const { view } = current;
  const start = current.match.save(); // played again from here if the game ends early
  const minWarmMs = BENCH.warmupSeconds * 1000;
  const maxWarmMs = BENCH.maxWarmupSeconds * 1000;
  const runMs = BENCH.seconds * 1000;
  const t0 = performance.now();
  const warmTimes = []; // frames of the warm-up: it ends once they have settled
  const times = [];
  let measuring = false;
  let measureFrom = 0;
  let done = false;
  const stopFrames = onStageFrame((now) => { (measuring ? times : warmTimes).push(now); });
  const overlay = benchOverlay(() => toMenu());
  const timers = [
    setInterval(() => {
      if (cancelled()) return overlay.remove(); // at once: the move being shown may take a moment to end
      const now = performance.now();
      const ms = now - t0;
      if (!measuring && !done && ms >= minWarmMs && (ms >= maxWarmMs || settled(warmTimes, now))) {
        measuring = true;
        measureFrom = now;
        timers.push(setTimeout(() => { measuring = false; done = true; }, runMs));
      }
      overlay.set(measuring ? `${Math.max(0, Math.ceil((runMs - (now - measureFrom)) / 1000))} s left` : 'Getting ready…',
        measuring ? Math.min(1, (now - measureFrom) / runMs) : 0);
    }, 100),
  ];
  overlay.set('Getting ready…', 0);
  const cancelled = () => token !== runToken;
  // Warm-up: the far-away versions of every model in the city are made now (they would
  // otherwise be made the first time each is seen), and the camera starts circling.
  lod?.prepare();
  orbitCamera(stage, runMs, () => cancelled() || done);
  const sync = (game) => { current.nets.sync(game); current.com?.sync(game); current.sky?.sync(game); current.life?.sync(game); };
  try {
    while (!done && !cancelled()) {
      let { match } = current;
      const d = match.decision();
      if (!d) {
        // The game ended before the time was up: the same game again from the start.
        current.match = match = Match.resume(start);
        botLog.follow(match);
        current.turnSeat = null;
        try { await view.present([], match.game); } catch (err) { console.error('[present]', err); }
        if (cancelled()) break;
        sync(match.game);
        continue;
      }
      turnStartFx();
      view.showDecision(d, match.game);
      renderPlayers();
      renderDecision(d);
      const who = match.controllerOf(d);
      await wait(who === 'city' ? SPEEDS.fast.city : SPEEDS.fast.bot);
      if (done || cancelled()) break;
      const index = who === 'bot' ? match.botMove(d).index : match.autoChoice(d);
      view.clearDecision?.();
      let result;
      try { result = match.choose(index); } catch (err) { console.warn(err); continue; }
      for (const line of result.log) addLog(match.text(line));
      presenting = true;
      renderDecision(d, { busy: true });
      renderPlayers();
      try { await view.present(result.events, match.game); } catch (err) { console.error('[present]', err); }
      presenting = false;
      if (cancelled()) break;
      sync(match.game);
    }
    while (!done && !cancelled()) await wait(100);
  } finally {
    stopFrames();
    timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    overlay.remove();
  }
  if (cancelled()) return;
  const s = getSettings();
  const size = stage.renderer.getDrawingBufferSize(new THREE.Vector2());
  const result = makeResult({
    stats: frameStats(times),
    settings: { quality: s.graphicsQuality, fpsCap: s.fpsCap, windowMode: isMobile ? `mobile, city ${s.city ? 'on' : 'off'}` : s.windowMode, boardFx: s.boardFx, networkTraffic: s.networkTraffic },
    render: { width: size.x, height: size.y },
    system: await benchSystem(),
    gameVersion,
  });
  await recordResult(result);
  if (token !== runToken) return;
  toMenu();
  openSettings('graphics');
  document.querySelector('#settings .settings-bench')?.scrollIntoView({ block: 'start' });
}

// Hosting: joined players come and go (the side panel shows who is away), and the server
// connection can drop (the game goes on with bots in their seats).
function wireHostEvents(token) {
  const { net } = current;
  const offs = [
    net.on('change', () => { if (token === runToken) renderPlayers(); }),
    net.on('closed', ({ reason }) => {
      if (token !== runToken) return;
      toast(`Lost the connection to the server (${reason}). Bots play for your friends.`);
      addLog('The online game lost its connection: bots play the joined seats.', 'city');
      renderPlayers();
    }),
  ];
  current.offNet = () => offs.forEach((off) => off());
}

// Is seat g played at this PC? (Hot-seat: every human. Hosting: not the joined players.
// Joined: only our own seat.)
function isLocal(g) {
  if (!current || g == null) return false;
  if (current.client) return g === current.client.seat;
  if (current.net) return !current.net.isRemote(g);
  return true;
}

async function loop(token) {
  const { view } = current;
  let { match } = current;
  for (;;) {
    if (!current.net) await whenRulesClosed(); // the game waits while the rules are open (not online)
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
    if (who === 'human' && current.net?.isRemote(match.deciderOf(d))) {
      // A joined player decides: the host checks their pick (or a bot picks if they drop out).
      index = await current.net.waitForPick(d);
    } else if (who === 'human') {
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
      if (!current?.net) await whenRulesClosed();
      index = who === 'bot' ? match.botMove(d).index : match.autoChoice(d);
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
    current.com?.sync(match.game);
    current.sky?.sync(match.game);
    current.life?.sync(match.game);
    if (!current.net && result.events.some((e) => e.type === 'round')) saves.put('auto', match.save());
  }
}

// A joined player's game screen: shows each move the host sends, and sends this player's picks.
// The host checks every pick; a 'nope' (out of date, not allowed) just asks again.
async function clientLoop(token) {
  const { client, view } = current;
  let shownOver = false;
  for (;;) {
    if (token !== runToken) return;
    const match = (current.match = client.match);
    const d = match?.decision();
    if (d) {
      turnStartFx();
      view.showDecision(d, match.game);
      renderPlayers();
      renderDecision(d);
      const g = match.deciderOf(d);
      if (match.controllerOf(d) === 'human' && g === client.seat && !client.pending) {
        const send = (i) => { picker = null; closePopup(); view.clearDecision?.(); client.pick(i); renderDecision(d, { busy: true }); };
        const enabled = match.enabledOptions(d);
        const squares = match.clickableSquares(d);
        if (enabled.length === 1 && !d.options.some((o) => o.hidden) && d.kind !== 'roll' && d.kind !== 'tradeAnswer' && squares.size <= 1) {
          const moves = match.moves;
          setTimeout(() => { if (token === runToken && client.match?.moves === moves && !client.pending) send(enabled[0]); }, SPEEDS[speed].auto + 500);
        } else {
          picker = { resolve: send, decision: d };
        }
      }
    } else if (match && !shownOver) {
      shownOver = true;
      finish(token);
    }
    const msg = await client.next();
    picker = null;
    if (token !== runToken) return;
    if (msg.t === 'closed') {
      toast(msg.reason === 'kicked' ? 'The host removed you from the game.' : msg.reason === 'host left' ? 'The host closed the game.' : msg.reason === 'left' ? '' : `Disconnected: ${msg.reason}.`);
      return toMenu();
    }
    if (msg.t === 'lobby') return toLobby();
    if (msg.t === 'nope') { toast(msg.reason); continue; }
    const m = client.match;
    if (msg.t === 'start') { shownOver = false; current.turnSeat = null; }
    if (msg.t === 'sync' && msg.note) addLog(msg.note, 'city');
    for (const line of msg.log ?? []) addLog(m.text(line));
    presenting = true;
    if (d) renderDecision(d, { busy: true });
    renderPlayers();
    try { await view.present(msg.events ?? [], m.game); } catch (err) { console.error('[present]', err); }
    presenting = false;
    if (token !== runToken) return;
    current.nets.sync(m.game);
    current.com?.sync(m.game);
    current.sky?.sync(m.game);
    current.life?.sync(m.game);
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
  current.net?.setQuiet(true); // joined players get the result, not thousands of moves
  streamerQuiet(true);          // and the stream gets the winner, not every simulated move
  const how = await simulateRest(match, { cancelled: () => token !== runToken, humansPlayed, onSlice: renderPlayers });
  streamerQuiet(false);
  if (token !== runToken || how === 'cancelled') return;
  if (how === 'watch') {
    // Watch from where only bots were left: the same game (same dice), played out on the board.
    current.watch = true;
    current.match = match = Match.resume(before);
    botLog.follow(match);
    current.net?.attach(match);
    streamerFollow(match);
  }
  const rounds = match.state.round - from;
  const note = how === 'watch'
    ? 'Only bots are left: watching them play it out.'
    : `Only bots were left: the rest was simulated (${rounds} round${rounds === 1 ? '' : 's'}).`;
  addLog(note, 'city');
  current.net?.setQuiet(false, note);
  current.turnSeat = null;
  presenting = true;
  try { await view.present([], match.game); } catch (err) { console.error('[present]', err); } // sync only
  presenting = false;
  if (token !== runToken) return;
  current.nets.sync(match.game);
  current.com?.sync(match.game);
  current.sky?.sync(match.game);
  current.life?.sync(match.game);
  renderPlayers();
  if (match.decision() && !current.net) saves.put('auto', match.save());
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
  if (!current.net && !current.client) saves.remove('auto');
  // Match history: keep this game (local only, last 10) unless recording is turned off.
  let recorded = null;
  try {
    const entry = match.history?.finish();
    if (entry && history.add(entry)) recorded = entry.id;
  } catch (err) { console.warn('[history]', err); }
  if (!current.client) streamerMatchEnded(match);
  const res = match.results();
  const w = $('#winner');
  w.innerHTML = `<div class="menu-card win">
    <h2>${esc(res[0].name)} wins!</h2>
    <ol>${res.map((r) => `<li><i style="--c:${esc(r.color)}"></i><b>${esc(r.name)}</b><span>${esc(r.line)}</span></li>`).join('')}</ol>
    <div class="row-actions">${recorded ? '<button class="history-btn" title="Cash flow, net worth and highlights of this game">Analyze this game</button>' : ''}${winnerButtons()}</div>
    ${current.client ? '<p class="note">The host can start another game: you stay in their lobby.</p>' : ''}
  </div>`;
  w.hidden = false;
  sfx.play('win');
  if (current.net) {
    $('.again', w).onclick = () => toLobby();
    $('.to-menu', w).onclick = () => toMenu();
  } else if (current.client) {
    $('.to-menu', w).onclick = () => toMenu();
  } else {
    $('.again', w).onclick = () => { w.hidden = true; play(Match.create({ players: match.players, modeId: match.modeId })); };
    $('.to-menu', w).onclick = () => toMenu();
  }
  if (recorded) $('.history-btn', w).onclick = () => openHistory({ id: recorded });
}

function winnerButtons() {
  if (current.net) return '<button class="again primary" title="Everyone goes back to the lobby; start another game from there">Back to the lobby</button><button class="to-menu">Close the online game</button>';
  if (current.client) return '<button class="to-menu">Leave the game</button>';
  return '<button class="again primary">Play again</button><button class="to-menu">Main menu</button>';
}

function quitView() {
  streamerMatchLeft(); // left before the end: refunds the prediction (nothing once it ended)
  closePopup();
  hideSimulation();
  if (picker) picker = null;
  current?.card?.dispose();
  try { current?.fx.dispose(); } catch (err) { console.warn(err); }
  try { current?.nets?.dispose(); } catch (err) { console.warn(err); }
  try { current?.com?.dispose(); } catch (err) { console.warn(err); }
  try { current?.sky?.dispose(); } catch (err) { console.warn(err); }
  try { current?.life?.dispose(); } catch (err) { console.warn(err); }
  try { current?.view.dispose(); } catch (err) { console.warn(err); }
  document.querySelectorAll('.mc-card').forEach((el) => el.remove());
  current?.offNet?.();
  botLog.follow(null);
  current = null;
}

// Leaves the game screen. Online: closes a hosted game for everyone, or leaves a joined one.
function toMenu() {
  runToken++;
  const { net, client } = current ?? {};
  quitView();
  net?.close();
  client?.leave();
  online.forget();
  document.body.classList.remove('playing');
  music.play('menu');
  $('#game').hidden = true;
  $('#winner').hidden = true;
  $('#menu').hidden = false;
  renderMenu();
}

// Online, after a game (or when the host ends it): everyone back in the host's lobby.
function toLobby() {
  runToken++;
  const { net, client } = current ?? {};
  quitView();
  document.body.classList.remove('playing');
  music.play('menu');
  $('#game').hidden = true;
  $('#winner').hidden = true;
  if (net) { net.endGame(); online.hostLobby(net); }
  else if (client) online.clientLobby(client);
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
  const { net, client } = current;
  $('#players').innerHTML = match.players.map((p, g) => {
    const out = s.players[g].out;
    // Online: who joined, who is away (a bot plays for them), and the host's Kick button.
    const remote = net?.isRemote(g);
    const tag = remote && p.bot ? '<em>away · bot plays</em>'
      : p.bot ? '<em>bot</em>'
      : client && g === client.seat ? '<em>you</em>'
      : remote || (client && g !== client.seat) ? '<em>online</em>' : '';
    const kick = remote ? `<button class="kick" data-g="${g}" title="Remove ${esc(p.name)} from the game (a bot takes the seat)">Kick</button>` : '';
    return `<li class="${g === active ? 'active' : ''} ${out ? 'out' : ''}" style="--c:${esc(p.color)}">
      <div class="top"><i></i><b>${esc(p.name)}</b>${tag}${kick}</div>
      <div class="sub"><span>${esc(match.status(g))}</span><small>${out ? '' : `net worth ${match.netWorth(g).toLocaleString('en-US')}`}</small></div>
    </li>`;
  }).join('');
}

function renderDecision(d, { busy = false } = {}) {
  const box = $('#decision');
  // After the caller has set (or cleared) the picker for this decision.
  if (current?.card) queueMicrotask(() => current?.card?.refresh());
  if (!current || !d) { box.innerHTML = ''; $('#choice').hidden = true; return; }
  const { match } = current;
  const who = match.controllerOf(d);
  const g = match.deciderOf(d);
  const p = g != null ? match.players[g] : null;
  const mine = who === 'human' && isLocal(g) && !busy;
  const squares = match.clickableSquares(d);
  let n = 0;
  const buttons = d.options.map((o, i) => {
    if (o.hidden) return '';
    n++;
    const key = n <= 9 ? `<kbd>${n}</kbd>` : '';
    const label = match.text(o.label);
    // Lying down, a phone's button shows only the name (app.css) and a tap opens the rest, also for
    // what can't be chosen now. The build menu's entries are short, and most only open the next list.
    const more = isMobile && mine && d.kind !== 'build' ? splitChoice(label) : null;
    // The board's number badge, on phones too in the commercial list: a permit's number is on several squares.
    const num = isMobile && d.kind === 'pickCom' && match.clickableSquares({ ...d, options: [o] }).size ? `<kbd class="num">${i + 1}</kbd> ` : '';
    if (more) return `<button class="opt more ${o.disabled ? 'off' : ''}" data-i="${i}"><span class="full">${num}${esc(label)}</span><span class="name">${num}${esc(more.name)}</span></button>`;
    return `<button class="opt" data-i="${i}" ${o.disabled || !mine ? 'disabled' : ''}>${key}<span>${esc(label)}</span></button>`;
  }).join('');
  let hint = '';
  if (mine) {
    if (d.kind === 'roll') hint = 'Click Roll or press Space.';
    else if (d.kind === 'build') hint = squares.size ? 'Click one of your squares to build on it or sell it, or pick an action.' : 'Pick an action, or End turn.';
    else if (squares.size) hint = 'Click a highlighted square on the board, or a button.';
    if (d.kind === 'tradeAnswer') hint = `${p?.name ?? 'Player'}, ${isMobile ? 'your turn to answer' : 'take the mouse'}: accept or decline the offer.`;
    else if (isMobile && d.kind === 'roll') hint = '';
    else if (isMobile && d.kind === 'build') hint = squares.size ? 'Tap one of your squares, or pick an action.' : 'Pick an action, or End turn.';
    else if (isMobile && squares.size) hint = 'Tap a highlighted square, or a button.';
  } else if (who === 'human' && !busy) hint = `Waiting for ${p?.name ?? 'a player'}…`;
  else if (who === 'bot') hint = `${p?.name ?? 'A bot'} is thinking…`;
  else if (who === 'city') hint = 'The city decides…';
  const skip = current.watch && match.onlyBotsLeft() ? '<button class="skip-sim" title="Simulate the rest of the match and show the results">Skip to the results</button>' : '';
  box.style.setProperty('--c', p?.color ?? '#e879f9');
  // Re-drawing the same decision (e.g. busy while it plays out) keeps the list where it was scrolled.
  const prev = box.querySelector('.opts');
  const keep = prev && box.dataset.prompt === d.prompt ? prev.scrollTop : 0;
  if (box.dataset.prompt !== d.prompt) $('#choice').hidden = true; // another decision (online, the host moves on)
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
    if (!b || b.disabled) return;
    if (b.classList.contains('more') && lyingDown.matches) openChoice(Number(b.dataset.i));
    else pick(Number(b.dataset.i));
  });
  $('#choice').addEventListener('click', (e) => {
    const ok = e.target.closest('button.ok');
    if (!ok && !e.target.closest('button.x-close') && e.target !== e.currentTarget) return;
    const i = Number($('#choice').dataset.i);
    closePopup();
    if (ok) pick(i);
  });
  $('#btn-settings').onclick = () => openSettings();
  $('#btn-rules').onclick = () => openRules({ modeId: current?.match.modeId });
  $('#btn-save').onclick = () => {
    if (!current) return;
    saves.put('manual', current.match.save());
    toast('Game saved. Continue it from the main menu.');
  };
  $('#players').addEventListener('click', (e) => {
    const b = e.target.closest('button.kick');
    if (!b || !current?.net) return;
    const g = Number(b.dataset.g);
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sure?'; return; }
    const name = current.match.players[g]?.name ?? 'The player';
    current.net.kick(current.net.lobbyIdOf(g));
    toast(`${name} was removed. A bot plays their seat.`);
    renderPlayers();
  });
  let menuArmed = 0;
  $('#btn-menu').onclick = () => {
    if (current?.net || current?.client) {
      // Online: leaving ends the game for everyone (host) or hands the seat to a bot (joined).
      if (Date.now() - menuArmed > 3000) {
        menuArmed = Date.now();
        toast(current.net ? 'Click Menu again to close the online game for everyone.' : 'Click Menu again to leave (a bot plays your seat until you rejoin).');
        return;
      }
      return toMenu();
    }
    if (current && !current.bench && current.match.decision()) saves.put('auto', current.match.save());
    toMenu();
  };
  const sp = $('#btn-speed');
  const label = () => { sp.textContent = speed === 'fast' ? 'Fast bots' : 'Slow bots'; };
  label();
  sp.onclick = () => { speed = speed === 'fast' ? 'normal' : 'fast'; store.set(SPEED_KEY, speed); label(); };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F1') { e.preventDefault(); toggleRules(rulesFor()); }
    if (e.key === 'Escape' && current?.bench) { e.preventDefault(); toMenu(); } // stops the benchmark
  });
  window.addEventListener('keydown', (e) => {
    if (!current || !picker || rulesOpen() || e.target.closest?.('input, textarea')) return;
    if (e.key === 'Escape') return closePopup();
    if (!$('#choice').hidden) return; // its buttons take Enter and Space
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

// Screen point (client px) of a square's centre.
function screenOf(sq) {
  const pts = polys[sq];
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const v = new THREE.Vector3(c[0], BOARD_TOP, c[1]).project(stage.camera);
  const r = stage.renderer.domElement.getBoundingClientRect();
  return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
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
    <small>${who ? `Owner: <span style="color:${esc(who.color)}">${esc(who.name)}</span>` : 'Unowned'}</small>${s.com?.[sq] ? `
    <small>${esc(COM_NAMES[q.type][s.com[sq] - 1])} · ${current.match.game.comActive?.(sq) ? 'working' : 'idle'}</small>` : ''}`;
}

function wireFreeCamera() {
  const button = $('#btn-camera');
  const how = isMobile ? 'Swipe to turn the board, pinch to zoom.' : 'Drag or hold Q / E to turn, mouse wheel to zoom.';
  let told = false;
  freeCam = createFreeCamera(stage, {
    button,
    slop: isMobile ? 14 : 8,
    blocked: () => rulesOpen() || settingsOpen() || $('#game').hidden || !!document.querySelector('#credits:not([hidden]), #history:not([hidden])'),
    onMove: () => { $('#tip').hidden = true; }, // it names the square that was under the mouse
  });
  button.title = `Free camera: ${how}`;
  button.onclick = () => {
    freeCam.set(!freeCam.active);
    button.blur(); // Space and Enter keep rolling the dice
    if (freeCam.active && !told) { told = true; toast(`Free camera: ${how}`); }
  };
}

function wireBoardMouse() {
  const el = stage.renderer.domElement;
  const tip = $('#tip');
  let down = null;
  el.addEventListener('pointermove', (e) => {
    if (!current || isMobile || freeCam.dragging) return; // no hovering with a finger: the stat card shows it all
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
    if (freeCam.used) return; // turned or zoomed the free camera
    if (isMobile) { if (moved <= 14) tapBoard(e.clientX, e.clientY); return; }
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

// Mobile version: a tap opens the square's stat card, also while others play; what can be done with
// the square is a button on the card, so a stray tap never buys or sells anything. A number badge
// floating over a square counts as that square; one that has none (a district permit) is picked.
function tapBoard(x, y) {
  if (!current?.card) return;
  let sq = -1;
  const badge = picker && !presenting ? stage.pickTap(x, y, 0) : -1;
  if (badge !== -1) {
    const d = picker.decision;
    // Several squares can share a number (a commercial permit): the one nearest the tap.
    const away = (i) => { const p = screenOf(i); return Math.hypot(p.x - x, p.y - y); };
    sq = [...current.match.clickableSquares(d)].filter((i) => current.match.optionsForSquare(i, d).some((o) => o.index === badge))
      .sort((a, b) => away(a) - away(b))[0] ?? -1;
    if (sq === -1) { pick(badge); return; }
  }
  if (sq === -1) sq = squareAt(x, y);
  if (sq === -1 || sq === current.card.sq) current.card.close();
  else current.card.open(sq);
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

function closePopup() { $('#popup').hidden = true; $('#choice').hidden = true; }

// Mobile version, lying down: a choice's full description in the middle of the screen. Only OK chooses it.
const lyingDown = window.matchMedia('(orientation: landscape)');
function openChoice(index) {
  if (!picker || presenting) return;
  const { match } = current;
  const d = picker.decision;
  const { name, detail } = splitChoice(match.text(d.options[index].label));
  const can = match.canChoose(index, d);
  const el = $('#choice');
  el.dataset.i = index;
  el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${esc(name)}">
    <p class="ask">${esc(match.text(d.prompt))}</p><h3>${esc(name)}</h3><p>${esc(detail)}</p>
    ${can ? '' : '<p class="no">You can\'t choose this right now.</p>'}
    <div class="acts"><button class="x-close">Close</button><button class="ok" ${can ? '' : 'disabled'}>OK</button></div></div>`;
  el.hidden = false;
}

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
  if (current && !current.bench && !current.net && !current.client && current.match.decision()) saves.put('auto', current.match.save());
}
window.addEventListener('megacity:before-reload', autosaveNow);
window.addEventListener('megacity:before-quit', autosaveNow);
window.addEventListener('beforeunload', autosaveNow);
if (isMobile) {
  // Leaving the app (home button, another app, screen off) may be the last the game hears: Android
  // can end it without another word. Save now, and go quiet until it is back.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) autosaveNow();
    if (document.hidden && current?.bench) { toMenu(); toast('Benchmark stopped: the game was in the background.'); } // nothing is drawn meanwhile
    music.suspended = document.hidden;
  });
}
// Android's back button: closes whatever is on top, then leaves the game for the menu. Returns
// false when there is nothing left to close, and the app goes to the background (MainActivity.java).
window.megacityBack = () => {
  const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  if (rulesOpen()) closeRules();
  else if (settingsOpen()) closeSettings();
  else if (document.querySelector('#credits:not([hidden]), #history:not([hidden])')) esc();
  else if (!$('#popup').hidden || !$('#choice').hidden) closePopup();
  else if (current?.card && current.card.sq !== -1) current.card.close();
  else if (current) $('#btn-menu').click();
  else if ($('#menu .online')) $('#menu .online [class*="back"], #menu .online [class*="leave"]')?.click();
  else return false;
  return true;
};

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
  current?.nets?.setVehicles(st.settings.networkTraffic);
  showCity(cityOn());
  current?.sky?.setAnimated(st.settings.boardFx);
  current?.life?.setAnimated(st.settings.boardFx);
  current?.models?.setAmbient(ambientOn());
  current?.nets?.setSpeed(st.settings.trafficSpeed);
  current?.life?.setSpeed(st.settings.trafficSpeed);
  lod?.setQuality(st.settings.graphicsQuality);
  current?.life?.setDensity(STREET_DENSITY[st.settings.graphicsQuality]);
  if (!st.settings.boardFx) current?.fx?.cancel(); // drops the rail colour of the turn in progress
  botLog.setVisible(st.settings.debugMode);
});
window.addEventListener('megacity:sound-preview', () => sfx.play('coin'));

// Online play: the lobby screens live on the menu; the game screen takes over at the start.
// Players' versions may differ from the host's only in the last number (src/net/version.js).
const gameVersion = String(android?.version() ?? (await window.megacityDesktop?.version?.().catch(() => null)) ?? manifest.version);
const online = createOnlineScreens({
  el: $('#menu'),
  version: gameVersion,
  toast,
  onHostStart: (net, match) => play(match, { net }),
  onClientStart: async (client) => {
    const first = await client.next(); // 'start': the client's copy of the game exists now
    if (first.t !== 'start') { toast('The game could not start.'); return toMenu(); }
    play(client.match, { client });
  },
  onExit: () => renderMenu(),
});

await mountSettings({ button: false }); // loads and applies display settings; F10, Alt+Enter
botLog.setVisible(getSettings().debugMode);
applySound(getSettings());
wireMenu();
wirePanel();
renderMenu();
music.play('menu');
prefetchModels(); // reads the model files while the menu is up, so a match starts sooner
// Debug/testing handle (e.g. automated browser checks). Not used by the game itself.
window.megacity = {
  get match() { return current?.match ?? null; },
  get stage() { return stage; },
  get freeCamera() { return freeCam; },
  get waiting() { return !!picker && !presenting; },
  get music() { return { mode: music.mode, track: music.nowPlaying, time: music.audio?.currentTime ?? 0, volume: music.audio?.volume ?? 0 }; },
  pick,
  squareAt: (x, y) => (stage ? squareAt(x, y) : -1),
  screenOf,
};
