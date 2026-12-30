// Display and audio settings on the game page: the settings window, and applying the settings
// to the 3D stage (render resolution, FPS cap) and to the HTML interface (UI scale).
// Sound and music volume and mute take effect at once (no Apply needed); the game listens with
// onSettingsChange, and gets a 'megacity:sound-preview' event when the slider is let go.
//
// In the desktop app (npm run desktop) settings live in settings.json in the user's app-data
// folder and the app switches window mode and window size. In a plain browser tab they live in
// localStorage, "Fullscreen" uses the browser's fullscreen, and the resolution sets the render
// resolution only (a web page can't size its own window).
//
// Use:
//   import { mountSettings, openSettings, attachStage } from './src/settings/settings.js';
//   await mountSettings();          // loads + applies settings, adds the ⚙ button, F10 / Alt+Enter / F3
//   attachStage(stage);             // once the Three.js Stage exists
//   openSettings();                 // e.g. from a menu button; openSettings('audio') opens that tab
//
// The interface can size itself with the CSS variable --ui-scale (1 = designed for 1080p),
// set on <html>. Elements with the class .ui-scaled are zoomed by it automatically.
// Before a change that reopens the desktop window (to or from Borderless on Windows/Linux),
// window gets a 'megacity:before-reload' event, so a running game can be autosaved; before
// "Quit game" it gets 'megacity:before-quit'.
//
// Desktop app only: an Updates section with Check for updates (desktop/updater.js). A new version
// shows its release notes and offers Update now or Keep playing. Update now downloads it, then
// fires 'megacity:before-quit' (autosave) and restarts into the new version.

import {
  WINDOW_MODES, UI_SCALES, FPS_CAPS, GRAPHICS_QUALITIES, DEFAULT_SETTINGS, TRAFFIC_SPEED, sanitizeSettings,
  resolutionsFor, effectiveResolution, renderPixelRatio, uiScaleFor as pcUiScaleFor, touchUiScaleFor, MOBILE_DEFAULTS, MOBILE_MAX_PIXEL_RATIO,
} from './display.js';
import { isMobile } from '../platform.js';
import { describeUpdate } from './updates.js';
import { hasFeedbackForm, openFeedback } from '../feedback.js';
import { FpsMeter } from './fps-meter.js';
import { benchmarkPaneHtml, benchmarkAction } from '../bench/bench-tab.js';
import { initStreamerMode, onStreamerState } from '../streamer/streamer-mode.js';
import {
  streamerPaneHtml, afterStreamerRender, handleStreamerClick, handleStreamerChange, handleStreamerInput,
  setStreamerRerender, resetStreamerTab,
} from '../streamer/streamer-tab.js';

const STORE_KEY = 'megacity.display.v1';
const REVERT_SECONDS = 15;
const uiScaleFor = isMobile ? touchUiScaleFor : pcUiScaleFor;
const DEFAULTS = isMobile ? MOBILE_DEFAULTS : DEFAULT_SETTINGS;
const desktop = typeof window !== 'undefined' ? window.megacityDesktop ?? null : null;

let state = null; // { settings, screen, resolution, resolutions, platform }
let stage = null;
let root = null;
let listeners = new Set();
let update = null;   // update state from the desktop app, or null (browser, or no updater)
let keptVersion = null; // "Keep playing" was picked for this version
const fps = new FpsMeter();

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ── state (desktop app or browser) ──

function browserScreen() {
  const dpr = window.devicePixelRatio || 1;
  return { width: Math.round(screen.width * dpr), height: Math.round(screen.height * dpr), scaleFactor: dpr };
}

function browserState(settings) {
  const scr = browserScreen();
  // A browser tab can't be borderless; it is windowed or (browser) fullscreen.
  if (settings.windowMode === 'borderless') settings = { ...settings, windowMode: 'fullscreen' };
  const resolutions = Object.fromEntries(WINDOW_MODES.map((m) => [m.id, resolutionsFor(scr, 'fullscreen')]));
  return { settings, screen: scr, resolution: settings.resolution ? effectiveResolution({ ...settings, windowMode: 'fullscreen' }, scr) : null, resolutions, platform: 'browser' };
}

