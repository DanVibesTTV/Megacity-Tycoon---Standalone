import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeSettings, resolutionsFor, effectiveResolution, renderPixelRatio, uiScaleFor, DEFAULT_SETTINGS,
} from '../src/settings/display.js';

const fhd = { width: 1920, height: 1080 };
const uw = { width: 3440, height: 1440 };

test('sanitizeSettings falls back to defaults for missing or bad values', () => {
  assert.deepEqual(sanitizeSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(sanitizeSettings('junk'), { ...DEFAULT_SETTINGS });
  const s = sanitizeSettings({ windowMode: 'exclusive', resolution: { width: 10, height: 10 }, uiScale: 7, fpsCap: 59, sfxVolume: 'loud', muted: 'yes' });
  assert.deepEqual(s, { ...DEFAULT_SETTINGS });
  const ok = sanitizeSettings({ windowMode: 'windowed', resolution: { width: 1600, height: 900 }, uiScale: 1.25, fpsCap: 144 });
  assert.deepEqual(ok, { version: 1, windowMode: 'windowed', resolution: { width: 1600, height: 900 }, uiScale: 1.25, fpsCap: 144, sfxVolume: 0.8, musicVolume: 0.5, muted: false, boardFx: true, city: true, networkTraffic: true, trafficSpeed: 1, showFps: false, debugMode: false, graphicsQuality: 'high' });
});

test('sanitizeSettings keeps the volume between 0 and 1 and the mute flag', () => {
  assert.equal(sanitizeSettings({ sfxVolume: 0.456 }).sfxVolume, 0.46);
  assert.equal(sanitizeSettings({ sfxVolume: 3 }).sfxVolume, 1);
  assert.equal(sanitizeSettings({ sfxVolume: -1 }).sfxVolume, 0);
  assert.equal(sanitizeSettings({ sfxVolume: 0 }).sfxVolume, 0);
  assert.equal(sanitizeSettings({ muted: true }).muted, true);
});

test('windowed lists every common size that fits, the screen size last', () => {
  const list = resolutionsFor(fhd, 'windowed');
  assert.ok(list.every((r) => r.width <= 1920 && r.height <= 1080));
  assert.ok(list.some((r) => r.width === 1280 && r.height === 800)); // 16:10 is fine in a window
  assert.deepEqual([list.at(-1).width, list.at(-1).height], [1920, 1080]);
  assert.equal(list.at(-1).native, true);
});

test('borderless/fullscreen list only the screen aspect ratio', () => {
  for (const screen of [fhd, uw]) {
    const list = resolutionsFor(screen, 'fullscreen');
    const a = screen.width / screen.height;
    assert.ok(list.length >= 3);
    assert.ok(list.every((r) => Math.abs(r.width / r.height - a) < 0.03), JSON.stringify(list));
  }
});

test('effectiveResolution: unset, exact, and too big for this screen', () => {
  assert.deepEqual(effectiveResolution({ ...DEFAULT_SETTINGS, windowMode: 'fullscreen' }, fhd).width, 1920);
  const win = effectiveResolution({ ...DEFAULT_SETTINGS, windowMode: 'windowed' }, fhd);
  assert.ok(win.width < 1920 && win.height < 1080, 'default window leaves room for taskbar');
  assert.equal(effectiveResolution({ ...DEFAULT_SETTINGS, windowMode: 'windowed', resolution: { width: 1366, height: 768 } }, fhd).width, 1366);
  // A 4K setting carried over to a 1080p screen falls back to something that fits.
  const r = effectiveResolution({ ...DEFAULT_SETTINGS, windowMode: 'fullscreen', resolution: { width: 3840, height: 2160 } }, fhd);
  assert.ok(r.width <= 1920 && r.height <= 1080);
});

test('render pixel ratio and UI scale', () => {
  assert.equal(renderPixelRatio({ width: 1280, height: 720 }, 1920, 1080), 1280 / 1920);
  assert.equal(renderPixelRatio({ width: 3840, height: 2160 }, 1920, 1080), 2);
  assert.equal(uiScaleFor('auto', 1920, 1080), 1);
  assert.equal(uiScaleFor('auto', 3840, 2160), 2);
  assert.equal(uiScaleFor('auto', 1024, 600), 0.75);
  assert.equal(uiScaleFor(1.5, 1024, 600), 1.5);
});

test('sanitizeSettings keeps the board animations switch, on by default', () => {
  assert.equal(DEFAULT_SETTINGS.boardFx, true);
  assert.equal(sanitizeSettings({ boardFx: false }).boardFx, false);
  assert.equal(sanitizeSettings({ boardFx: 'no' }).boardFx, true);
  assert.equal(DEFAULT_SETTINGS.networkTraffic, true);
  assert.equal(sanitizeSettings({ networkTraffic: false }).networkTraffic, false);
  assert.equal(sanitizeSettings({ networkTraffic: 1 }).networkTraffic, true);
});

test('sanitizeSettings keeps the FPS counter switch, off by default', () => {
  assert.equal(DEFAULT_SETTINGS.showFps, false);
  assert.equal(sanitizeSettings({ showFps: true }).showFps, true);
  assert.equal(sanitizeSettings({ showFps: 1 }).showFps, false);
});

test('graphics quality: high by default, only known values kept', () => {
  assert.equal(DEFAULT_SETTINGS.graphicsQuality, 'high');
  assert.equal(sanitizeSettings({ graphicsQuality: 'low' }).graphicsQuality, 'low');
  assert.equal(sanitizeSettings({ graphicsQuality: 'ultra' }).graphicsQuality, 'high');
});

test('traffic speed: default 1, snapped to quarter steps and clamped', () => {
  assert.equal(DEFAULT_SETTINGS.trafficSpeed, 1);
  assert.equal(sanitizeSettings({ trafficSpeed: 2.3 }).trafficSpeed, 2.25);
  assert.equal(sanitizeSettings({ trafficSpeed: 9 }).trafficSpeed, 4);
  assert.equal(sanitizeSettings({ trafficSpeed: 0 }).trafficSpeed, 0.25);
  assert.equal(sanitizeSettings({ trafficSpeed: 'fast' }).trafficSpeed, 1);
});

test('mobile version: lighter defaults, and menus sized for the screen\'s short side', async () => {
  const { MOBILE_DEFAULTS, touchUiScaleFor } = await import('../src/settings/display.js');
  assert.equal(sanitizeSettings(null, MOBILE_DEFAULTS).fpsCap, 30);
  assert.equal(sanitizeSettings({ fpsCap: 60 }, MOBILE_DEFAULTS).fpsCap, 60);
  assert.equal(sanitizeSettings({ fpsCap: 7 }, MOBILE_DEFAULTS).graphicsQuality, 'medium');
  assert.equal(sanitizeSettings(null, MOBILE_DEFAULTS).city, true); // the switch Settings → Graphics → City
  assert.equal(sanitizeSettings({ city: false }, MOBILE_DEFAULTS).city, false);
  assert.equal(touchUiScaleFor('auto', 390, 844), 1);
  assert.ok(touchUiScaleFor('auto', 844, 390) < 1);
  assert.equal(touchUiScaleFor('auto', 1200, 1920), 1.5);
  assert.equal(touchUiScaleFor(1.25, 390, 844), 1.25);
});
