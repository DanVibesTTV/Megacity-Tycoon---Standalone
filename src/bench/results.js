// The graphics benchmark's numbers, anonymous system info and results file: plain functions with
// no game, DOM or Electron imports, shared by the game page, the desktop app's main process
// (desktop/main.js) and the tests. See benchmark.js for the run itself.

export const RESULTS_FILE = 'benchmark-results.csv';
export const LAST_RESULT_KEY = 'megacity.benchmark.v1';
export const BENCH_VERSION = 2; // 2: the warm-up waits for the frames to settle // bump when the scenario changes: results of different versions don't compare

// Frame statistics from the timestamps (ms, e.g. requestAnimationFrame's) of the frames drawn.
export function frameStats(times) {
  const t = [...times].sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < t.length; i++) if (t[i] > t[i - 1]) gaps.push(t[i] - t[i - 1]);
  if (!gaps.length) return { frames: t.length, seconds: 0, avgFps: 0, low1Fps: 0, minFps: 0, maxFps: 0, avgMs: 0, worstMs: 0 };
  const span = t[t.length - 1] - t[0];
  const avgMs = span / gaps.length;
  const slow = [...gaps].sort((a, b) => b - a);
  const worst = slow.slice(0, Math.max(1, Math.round(gaps.length / 100)));
  const low1Ms = worst.reduce((a, b) => a + b, 0) / worst.length;
  // One-second stretches: frames that started in each whole second of the run. A last stretch
  // shorter than half a second is left out (too few frames to say anything).
  const perSecond = [];
  for (let start = t[0]; start + 500 <= t[t.length - 1]; start += 1000) {
    const end = Math.min(start + 1000, t[t.length - 1]);
    let n = 0;
    for (const x of t) if (x > start && x <= end) n++;
    perSecond.push((n * 1000) / (end - start));
  }
  const round1 = (x) => Math.round(x * 10) / 10;
  return {
    frames: t.length,
    seconds: round1(span / 1000),
    avgFps: round1(1000 / avgMs),
    low1Fps: round1(1000 / low1Ms),
    minFps: round1(perSecond.length ? Math.min(...perSecond) : 1000 / avgMs),
    maxFps: round1(perSecond.length ? Math.max(...perSecond) : 1000 / avgMs),
    avgMs: round1(avgMs),
    worstMs: round1(slow[0]),
  };
}

// What the frame rate says, in a few words (shown under the result).
// thing: what the player holds or sits at ('PC', 'device').
export function verdict({ avgFps, low1Fps }, fpsCap = 0, thing = 'PC') {
  if (!avgFps) return 'No frames were measured.';
  if (fpsCap && avgFps >= fpsCap * 0.95 && low1Fps >= fpsCap * 0.6) return `Holds the ${fpsCap} FPS limit. Set the limit to Unlimited to see how far this ${thing} goes.`;
  if (avgFps >= 50) return 'Smooth.';
  if (avgFps >= 30) return 'Playable. A lower graphics quality or a 30 FPS limit makes it steadier.';
  return `Slow on this ${thing}. Try Low graphics quality, ${thing === 'PC' ? 'a lower resolution' : 'no city'} or a 30 FPS limit.`;
}

// ── anonymous system info ──

// Keeps only the model name: no serial-like numbers or odd characters. Device ids in a GPU
// string such as "(0x00009A49)" only name the model, but they are dropped too.
const cleanText = (s, max = 120) => String(s ?? '')
  .replace(/\(0x[0-9a-f]+\)/gi, '')
  .replace(/[^\w\s().,+\-/@®™]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);

// The GPU from WebGL's renderer string, e.g.
//   "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)"
//   → "Intel(R) Iris(R) Xe Graphics", api "Direct3D11"
export function gpuFromRenderer(renderer, vendor = '') {
  const raw = String(renderer ?? '').trim();
  if (!raw) return { gpu: cleanText(vendor) || 'unknown', api: '' };
  const angle = /^ANGLE \((.*)\)$/.exec(raw);
  if (!angle) return { gpu: cleanText(raw), api: 'WebGL' };
  const parts = angle[1].split(', ');
  const model = parts.length >= 2 ? parts.slice(1, -1).join(', ') || parts[1] : parts[0];
  const api = /Direct3D11|Direct3D9|D3D11|D3D9|Vulkan|OpenGL ES|OpenGL|Metal/i.exec(raw)?.[0] ?? '';
  const name = model
    .replace(/\(0x[0-9a-f]+\)/gi, '')
    .replace(/\s+(Direct3D\S*|D3D\S*|vs_\S+|ps_\S+|OpenGL.*|Vulkan.*|Metal.*)$/i, '')
    .replace(/\s+(Direct3D\S*|D3D\S*|vs_\S+|ps_\S+)/gi, '');
  return { gpu: cleanText(name) || cleanText(parts[0]), api: api.replace(/^D3D/i, 'Direct3D') };
}

