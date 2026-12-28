// Display and audio settings: the pure part (no DOM, no Electron), shared by the game page, the Electron
// main process and the tests. Keys are plain and engine-neutral so a later port (e.g. Godot's
// DisplayServer: window mode, window size, content scale, max FPS) can read the same file.

export const SETTINGS_VERSION = 1;

export const WINDOW_MODES = [
  { id: 'windowed', name: 'Windowed', hint: 'A normal window with a title bar. The resolution is the window size.' },
  { id: 'borderless', name: 'Borderless', hint: 'Fills the screen without borders. Quick to switch apps. The resolution is the render resolution.' },
  { id: 'fullscreen', name: 'Fullscreen', hint: 'Fills the screen in fullscreen mode. The resolution is the render resolution.' },
];

export const UI_SCALES = ['auto', 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2];
export const FPS_CAPS = [30, 60, 120, 144, 240, 0]; // 0 = no cap (follows the monitor)
// Graphics quality: how much detail far-away models keep, and how many cars and people walk the
// plaza (src/local/lod.js, city-life.js).
export const GRAPHICS_QUALITIES = [
  { id: 'high', name: 'High', hint: 'Full detail up close, simpler models only far away. All the traffic and people.' },
  { id: 'medium', name: 'Medium', hint: 'Simpler models from a middle distance, about two thirds of the traffic and people.' },
  { id: 'low', name: 'Low', hint: 'For older PCs: simple models everywhere but close up, under half the traffic and people.' },
];
export const STREET_DENSITY = { high: 1, medium: 0.7, low: 0.4 };

// Common PC resolutions (physical pixels). The list offered is the ones that fit the screen,
// plus the screen's own size.
export const COMMON_RESOLUTIONS = [
  [1280, 720], [1280, 800], [1366, 768], [1440, 900], [1600, 900], [1680, 1050],
  [1920, 1080], [1920, 1200], [2560, 1080], [2560, 1440], [2560, 1600], [3440, 1440],
  [3840, 1600], [3840, 2160], [5120, 1440], [5120, 2880],
];

export const MIN_RESOLUTION = { width: 1024, height: 600 };

export const DEFAULT_SETTINGS = Object.freeze({
  version: SETTINGS_VERSION,
  windowMode: 'borderless',
  resolution: null, // null = the screen's own resolution
  uiScale: 'auto',
  fpsCap: 60,
  // Audio: linear 0..1 (a Godot port would convert with linear_to_db), and a separate mute so
  // muting keeps the chosen volume.
  sfxVolume: 0.8,
  musicVolume: 0.5,
  muted: false,
  // Board animations: the turn lights (the light around the rail, owned properties blinking) and
  // the city's moving decoration (street cars, set pieces). Off = none of it is even built.
  boardFx: true,
  // The plaza city (buildings, streets, megastructure). Only the mobile version offers the switch.
  city: true,
  // Trucks, drones, trains and data pulses on the property networks (they show each owner's
  // tier). Off = none are built.
  networkTraffic: true,
  // Speed of the vehicles on the property networks, as a multiplier (1 = normal).
  trafficSpeed: 1,
  // Small frames-per-second counter in a corner of the screen (F3 toggles it).
  showFps: false,
  // Debug mode: the bots' decision log on the game screen (F9 toggles it).
  debugMode: false,
  graphicsQuality: 'high',
});

// The mobile version starts lighter on the battery and the graphics chip.
export const MOBILE_DEFAULTS = Object.freeze({ ...DEFAULT_SETTINGS, windowMode: 'windowed', fpsCap: 30, graphicsQuality: 'medium' });
export const MOBILE_MAX_PIXEL_RATIO = 2; // phones have 3 or more, which costs a lot and hardly shows

export const TRAFFIC_SPEED = { min: 0.25, max: 4, step: 0.25 };

const isRes = (r) => r && Number.isFinite(r.width) && Number.isFinite(r.height)
  && r.width >= MIN_RESOLUTION.width && r.height >= MIN_RESOLUTION.height && r.width <= 16384 && r.height <= 16384;