async function load() {
  if (desktop) return desktop.getSettings();
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { /* blocked or corrupt */ }
  const s = sanitizeSettings(raw, DEFAULTS);
  if (!raw) s.windowMode = 'windowed'; // a browser tab starts as it is
  return browserState(s);
}

async function save(settings) {
  if (desktop) return desktop.setSettings(settings);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* full or blocked */ }
  const next = browserState(sanitizeSettings(settings, DEFAULTS));
  if (!isMobile) await browserWindowMode(next.settings.windowMode); // the app is always full screen
  return next;
}

async function browserWindowMode(mode) {
  try {
    if (mode === 'fullscreen' && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (mode === 'windowed' && document.fullscreenElement) await document.exitFullscreen();
  } catch { /* needs a click; the next click on Apply will do it */ }
}

// ── applying ──

function apply() {
  if (!state) return;
  const ui = uiScaleFor(state.settings.uiScale, window.innerWidth, window.innerHeight);
  document.documentElement.style.setProperty('--ui-scale', String(ui));
  document.documentElement.dataset.windowMode = state.settings.windowMode;
  fps.setStage(stage);
  fps.setVisible(state.settings.showFps);
  if (stage) {
    stage.setFpsCap?.(state.settings.fpsCap);
    stage.setPixelRatioRule?.(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? MOBILE_MAX_PIXEL_RATIO : Infinity);
      // Windowed desktop app: the window already is the chosen size, so render it 1:1.
      if (!state.resolution || (desktop && state.settings.windowMode === 'windowed')) return dpr;
      return renderPixelRatio(state.resolution, window.innerWidth, window.innerHeight);
    });
  }
  for (const fn of listeners) fn(state);
}

async function commit(settings) {
  const reopens = desktop && state.platform !== 'darwin' && (settings.windowMode === 'borderless') !== (state.settings.windowMode === 'borderless');
  if (reopens) window.dispatchEvent(new Event('megacity:before-reload'));
  state = await save(settings);
  apply();
}

// ── public API ──

export async function mountSettings({ button = true, hotkeys = true } = {}) {
  if (state) return getSettings();
  ensureStyles();
  state = await load();
  apply();
  window.addEventListener('resize', apply);
  desktop?.onSettingsChanged?.((s) => { state = s; apply(); render(); });
  if (desktop?.updates) {
    update = await desktop.updates.get().catch(() => null);
    desktop.updates.onChange(onUpdate);
  }
  // Streamer Mode (Lumia alerts, Twitch predictions): its own tab, saved by the desktop app.
  await initStreamerMode();
  setStreamerRerender(() => { if (tab === 'streamer') render(); });
  onStreamerState(() => { if (root && tab === 'streamer') render(); });
  if (!desktop) document.addEventListener('fullscreenchange', () => {
    const mode = document.fullscreenElement ? 'fullscreen' : 'windowed';
    if (mode !== state.settings.windowMode) save({ ...state.settings, windowMode: mode }).then((s) => { state = s; apply(); render(); });
  });
  if (button) {
    const b = document.createElement('button');
    b.id = 'settings-button';
    b.className = 'ui-scaled';
    b.title = 'Settings (F10)';
    b.setAttribute('aria-label', 'Settings');
    b.textContent = '⚙';
    b.addEventListener('click', () => openSettings());
    document.body.append(b);
  }
  if (hotkeys) {
    // Capture phase, so these keys (and any key while the settings window is open) never
    // reach the game's own shortcuts.
    window.addEventListener('keydown', (e) => {
      let handled = true;
      if (e.key === 'F10') root ? closeSettings() : openSettings();
      else if (e.key === 'F3') {
        // F3: FPS counter on/off (also in Settings → Display). Saved like the other settings.
        commitInstant('showFps', !state.settings.showFps);
      } else if (e.key === 'F9') {
        // F9: debug mode (the bots' decision log) on/off, also in Settings → Game.
        commitInstant('debugMode', !state.settings.debugMode);
      }
      else if ((e.key === 'Enter' && e.altKey) || e.key === 'F11') {
        // Alt+Enter / F11: fullscreen ⇄ windowed, as in most PC games.
        commit({ ...state.settings, windowMode: state.settings.windowMode === 'windowed' ? 'fullscreen' : 'windowed' }).then(render);
      } else if (e.key === 'Escape' && root) closeSettings();
      else if (root) handled = onTabKeys(e); // the keys never reach the window's own elements
      else handled = false;
      if (handled) e.preventDefault();
      if (handled || root) e.stopImmediatePropagation();
    }, true);
  }
  return getSettings();
}

