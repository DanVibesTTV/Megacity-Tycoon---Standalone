// Plays a little of the installed Android app over adb, on an emulator or a phone with a debug build:
//   node tools/android/smoke-test.mjs [folder for screenshots]
// Checks that the game starts in the mobile version, that tapping a square opens its stat card and the
// ✕ closes it, that the phone turns both ways, the back button works, and leaving the app saves.
// Real taps (adb), and the web view's debugging port to look at the page.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const APP = 'com.danvibesttv.megacitytycoon';
const out = process.argv[2] ?? 'android-shots';
mkdirSync(out, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 });
const sh = (...a) => adb('shell', ...a).toString().trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => writeFileSync(`${out}/${name}.png`, adb('exec-out', 'screencap', '-p'));
async function until(what, fn, ms = 60000) {
  const end = Date.now() + ms;
  let err = null;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; err = null; } catch (e) { err = e; }
    await wait(500);
  }
  shot('failed');
  console.log('on top:', sh('dumpsys', 'window').match(/mCurrentFocus=.*/)?.[0]);
  throw new Error(`Timed out: ${what}${err ? ` (${err.message})` : ''}`);
}

// The page, through the web view's debugging socket.
let ws = null;
let n = 0;
const calls = new Map();
async function connect() {
  const pid = await until('app process', () => sh('pidof', APP));
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  const page = await until('game page', async () => (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'));
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no debugging connection')); });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') console.log('page error:', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) console.log(`page ${m.params.type}:`, m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    calls.get(m.id)?.(m);
    calls.delete(m.id);
  };
  send('Runtime.enable');
}
function send(method, params = {}) {
  const id = ++n;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((r) => calls.set(id, r));
}
async function js(expression) {
  const m = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  const { result, exceptionDetails } = m.result ?? {};
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result?.value;
}
// Taps a point of the page (CSS px) with a real touch: the web view may sit beside a camera cut-out.
async function tap(p) {
  const t = await js(`({ dpr: devicePixelRatio, w: innerWidth, h: innerHeight })`);
  const size = sh('dumpsys', 'window', 'displays').match(/cur=(\d+)x(\d+)/).slice(1).map(Number);
  const pad = [size[0] - t.w * t.dpr, size[1] - t.h * t.dpr].map((d) => Math.max(0, d)); // cut-out: left or top
  await js(`addEventListener('pointerdown', (e) => { window.__tap = { x: e.clientX, y: e.clientY }; }, { capture: true, once: true }), window.__tap = null`);
  sh('input', 'tap', String(Math.round(p.x * t.dpr + pad[0])), String(Math.round(p.y * t.dpr + pad[1])));
  await wait(700);
  const got = await until('the tap to reach the page', () => js('window.__tap'), 20000);
  assert.ok(Math.hypot(got.x - p.x, got.y - p.y) < 4, `tapped ${JSON.stringify(p)}, the page got ${JSON.stringify(got)}`);
}
// Web views before Chrome 128 measure an element inside a zoomed one (--ui-scale) in its own, unzoomed pixels.
const centre = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
  let z = 1; if (!('currentCSSZoom' in e)) for (let p = e; p; p = p.parentElement) z *= Number(getComputedStyle(p).zoom) || 1;
  return { x: (r.x + r.width / 2) * z, y: (r.y + r.height / 2) * z }; })()`);
const cardOpen = () => js(`!document.querySelector('#square-card')?.hidden`);

sh('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); // Android's own "Viewing full screen" bubble
sh('am', 'force-stop', APP);
sh('am', 'start', '-W', '-n', `${APP}/.MainActivity`);
await connect();
await until('main menu', () => js(`!!document.querySelector('#menu .start')`), 120000);
console.log('web view:', await js('navigator.userAgent.match(/Chrome\\/\\d+/)[0]'), 'screen:', await js('`${innerWidth}×${innerHeight} @${devicePixelRatio}`'), 'game version:', await js('megacityAndroid.version()'));
assert.ok(await js(`document.documentElement.classList.contains('mobile')`), 'plays as the mobile version');
const system = JSON.parse(await js('megacityAndroid.system()'));
console.log('benchmark system info:', JSON.stringify(system));
assert.ok(system.cpu && system.cores > 0 && system.ramGb > 0 && system.os.startsWith('Android '), 'the benchmark gets its system info');
await wait(1500);
shot('1-menu');

await tap(await centre('#menu .start'));
await until('Start game to leave the menu', () => js(`document.querySelector('#menu').hidden`), 20000);
// Slow on an emulator without a graphics card: say how far it is.
const state = () => js(`JSON.stringify({ menu: !document.querySelector('#menu').hidden, loading: !document.querySelector('#loading').hidden,
  bar: document.querySelector('#loading i').style.width, models: performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.glb')).map((r) => r.name.split('/').pop() + ' ' + Math.round(r.responseEnd)),
  hidden: document.hidden, frame: megacity.stage?.renderer.info.render.frame, gpu: (() => { const gl = megacity.stage?.renderer.getContext(); const e = gl?.getExtension('WEBGL_debug_renderer_info'); return e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL); })(),
  turn: document.querySelector('#decision')?.innerText.slice(0, 60) })`);
const began = Date.now();
let said = 0;
await until('the first turn', async () => {
  if (Date.now() - said > 15000) { said = Date.now(); console.log(`${Math.round((said - began) / 1000)} s:`, await state()); }
  return js('megacity.waiting');
}, 240000);
console.log(`first turn after ${Math.round((Date.now() - began) / 1000)} s`);
await wait(1500);
shot('2-board');
// Models, not the built-in shapes, and nothing of the plaza's street life.
const files = await js(`performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.endsWith('.glb')).map((u) => u.split('/').pop())`);
console.log('models read:', files.join(', '));
assert.deepEqual(files.sort(), ['apartments.glb', 'cargo-truck.glb', 'city-megastructure.glb', 'city-plaza.glb', 'city-streets.glb', 'commercial.glb', 'drone.glb', 'monorail.glb', 'pawn-bot.glb']);

for (const [sq, name] of [[1, 'Scrap Kitchen'], [5, 'Black Market'], [22, null], [33, null]]) {
  await tap(await js(`megacity.screenOf(${sq})`));
  await until(`square ${sq} opens its card`, cardOpen, 20000);
  if (name) assert.ok((await js(`document.querySelector('#square-card').innerText`)).includes(name), `the card is ${name}'s`);
  if (sq === 1) shot('3-square-card');
  await tap(await centre('#square-card .x'));
  await until('the ✕ closes the card', async () => !(await cardOpen()), 20000);
}
await tap(await js('megacity.screenOf(12)'));
await until('square 12 opens its card', cardOpen, 20000);
sh('input', 'keyevent', 'KEYCODE_BACK');
await until('back closes the card', async () => !(await cardOpen()), 20000);

