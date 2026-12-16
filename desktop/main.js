// Megacity Tycoon desktop app (Electron main process).
// Owns the game window and its display settings: window mode (windowed, borderless, fullscreen),
// resolution and the rest of settings.json in the user's app-data folder. The game page talks to
// it through the small bridge in preload.cjs (window.megacityDesktop).
//
// Run: npm run desktop

import { app, BrowserWindow, ipcMain, Menu, net, protocol, safeStorage, screen, shell } from 'electron';
import { readFileSync, writeFileSync, mkdirSync, renameSync, statSync, createReadStream, appendFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import { Readable } from 'node:stream';
import { dirname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sanitizeSettings, effectiveResolution, resolutionsFor } from '../src/settings/display.js';
import { initUpdater, updateInfo, checkForUpdates, downloadUpdate, installUpdate } from './updater.js';
import { StreamerService, registerStreamerIpc } from './streamer/service.js';
import { RESULTS_FILE, osName } from '../src/bench/results.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = normalize(join(here, '..'));
const isMac = process.platform === 'darwin';
const ENTRY = 'app://game/index.html';

// The game's ES modules, import map and fetch() calls need a real origin, not file://.
protocol.registerSchemesAsPrivileged([
  // stream: lets <audio> play the music files from app:// (media needs streamed responses).
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

// One fixed data folder (%APPDATA%\megacity-tycoon on Windows) for settings.json and the saved
// games, whether run from source, the installer or a future Steam build. The uninstaller's
// "delete my saved games and settings" option (build/installer.nsh) removes this folder.
app.setPath('userData', join(app.getPath('appData'), 'megacity-tycoon'));

// ── settings.json ──

const settingsFile = () => join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try { return sanitizeSettings(JSON.parse(readFileSync(settingsFile(), 'utf8'))); } catch { return sanitizeSettings(null); }
}

function saveSettings(s) {
  try {
    mkdirSync(dirname(settingsFile()), { recursive: true });
    const tmp = settingsFile() + '.tmp';
    writeFileSync(tmp, JSON.stringify(s, null, 2));
    renameSync(tmp, settingsFile()); // never leaves a half-written file behind
  } catch (err) {
    console.error('Could not save settings:', err);
  }
}

let settings;
let win = null;
let frameless = false;

// ── window ──

function currentDisplay() {
  return win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
}

// Screen size in physical pixels (what players know as "resolution").
function screenInfo(display = currentDisplay()) {
  const sf = display.scaleFactor || 1;
  return { width: Math.round(display.size.width * sf), height: Math.round(display.size.height * sf), scaleFactor: sf };
}

// macOS has its own borderless mode (simple fullscreen), so only Windows/Linux need a frameless
// window, and a window's frame can only be chosen when it is created.
const wantsFrameless = (mode) => !isMac && mode === 'borderless';

function createWindow() {
  frameless = wantsFrameless(settings.windowMode);
  const res = effectiveResolution(settings, screenInfo());
  const sf = screenInfo().scaleFactor;
  const w = new BrowserWindow({
    width: Math.round(res.width / sf),
    height: Math.round(res.height / sf),
    useContentSize: true,
    minWidth: 960,
    minHeight: 560,
    frame: !frameless,
    show: false,
    backgroundColor: '#120f1a',
    title: 'Megacity Tycoon',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win = w;
  w.once('ready-to-show', () => { applyWindowMode(); w.show(); w.focus(); });
  // The OS can take a window out of fullscreen (macOS green button, Esc in some setups).
  w.on('leave-full-screen', () => {
    if (win === w && settings.windowMode === 'fullscreen' && !applying) setSettings({ ...settings, windowMode: 'windowed' }, { notify: true });
  });
  w.on('closed', () => { if (win === w) win = null; });
  // Links in rules pages open in the browser, never inside the game window.
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.loadURL(ENTRY);
}

let applying = false;

function applyWindowMode() {
  if (!win) return;
  applying = true;
  try {
    const display = currentDisplay();
    const info = screenInfo(display);
    const res = effectiveResolution(settings, info);
    if (settings.windowMode === 'fullscreen') {
      if (isMac) win.setSimpleFullScreen(false);
      win.setFullScreen(true);
    } else if (settings.windowMode === 'borderless') {
      win.setFullScreen(false);
      if (isMac) win.setSimpleFullScreen(true);
      else { win.setResizable(false); win.setBounds(display.bounds); }
    } else {
      win.setFullScreen(false);
      if (isMac) win.setSimpleFullScreen(false);
      win.setResizable(true);
      // Resolution is in physical pixels; Electron sizes windows in DIPs.
      const w = Math.min(Math.round(res.width / info.scaleFactor), display.workArea.width);
      const h = Math.min(Math.round(res.height / info.scaleFactor), display.workArea.height);
      win.setContentSize(w, h);
      win.center();
    }
  } finally {
    setTimeout(() => { applying = false; }, 500);
  }
}

// Moves the page to a new window (keeping its size and place) when the frame has to change.
function rebuildWindow() {
  const old = win;
  createWindow();
  old?.destroy();
}

function state() {
  const info = screenInfo();
  return {
    settings,
    screen: info,
    resolution: effectiveResolution(settings, info),
    resolutions: Object.fromEntries(['windowed', 'borderless', 'fullscreen'].map((m) => [m, resolutionsFor(info, m)])),
    platform: process.platform,
  };
}

function setSettings(raw, { notify = false } = {}) {
  const next = sanitizeSettings(raw);
  const modeChanged = next.windowMode !== settings.windowMode || JSON.stringify(next.resolution) !== JSON.stringify(settings.resolution);
  settings = next;
  saveSettings(settings);
  if (wantsFrameless(settings.windowMode) !== frameless) rebuildWindow();
  else if (modeChanged) applyWindowMode();
  if (notify) win?.webContents.send('settings:changed', state());
  return state();
}

// ── IPC (see preload.cjs) ──

ipcMain.handle('settings:get', () => state());
ipcMain.handle('settings:set', (_e, raw) => setSettings(raw));
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('app:version', () => app.getVersion());
// Opens a web link (the feedback form) in the default browser. https only, so the page can't
// make it launch files or other programs.
ipcMain.handle('app:open-external', async (_e, url) => {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  await shell.openExternal(u.href);
  return true;
});
ipcMain.handle('update:get', () => updateInfo());
ipcMain.handle('update:check', () => checkForUpdates());
ipcMain.handle('update:download', () => downloadUpdate());
ipcMain.handle('update:install', () => installUpdate());

// ── Benchmark (Settings → Graphics): anonymous system info and the results file ──
// Only model names and sizes: no user name, computer name, serial number or path leaves here.
// The GPU model itself comes from the page (WebGL names the card it really draws with).

const benchDir = () => join(app.getPath('userData'), 'benchmarks');

ipcMain.handle('benchmark:system', async () => {
  const cpus = os.cpus();
  let gpuDriver = '';
  try {
    const info = await app.getGPUInfo('complete');
    const dev = info?.gpuDevice?.find((d) => d.active) ?? info?.gpuDevice?.[0];
    gpuDriver = dev?.driverVersion ?? '';
  } catch { /* not available on this system */ }
  return {
    cpu: cpus[0]?.model ?? '',
    cores: cpus.length,
    ramGb: os.totalmem() / 2 ** 30,
    os: osName({ platform: process.platform, release: os.release(), arch: process.arch }),
    gpuDriver,
  };
});
// Appends one result (a CSV line made by src/bench/benchmark.js) to benchmark-results.csv.
ipcMain.handle('benchmark:save', (_e, { header, row } = {}) => {
  const line = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ');
  try {
    mkdirSync(benchDir(), { recursive: true });
    const file = join(benchDir(), RESULTS_FILE);
    if (!existsSync(file)) writeFileSync(file, `${line(header)}\r\n`);
    appendFileSync(file, `${line(row)}\r\n`);
    return { ok: true, file };
  } catch (err) {
    console.error('Could not save the benchmark result:', err);
    return { ok: false, error: err.message };
  }
});
ipcMain.handle('benchmark:open-folder', async () => {
  mkdirSync(benchDir(), { recursive: true });
  return (await shell.openPath(benchDir())) === '';
});

// ── Streamer Mode (desktop/streamer/): Lumia alerts, Twitch predictions and chat. Off by default. ──

let streamer = null;
function startStreamerMode() {
  let clientId = '';
  try { clientId = JSON.parse(readFileSync(join(here, 'streamer', 'twitch-app.json'), 'utf8')).clientId ?? ''; } catch { /* no built-in client ID */ }
  streamer = new StreamerService({
    files: { config: join(app.getPath('userData'), 'streamer.json'), secrets: join(app.getPath('userData'), 'streamer-secrets.json') },
    safeStorage,
    builtInClientId: clientId,
    onChange: (state) => win?.webContents.send('streamer:changed', state),
  });
  registerStreamerIpc(ipcMain, streamer);
  streamer.start().catch((err) => console.error('[streamer] could not start:', err.message));
}

// ── app ──

// Partial responses for Range requests (audio). net.fetch of a file:// URL ignores Range and
// returns the whole file from byte 0; a media element that asks for "the rest from byte N" then
// gets the wrong bytes, its decoder fails, and the track stops part-way.
const MIME = { '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
function rangeResponse(file, header) {
  let size;
  try { size = statSync(file).size; } catch { return new Response('not found', { status: 404 }); }
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  let start = m && m[1] !== '' ? Number(m[1]) : NaN;
  let end = m && m[2] !== '' ? Number(m[2]) : size - 1;
  if (m && m[1] === '' && m[2] !== '') { start = Math.max(0, size - Number(m[2])); end = size - 1; } // bytes=-N
  end = Math.min(end, size - 1);
  if (!Number.isFinite(start) || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const type = MIME[file.slice(file.lastIndexOf('.')).toLowerCase()] ?? 'application/octet-stream';
  return new Response(Readable.toWeb(createReadStream(file, { start, end })), {
    status: 206,
    headers: {
      'Content-Type': type, 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1),
    },
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // Serves the repository's files for app://game/… (read-only, never outside the game folder).
  protocol.handle('app', (req) => {
    const path = decodeURIComponent(new URL(req.url).pathname);
    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) return new Response('forbidden', { status: 403 });
    const range = req.headers.get('range');
    if (range) return rangeResponse(file, range);
    return net.fetch(pathToFileURL(file).toString());
  });
  settings = loadSettings();
  initUpdater((info) => win?.webContents.send('update:changed', info));
  startStreamerMode();
  createWindow();
  screen.on('display-metrics-changed', () => { if (settings.windowMode !== 'windowed') applyWindowMode(); });
  app.on('activate', () => { if (!win) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => streamer?.close());