// Cleans up whatever was stored (old versions, hand edits, garbage) into valid settings.
export function sanitizeSettings(raw, defaults = DEFAULT_SETTINGS) {
  const s = { ...defaults };
  if (!raw || typeof raw !== 'object') return s;
  if (WINDOW_MODES.some((m) => m.id === raw.windowMode)) s.windowMode = raw.windowMode;
  if (isRes(raw.resolution)) s.resolution = { width: Math.round(raw.resolution.width), height: Math.round(raw.resolution.height) };
  if (UI_SCALES.includes(raw.uiScale)) s.uiScale = raw.uiScale;
  if (FPS_CAPS.includes(raw.fpsCap)) s.fpsCap = raw.fpsCap;
  if (Number.isFinite(raw.sfxVolume)) s.sfxVolume = Math.round(Math.min(1, Math.max(0, raw.sfxVolume)) * 100) / 100;
  if (Number.isFinite(raw.musicVolume)) s.musicVolume = Math.round(Math.min(1, Math.max(0, raw.musicVolume)) * 100) / 100;
  if (typeof raw.muted === 'boolean') s.muted = raw.muted;
  if (typeof raw.boardFx === 'boolean') s.boardFx = raw.boardFx;
  if (typeof raw.city === 'boolean') s.city = raw.city;
  if (typeof raw.networkTraffic === 'boolean') s.networkTraffic = raw.networkTraffic;
  if (typeof raw.showFps === 'boolean') s.showFps = raw.showFps;
  if (typeof raw.debugMode === 'boolean') s.debugMode = raw.debugMode;
  if (GRAPHICS_QUALITIES.some((q) => q.id === raw.graphicsQuality)) s.graphicsQuality = raw.graphicsQuality;
  if (Number.isFinite(raw.trafficSpeed)) {
    const v = Math.round(raw.trafficSpeed / TRAFFIC_SPEED.step) * TRAFFIC_SPEED.step;
    s.trafficSpeed = Math.min(TRAFFIC_SPEED.max, Math.max(TRAFFIC_SPEED.min, v));
  }
  return s;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export function aspectLabel(w, h) {
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.02) return '16:9';
  if (Math.abs(r - 16 / 10) < 0.02) return '16:10';
  if (Math.abs(r - 21 / 9) < 0.06) return '21:9';
  if (Math.abs(r - 32 / 9) < 0.02) return '32:9';
  if (Math.abs(r - 4 / 3) < 0.02) return '4:3';
  const g = gcd(w, h);
  return `${w / g}:${h / g}`;
}

// Resolutions to offer for a screen of `screen` physical pixels ({ width, height }).
// Windowed: anything that fits on the screen. Borderless/fullscreen: the window always covers
// the screen, so only render resolutions with the screen's aspect ratio (no stretching).
export function resolutionsFor(screen, windowMode = 'windowed') {
  const sw = Math.round(screen.width);
  const sh = Math.round(screen.height);
  const screenAspect = sw / sh;
  const list = COMMON_RESOLUTIONS
    .map(([width, height]) => ({ width, height }))
    .filter((r) => r.width <= sw && r.height <= sh)
    .filter((r) => windowMode === 'windowed' || Math.abs(r.width / r.height - screenAspect) < 0.02);
  if (windowMode !== 'windowed') {
    // Scaled steps of the screen's own size, so odd aspect ratios still get choices.
    for (const f of [0.5, 0.667, 0.75, 0.833]) {
      const r = { width: Math.round(sw * f / 2) * 2, height: Math.round(sh * f / 2) * 2 };
      if (isRes(r)) list.push(r);
    }
  }
  list.push({ width: sw, height: sh });
  const seen = new Set();
  return list
    .filter((r) => { const k = `${r.width}x${r.height}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.width * a.height - b.width * b.height || a.width - b.width)
    .map((r) => ({ ...r, label: `${r.width} × ${r.height}`, aspect: aspectLabel(r.width, r.height), native: r.width === sw && r.height === sh }));
}

// The resolution actually used: the stored one if it is offered for this screen and mode,
// otherwise the closest offered one that is not larger (the screen's own size when unset).
export function effectiveResolution(settings, screen) {
  const list = resolutionsFor(screen, settings.windowMode);
  const want = settings.resolution;
  const native = list[list.length - 1];
  if (!want) return settings.windowMode === 'windowed' ? defaultWindowSize(screen, list) : native;
  const exact = list.find((r) => r.width === want.width && r.height === want.height);
  if (exact) return exact;
  const fits = list.filter((r) => r.width <= want.width && r.height <= want.height);
  return fits[fits.length - 1] ?? list[0];
}

// A first windowed size: the largest offered one that leaves room for the taskbar and title bar.
function defaultWindowSize(screen, list) {
  const roomy = list.filter((r) => r.width <= screen.width * 0.85 && r.height <= screen.height * 0.85);
  return roomy[roomy.length - 1] ?? list[0];
}

// Pixel ratio for the 3D canvas so it renders at `res` physical pixels while filling a
// viewport of cssW × cssH CSS pixels. Clamped so a tiny window can't ask for a giant canvas.
export function renderPixelRatio(res, cssW, cssH) {
  if (!res || !cssW || !cssH) return 1;
  return Math.max(0.25, Math.min(4, Math.min(res.width / cssW, res.height / cssH)));
}

// UI scale: 'auto' keeps menus and panels the same share of the screen at any size, using
// 1080 CSS pixels of height as 100%. Clamped so text stays readable in a small window.
export function uiScaleFor(setting, cssW, cssH) {
  if (typeof setting === 'number') return setting;
  const s = Math.min(cssH / 1080, cssW / 1600);
  return Math.round(Math.max(0.75, Math.min(2.5, s)) * 100) / 100;
}

// The same on a phone or tablet, whose screens are measured by their short side (360–430 CSS pixels
// on phones, 600 and up on tablets). Lying down, a phone has little height, so menus shrink a bit.
export function touchUiScaleFor(setting, cssW, cssH) {
  if (typeof setting === 'number') return setting;
  const s = cssH >= cssW ? cssW / 390 : cssH / 420;
  return Math.round(Math.max(0.8, Math.min(1.5, s)) * 100) / 100;
}