// The system part of a result from what the platform reports. Every field is optional.
//   cpu, cores, ramGb, os, gpuRenderer, gpuVendor, gpuDriver
export function anonymousSystem(info = {}) {
  const { gpu, api } = gpuFromRenderer(info.gpuRenderer, info.gpuVendor);
  return {
    cpu: cleanText(info.cpu) || 'unknown',
    cores: Number.isFinite(info.cores) ? info.cores : null,
    ramGb: Number.isFinite(info.ramGb) ? Math.round(info.ramGb) : null,
    gpu,
    graphicsApi: api,
    gpuDriver: cleanText(info.gpuDriver, 40),
    os: cleanText(info.os, 60) || 'unknown',
  };
}

// Windows reports Windows 11 as release 10.0.22000 and later.
export function osName({ platform, release = '', arch = '' }) {
  const build = Number(String(release).split('.')[2]);
  const a = arch ? ` ${arch}` : '';
  if (platform === 'win32') return `Windows ${build >= 22000 ? 11 : 10} (build ${build || release})${a}`;
  if (platform === 'darwin') return `macOS (Darwin ${release})${a}`;
  if (platform === 'linux') return `Linux ${String(release).split('-')[0]}${a}`;
  return `${platform} ${release}${a}`.trim();
}

// ── the results file ──

export const CSV_COLUMNS = [
  ['date', 'Date (UTC)'], ['gameVersion', 'Game version'], ['benchVersion', 'Benchmark version'],
  ['avgFps', 'Avg FPS'], ['low1Fps', '1% low FPS'], ['minFps', 'Min FPS'], ['maxFps', 'Max FPS'],
  ['avgMs', 'Avg frame ms'], ['worstMs', 'Worst frame ms'], ['frames', 'Frames'], ['seconds', 'Seconds'],
  ['quality', 'Graphics quality'], ['renderWidth', '3D view width'], ['renderHeight', '3D view height'],
  ['windowMode', 'Window mode'], ['fpsCap', 'FPS limit (0 = none)'], ['boardFx', 'Board animations'], ['networkTraffic', 'Network traffic'],
  ['cpu', 'CPU'], ['cores', 'CPU threads'], ['ramGb', 'RAM (GB)'], ['gpu', 'GPU'], ['graphicsApi', 'Graphics API'],
  ['gpuDriver', 'GPU driver'], ['os', 'OS'],
];

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const csvHeader = () => CSV_COLUMNS.map(([, label]) => csvCell(label)).join(',');
// Numbers stay numbers (no limit = 0): a spreadsheet column of numbers drops text such as "unlimited".
export const csvRow = (result) => CSV_COLUMNS.map(([key]) => csvCell(result[key])).join(',');

// One result: stats + settings + system, flat (one CSV row).
//   stats: frameStats(); settings: { quality, fpsCap, windowMode, boardFx, networkTraffic };
//   render: { width, height }: the 3D view in pixels (the window minus the side panel); system: anonymousSystem()
export function makeResult({ stats, settings = {}, render = {}, system = {}, gameVersion = '', date = new Date() }) {
  return {
    date: date.toISOString().replace(/\.\d+Z$/, 'Z'),
    gameVersion: String(gameVersion),
    benchVersion: BENCH_VERSION,
    ...stats,
    quality: settings.quality ?? '',
    renderWidth: render.width ?? null,
    renderHeight: render.height ?? null,
    windowMode: settings.windowMode ?? '',
    fpsCap: settings.fpsCap ?? 0,
    boardFx: settings.boardFx ? 'on' : 'off',
    networkTraffic: settings.networkTraffic === false ? 'off' : 'on',
    ...system,
  };
}