// The other way up.
sh('settings', 'put', 'system', 'accelerometer_rotation', '0');
sh('settings', 'put', 'system', 'user_rotation', '1');
await until('landscape', () => js('innerWidth > innerHeight'), 20000);
await wait(2000);
await tap(await js('megacity.screenOf(9)'));
await until('squares open lying down too', cardOpen, 20000);
shot('4-landscape');
await tap(await centre('#square-card .x'));
sh('settings', 'put', 'system', 'user_rotation', '0');
await until('portrait', () => js('innerWidth < innerHeight'), 20000);

// Roll, then leave the app: the game must be saved.
await js(`localStorage.removeItem('megacity.saves.v1')`);
await tap(await centre('#decision .opt:not(:disabled)'));
await wait(6000);
shot('5-after-roll');
sh('input', 'keyevent', 'KEYCODE_HOME');
await wait(2000);
sh('am', 'start', '-n', `${APP}/.MainActivity`);
await wait(1500);
assert.ok(await js(`!!JSON.parse(localStorage.getItem('megacity.saves.v1') ?? '{}').auto`), 'leaving the app saves the game');
await js('megacityBack()'); // a card may be open; then to the menu
await js('megacityBack()');
await until('Continue on the menu', () => js(`!!document.querySelector('.save-row')`), 10000);
shot('6-menu-continue');
console.log('Android smoke test passed.');
process.exit(0);