export function attachStage(s) { stage = s; apply(); }
export function getSettings() { return state ? { ...state.settings } : { ...DEFAULTS }; }
export function onSettingsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const settingsOpen = () => !!root;
export const isDesktopApp = () => !!desktop;
// fn(now, renderMs) for every frame the 3D stage draws (the benchmark). Returns a stop function.
export const onStageFrame = (fn) => fps.onFrame(fn);

// ── settings window ──

let draft = null;
let revert = null; // { previous, deadline, timer }
// The window's tabs. The last one open is opened again (for this session).
const TABS = [
  { id: 'display', name: 'Display' },
  { id: 'graphics', name: 'Graphics' },
  { id: 'audio', name: 'Audio' },
  { id: 'game', name: 'Game' },
  { id: 'streamer', name: 'Streamer Mode' },
].filter((t) => !isMobile || t.id !== 'streamer'); // Streamer Mode is the desktop app's
let tab = 'display';

// tabId: open on that tab ('display', 'graphics', 'audio', 'game', 'streamer'); otherwise the last one used.
export function openSettings(tabId) {
  if (!state) return;
  if (TABS.some((t) => t.id === tabId)) tab = tabId;
  draft = { ...state.settings };
  if (!root) {
    root = document.createElement('div');
    root.id = 'settings';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Settings');
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    document.body.append(root);
  }
  render();
  root.querySelector('.settings-tab.on')?.focus();
}

function showTab(id) {
  if (!root) return;
  tab = id;
  render();
  root.querySelector('.settings-tab.on')?.focus();
}

// Left/Right (or Home/End) move along the tabs when one has focus, as in a tab list;
// Ctrl+Tab and Ctrl+Shift+Tab switch tabs from anywhere in the window.
function onTabKeys(e) {
  const ids = [...root.querySelectorAll('.settings-tab')].map((b) => b.dataset.tab);
  const i = ids.indexOf(tab);
  let next = null;
  if (e.key === 'Tab' && e.ctrlKey) next = ids[(i + (e.shiftKey ? -1 : 1) + ids.length) % ids.length];
  else if (e.target.closest?.('.settings-tab')) {
    if (e.key === 'ArrowRight') next = ids[(i + 1) % ids.length];
    else if (e.key === 'ArrowLeft') next = ids[(i - 1 + ids.length) % ids.length];
    else if (e.key === 'Home') next = ids[0];
    else if (e.key === 'End') next = ids[ids.length - 1];
  }
  if (next == null) return false;
  showTab(next);
  return true;
}

export function closeSettings() {
  if (revert) return; // answer the keep/revert question first
  root?.remove();
  root = null;
  draft = null;
  resetStreamerTab(); // forget a typed (or shown) Lumia key
}

function resolutionOptions() {
  const list = state.resolutions[draft.windowMode] ?? [];
  const cur = desktop ? effectiveResolution(draft, state.screen) : (draft.resolution ? effectiveResolution({ ...draft, windowMode: 'fullscreen' }, state.screen) : null);
  const opts = desktop ? [] : [`<option value="" ${cur ? '' : 'selected'}>Match the window</option>`];
  for (const r of [...list].reverse()) {
    const sel = cur && r.width === cur.width && r.height === cur.height;
    opts.push(`<option value="${r.width}x${r.height}" ${sel ? 'selected' : ''}>${esc(r.label)}  (${esc(r.aspect)})${r.native ? ' · screen' : ''}</option>`);
  }
  return opts.join('');
}

function render() {
  if (!root || !draft) return;
  const modes = desktop ? WINDOW_MODES : WINDOW_MODES.filter((m) => m.id !== 'borderless');
  const modeHint = desktop ? WINDOW_MODES.find((m) => m.id === draft.windowMode)?.hint ?? ''
    : draft.windowMode === 'windowed' ? 'Plays inside the browser tab.' : 'Uses the browser\'s fullscreen. Esc leaves it.';
  const resHint = desktop
    ? (draft.windowMode === 'windowed' ? 'Window size in screen pixels.' : 'Rendered at this resolution, then scaled to fill the screen. Lower is faster.')
    : 'In a browser tab the window size is the browser\'s. This sets the render resolution. Use the desktop app for real window sizes.';
  const changed = JSON.stringify(draft) !== JSON.stringify(state.settings);
  const left = revert ? Math.max(0, Math.ceil((revert.deadline - Date.now()) / 1000)) : 0;
  const tabs = TABS;
  if (!tabs.some((t) => t.id === tab)) tab = tabs[0].id;
  const panes = {
    display: `${isMobile ? '' : `
        <div class="settings-row"><span>Window mode</span>
          <div class="settings-modes" role="radiogroup" aria-label="Window mode">
            ${modes.map((m) => `<button role="radio" aria-checked="${draft.windowMode === m.id}" class="settings-mode${draft.windowMode === m.id ? ' on' : ''}" data-mode="${m.id}">${esc(m.name)}</button>`).join('')}
          </div>
        </div>
        <p class="settings-hint">${esc(modeHint)}</p>
        <label class="settings-row"><span>${desktop && draft.windowMode === 'windowed' ? 'Resolution' : 'Render resolution'}</span>
          <select data-set="resolution">${resolutionOptions()}</select>
        </label>
        <p class="settings-hint">${esc(resHint)}</p>`}
        <label class="settings-row"><span>Interface size</span>
          <select data-set="uiScale">${UI_SCALES.map((v) => `<option value="${v}" ${draft.uiScale === v ? 'selected' : ''}>${v === 'auto' ? `Automatic (${Math.round(uiScaleFor('auto', innerWidth, innerHeight) * 100)}%)` : `${Math.round(v * 100)}%`}</option>`).join('')}</select>
        </label>
`,
    graphics: `
        <label class="settings-row"><span>Frame rate limit</span>
          <select data-set="fpsCap">${FPS_CAPS.map((v) => `<option value="${v}" ${draft.fpsCap === v ? 'selected' : ''}>${v ? `${v} FPS` : 'Unlimited'}</option>`).join('')}</select>
        </label>
        <label class="settings-row"><span>Graphics quality</span>
          <select data-quality="graphicsQuality">${GRAPHICS_QUALITIES.map((q) => `<option value="${q.id}" ${draft.graphicsQuality === q.id ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select>
        </label>
        <p class="settings-hint">${isMobile ? 'How much detail models keep from far away. Lower is easier on the battery.' : esc(GRAPHICS_QUALITIES.find((q) => q.id === draft.graphicsQuality)?.hint ?? '')}</p>
        <label class="settings-row settings-check"><span>FPS counter</span>
          <span><input type="checkbox" data-instant="showFps" ${draft.showFps ? 'checked' : ''}> Show frames per second${isMobile ? '' : ' (F3)'}</span>
        </label>
        ${isMobile ? `<label class="settings-row settings-check"><span>City</span>
          <span><input type="checkbox" data-instant="city" ${draft.city ? 'checked' : ''}> Buildings and streets in the middle of the board</span>
        </label>` : ''}
        <label class="settings-row settings-check"><span>Board animations</span>
          <span><input type="checkbox" data-instant="boardFx" ${draft.boardFx ? 'checked' : ''}> ${isMobile ? 'Turn lights around the board' : "Turn lights, street cars and the city's moving set pieces"}</span>
        </label>
        <label class="settings-row settings-check"><span>Network traffic</span>
          <span><input type="checkbox" data-instant="networkTraffic" ${draft.networkTraffic ? 'checked' : ''}> Trucks, drones, trains and data on the property networks (one per tier)</span>
        </label>
        <p class="settings-hint">Switched off, these aren't drawn at all: ${isMobile ? 'easier on the battery' : 'fewer draw calls on slower PCs'}.</p>
        <label class="settings-row"><span>Traffic speed</span>
          <span class="settings-volume">
            <input type="range" min="${TRAFFIC_SPEED.min}" max="${TRAFFIC_SPEED.max}" step="${TRAFFIC_SPEED.step}" value="${draft.trafficSpeed}" data-traffic="trafficSpeed" aria-label="Traffic speed" ${draft.boardFx || draft.networkTraffic ? '' : 'disabled class="muted"'}>
            <output class="settings-traffic-value">${speedLabel(draft.trafficSpeed)}</output>
          </span>
        </label>
        ${benchmarkPaneHtml()}
`,
    audio: `
        <label class="settings-row"><span>Effects volume</span>
          <span class="settings-volume">
            <input type="range" min="0" max="100" step="1" value="${Math.round(draft.sfxVolume * 100)}" data-audio="sfxVolume" aria-label="Effects volume" ${draft.muted ? 'class="muted"' : ''}>
            <output class="settings-volume-value" data-for="sfxVolume">${Math.round(draft.sfxVolume * 100)}%</output>
          </span>
        </label>
        <label class="settings-row"><span>Music volume</span>
          <span class="settings-volume">
            <input type="range" min="0" max="100" step="1" value="${Math.round(draft.musicVolume * 100)}" data-audio="musicVolume" aria-label="Music volume" ${draft.muted ? 'class="muted"' : ''}>
            <output class="settings-volume-value" data-for="musicVolume">${Math.round(draft.musicVolume * 100)}%</output>
          </span>
        </label>
        <label class="settings-row settings-check"><span>Mute</span>
          <span><input type="checkbox" data-audio="muted" ${draft.muted ? 'checked' : ''}> All sound off</span>
        </label>
`,
    game: `
      ${hasFeedbackForm() ? `
      <section>
        <h3>Feedback</h3>
        <div class="settings-row"><span>Playtesting? Tell us how it went.</span><button data-act="feedback">Send feedback</button></div>
        <p class="settings-hint">Opens a short form in your browser.</p>
      </section>` : ''}
      ${update ? `<section class="settings-updates">${updatesHtml()}</section>` : ''}
      <section>
        <h3>Debug</h3>
        <label class="settings-row settings-check"><span>Debug mode</span>
          <span><input type="checkbox" data-instant="debugMode" ${draft.debugMode ? 'checked' : ''}> Show the bots' decision log during games${isMobile ? '' : ' (F9)'}</span>
        </label>
        <p class="settings-hint">What each bot picks, what it is trying to achieve, and the numbers behind it. Online, only the host sees it.</p>
      </section>${isMobile ? '' : `
      <section>
        <h3>Keys</h3>
        <p class="settings-hint settings-keys">F10 opens settings · Alt+Enter or F11 switches fullscreen · F3 shows the FPS counter · F9 debug mode · F1 opens the rules · Q and E turn the free camera</p>
      </section>`}
`,
    streamer: streamerPaneHtml(),
  };
  // Re-rendering replaces every element: keep the focus (and caret) where it was.
  const focusId = document.activeElement?.id && root.contains(document.activeElement) ? document.activeElement.id : null;
  const caret = focusId ? document.activeElement.selectionStart : null;
  root.innerHTML = `
    <div class="settings-card ui-scaled${tab === 'streamer' ? ' settings-wide' : ''}">
      <header><h2>Settings</h2><button class="settings-x" data-act="close" title="Close (Esc)" aria-label="Close">✕</button></header>
      <nav class="settings-tabs" role="tablist" aria-label="Settings sections">
        ${tabs.map((t) => `<button role="tab" id="settings-tab-${t.id}" aria-selected="${t.id === tab}" aria-controls="settings-pane" tabindex="${t.id === tab ? 0 : -1}" class="settings-tab${t.id === tab ? ' on' : ''}" data-tab="${t.id}">${esc(t.name)}${t.id === 'game' && update && ['available', 'ready'].includes(update.status) ? '<i class="settings-dot" title="Update available"></i>' : ''}</button>`).join('')}
      </nav>
      <section class="settings-pane" id="settings-pane" role="tabpanel" aria-labelledby="settings-tab-${tab}">${panes[tab]}</section>
      ${revert ? `
      <div class="settings-confirm" role="alertdialog">
        <b>Keep these display settings?</b> Going back in <span class="settings-left">${left}</span> s.
        <span><button data-act="revert">Go back</button><button class="primary" data-act="keep">Keep</button></span>
      </div>` : `
      <footer>
        <button data-act="defaults">Defaults</button>
        ${desktop ? '<button data-act="quit">Quit game</button>' : ''}
        <span class="grow"></span>
        <button data-act="close">${changed ? 'Cancel' : 'Close'}</button>
        <button class="primary" data-act="apply" ${changed ? '' : 'disabled'}>Apply</button>
      </footer>`}
    </div>`;
  if (tab === 'streamer') afterStreamerRender(root);
  if (focusId) {
    const el = root.querySelector(`#${CSS.escape(focusId)}`);
    el?.focus();
    if (caret != null) try { el.setSelectionRange(caret, caret); } catch { /* not a text field */ }
  }
}

// ── updates (desktop app) ──

function updatesHtml() {
  const d = describeUpdate(update, { kept: keptVersion && keptVersion === update.latest });
  const notes = d.showNotes ? (update.notes ?? []) : [];
  return `
    <h3>Updates</h3>
    <div class="settings-update${d.error ? ' error' : ''}" aria-live="polite">
      <div class="settings-update-head">
        <span><b>${esc(d.title)}</b>${d.text ? `<br><span class="settings-update-text">${esc(d.text)}</span>` : ''}</span>
        <span class="settings-update-actions">
          ${d.busy && d.percent == null ? '<span class="settings-spinner" aria-hidden="true"></span>' : ''}
          ${d.actions.map((a) => `<button data-act="${a.act}"${a.primary ? ' class="primary"' : ''}>${esc(a.label)}</button>`).join('')}
        </span>
      </div>
      ${d.percent != null ? `<div class="settings-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${d.percent}"><i style="width:${d.percent}%"></i></div>` : ''}
      ${d.progress ? `<p class="settings-progress-text">${esc(d.progress)} · ${d.percent}%</p>` : ''}
      ${notes.length ? `<div class="settings-notes">${notes.map((n) => `<h4>Version ${esc(n.version)}</h4>${notesHtml(n.note)}`).join('')}</div>` : ''}
      ${d.showNotes && !notes.length ? '<p class="settings-hint settings-update-text">No release notes for this version.</p>' : ''}
    </div>`;
}

// Release notes come from the GitHub release (HTML). Only plain formatting is kept: no links,
// images, scripts or styles, and no attributes.
const NOTE_TAGS = new Set(['P', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'CODE', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE']);
function notesHtml(raw) {
  const text = String(raw ?? '');
  if (!/<[a-z][\s\S]*>/i.test(text)) return text.trim() ? `<p>${esc(text.trim()).replace(/\n/g, '<br>')}</p>` : '';
  const doc = new DOMParser().parseFromString(text, 'text/html'); // inert: nothing in it runs
  const walk = (node) => [...node.childNodes].map((n) => {
    if (n.nodeType === Node.TEXT_NODE) return esc(n.textContent);
    if (n.nodeType !== Node.ELEMENT_NODE) return '';
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE'].includes(n.tagName)) return '';
    const inner = walk(n);
    if (!NOTE_TAGS.has(n.tagName)) return inner;
    const tag = /^H[1-6]$/.test(n.tagName) ? 'h5' : n.tagName.toLowerCase();
    return tag === 'br' ? '<br>' : `<${tag}>${inner}</${tag}>`;
  }).join('');
  return walk(doc.body);
}

let installing = false;
function onUpdate(info) {
  update = info;
  // Downloaded: save the game, then the app closes, installs and starts the new version.
  if (info.status === 'ready' && !installing) {
    installing = true;
    window.dispatchEvent(new Event('megacity:before-quit'));
    setTimeout(() => desktop.updates.install(), 300);
  }
  renderUpdates();
}

// Only the Updates section, so progress ticks don't re-render buttons being clicked elsewhere.
function renderUpdates() {
  const el = root?.querySelector('.settings-updates');
  if (el) el.innerHTML = updatesHtml();
}

async function updateAction(act) {
  if (!desktop?.updates) return;
  if (act === 'update-keep') { keptVersion = update.latest; renderUpdates(); return; }
  if (act === 'update-check') { keptVersion = null; update = { ...update, status: 'checking' }; renderUpdates(); update = await desktop.updates.check(); }
  if (act === 'update-now') { keptVersion = null; update = await desktop.updates.download(); }
  renderUpdates();
}

// Sound changes (and the board animations switch) are saved straight away, apart from the display settings' Apply.
function audioValue(el) {
  return el.dataset.audio === 'muted' ? el.checked : Number(el.value) / 100;
}

const speedLabel = (v) => `${v}×`;

function onInput(e) {
  if (e.target.closest?.('#settings-pane') && tab === 'streamer') return void handleStreamerInput(e.target);
  if (e.target.dataset.traffic) {
    // Live while dragging (the vehicles speed up or slow down at once); saved on release.
    const v = Number(e.target.value);
    draft.trafficSpeed = v;
    root.querySelector('.settings-traffic-value').textContent = speedLabel(v);
    state = { ...state, settings: { ...state.settings, trafficSpeed: v } };
    apply();
    return;
  }
  const key = e.target.dataset.audio;
  if (key !== 'sfxVolume' && key !== 'musicVolume') return;
  const v = audioValue(e.target);
  draft[key] = v;
  root.querySelector(`.settings-volume-value[data-for="${key}"]`).textContent = `${Math.round(v * 100)}%`;
  // Live while dragging; saved on release (change event).
  state = { ...state, settings: { ...state.settings, [key]: v } };
  apply();
}

async function commitAudio(key, v) {
  draft[key] = v;
  await commit({ ...state.settings, [key]: v });
  // The effects slider plays a sample; the music slider is heard in the music itself.
  if (!state.settings.muted && key !== 'musicVolume') window.dispatchEvent(new Event('megacity:sound-preview'));
  render();
}

// On/off switches that take effect at once, like the sound (no Apply needed).
async function commitInstant(key, v) {
  if (draft) draft[key] = v; // F3 can toggle with the window closed
  await commit({ ...state.settings, [key]: v });
  render();
}

function onChange(e) {
  if (e.target.dataset.streamerSet) return void handleStreamerChange(e.target);
  if (tab === 'streamer') return;
  if (e.target.dataset.audio) return void commitAudio(e.target.dataset.audio, audioValue(e.target));
  if (e.target.dataset.instant) return void commitInstant(e.target.dataset.instant, e.target.checked);
  if (e.target.dataset.traffic) return void commitInstant('trafficSpeed', Number(e.target.value));
  if (e.target.dataset.quality) return void commitInstant('graphicsQuality', e.target.value); // takes effect at once, mid-game too
  const key = e.target.dataset.set;
  if (!key) return;
  const v = e.target.value;
  if (key === 'resolution') {
    const m = /^(\d+)x(\d+)$/.exec(v);
    draft.resolution = m ? { width: +m[1], height: +m[2] } : null;
  } else if (key === 'uiScale') draft.uiScale = v === 'auto' ? 'auto' : Number(v);
  else if (key === 'fpsCap') draft.fpsCap = Number(v);
  render();
}

async function onClick(e) {
  if (e.target === root) { closeSettings(); return; } // click outside the card
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.tab) { showTab(btn.dataset.tab); return; }
  if (btn.dataset.streamer) { handleStreamerClick(btn); return; }
  if (btn.dataset.mode) {
    draft.windowMode = btn.dataset.mode;
    // Keep the chosen resolution if the new mode offers it; otherwise fall back to the closest one.
    if (desktop && draft.resolution) draft.resolution = effectiveResolution(draft, state.screen);
    draft.resolution = draft.resolution && { width: draft.resolution.width, height: draft.resolution.height };
    render();
    return;
  }
  if (btn.dataset.act?.startsWith('update-')) { updateAction(btn.dataset.act); return; }
  if (btn.dataset.act?.startsWith('bench-')) { benchmarkAction(btn.dataset.act, { close: closeSettings }); return; }
  switch (btn.dataset.act) {
    case 'close': closeSettings(); break;
    case 'feedback': openFeedback(); break;
    case 'defaults': draft = { ...DEFAULTS, windowMode: desktop ? DEFAULTS.windowMode : 'windowed' }; render(); break;
    case 'quit': window.dispatchEvent(new Event('megacity:before-quit')); desktop?.quit(); break;
    case 'apply': {
      const previous = { ...state.settings };
      const displayChanged = previous.windowMode !== draft.windowMode || JSON.stringify(previous.resolution) !== JSON.stringify(draft.resolution);
      await commit({ ...draft });
      draft = { ...state.settings };
      if (displayChanged && desktop && root) startRevert(previous);
      render();
      break;
    }
    case 'keep': stopRevert(); render(); break;
    case 'revert': {
      const previous = withAudio(revert.previous);
      stopRevert();
      await commit(previous);
      draft = { ...state.settings };
      render();
      break;
    }
  }
}

// After a window mode or resolution change: go back on its own unless the player confirms,
// in case the new picture can't be seen.
function startRevert(previous) {
  revert = { previous, deadline: Date.now() + REVERT_SECONDS * 1000 };
  revert.timer = setInterval(async () => {
    if (Date.now() < revert.deadline) {
      // Only the number changes: re-rendering the buttons would swallow a click in progress.
      const el = root?.querySelector('.settings-left');
      if (el) el.textContent = String(Math.ceil((revert.deadline - Date.now()) / 1000));
      return;
    }
    const prev = withAudio(revert.previous);
    stopRevert();
    await commit(prev);
    draft = { ...state.settings };
    render();
  }, 250);
}

// Going back to the previous display settings leaves the sound as it is now.
const withAudio = (prev) => ({ ...prev, sfxVolume: state.settings.sfxVolume, musicVolume: state.settings.musicVolume, muted: state.settings.muted, boardFx: state.settings.boardFx, networkTraffic: state.settings.networkTraffic, trafficSpeed: state.settings.trafficSpeed, showFps: state.settings.showFps, debugMode: state.settings.debugMode, graphicsQuality: state.settings.graphicsQuality });

function stopRevert() {
  if (revert) clearInterval(revert.timer);
  revert = null;
}

function ensureStyles() {
  if (document.getElementById('settings-css')) return;
  const link = document.createElement('link');
  link.id = 'settings-css';
  link.rel = 'stylesheet';
  link.href = new URL('./settings.css', import.meta.url).href;
  document.head.append(link);
}
