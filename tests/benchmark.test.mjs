// Graphics benchmark: the scenario, the frame statistics, anonymous system info and the CSV.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCH, benchmarkMatch, benchmarkPlayers, frameStats, verdict, gpuFromRenderer, anonymousSystem, osName,
  makeResult, csvHeader, csvRow, CSV_COLUMNS, BENCH_VERSION,
} from '../src/bench/benchmark.js';
import { MAX_PLAYERS } from '../src/local/match.js';

test('the benchmark plays a late game with a full lobby of bots', () => {
  const players = benchmarkPlayers();
  assert.equal(players.length, MAX_PLAYERS);
  assert.ok(players.every((p) => p.bot && p.persona));
  const m = benchmarkMatch();
  assert.equal(m.state.round, BENCH.round);
  assert.ok(m.decision(), 'the game is still running');
  assert.equal(m.state.players.filter((p) => !p.out).length, MAX_PLAYERS, 'nobody is out yet');
  assert.ok(m.state.owner.filter((o) => o >= 0).length >= 25, 'most of the city is bought');
  // Same city on every PC.
  assert.deepEqual(benchmarkMatch().save().game, m.save().game);
});

test('frame statistics: steady 60 FPS', () => {
  const times = Array.from({ length: 601 }, (_, i) => 1000 + i * (1000 / 60));
  const s = frameStats(times);
  assert.equal(s.avgFps, 60);
  assert.equal(s.low1Fps, 60);
  assert.ok(Math.abs(s.minFps - 60) <= 1 && Math.abs(s.maxFps - 60) <= 1, JSON.stringify(s));
  assert.equal(s.seconds, 10);
});

test('frame statistics: stutters lower the 1% low and the min', () => {
  const times = [0];
  for (let i = 1; i <= 1000; i++) times.push(times[i - 1] + (i % 100 === 0 ? 100 : 10)); // 100 FPS, a 100 ms hitch every 100 frames
  const s = frameStats(times);
  assert.ok(s.avgFps > 90 && s.avgFps < 100, `avg ${s.avgFps}`);
  assert.equal(s.low1Fps, 10);
  assert.equal(s.worstMs, 100);
  assert.ok(s.minFps < s.maxFps);
  assert.deepEqual(frameStats([]).avgFps, 0);
});

test('verdict', () => {
  assert.match(verdict({ avgFps: 59.8, low1Fps: 50 }, 60), /Holds the 60 FPS limit/);
  assert.match(verdict({ avgFps: 30, low1Fps: 25 }, 30), /Holds the 30/);
  assert.match(verdict({ avgFps: 42, low1Fps: 25 }, 0), /Playable/);
  assert.match(verdict({ avgFps: 20, low1Fps: 10 }, 0), /Slow on this PC/);
  assert.match(verdict({ avgFps: 20, low1Fps: 10 }, 0, 'device'), /Slow on this device.*no city/);
});

test('GPU model from the WebGL renderer string', () => {
  assert.deepEqual(gpuFromRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    { gpu: 'Intel(R) Iris(R) Xe Graphics', api: 'Direct3D11' });
  assert.deepEqual(gpuFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    { gpu: 'NVIDIA GeForce RTX 3060', api: 'Direct3D11' });
  assert.equal(gpuFromRenderer('ANGLE (AMD, AMD Radeon(TM) Graphics (radeonsi, renoir, LLVM 15.0.7, DRM 3.49), OpenGL 4.6)').gpu.startsWith('AMD Radeon'), true);
  assert.equal(gpuFromRenderer('Apple M1').gpu, 'Apple M1');
  assert.equal(gpuFromRenderer('', 'Intel').gpu, 'Intel');
});

test('system info keeps model names only', () => {
  const sys = anonymousSystem({
    cpu: '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz ', cores: 8, ramGb: 15.7,
    gpuRenderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    gpuDriver: '31.0.101.2111', os: osName({ platform: 'win32', release: '10.0.22631', arch: 'x64' }),
    user: 'daniel', hostname: 'DANIEL-PC', serial: 'ABC123', // never copied
  });
  assert.deepEqual(sys, {
    cpu: '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', cores: 8, ramGb: 16,
    gpu: 'Intel(R) Iris(R) Xe Graphics', graphicsApi: 'Direct3D11', gpuDriver: '31.0.101.2111', os: 'Windows 11 (build 22631) x64',
  });
  assert.equal(osName({ platform: 'win32', release: '10.0.19045' }), 'Windows 10 (build 19045)');
  assert.equal(anonymousSystem({}).cpu, 'unknown');
});

test('one CSV row per result, with a header', () => {
  const r = makeResult({
    stats: frameStats(Array.from({ length: 61 }, (_, i) => i * 1000 / 30)),
    settings: { quality: 'low', fpsCap: 0, windowMode: 'borderless', boardFx: true },
    render: { width: 1920, height: 1080 },
    system: anonymousSystem({ cpu: 'CPU, "quoted"', ramGb: 8 }),
    gameVersion: '0.1.0',
    date: new Date('2026-12-16T17:00:00.123Z'),
  });
  const header = csvHeader().split(',');
  assert.equal(header.length, CSV_COLUMNS.length);
  const row = csvRow(r);
  assert.ok(row.startsWith(`2026-12-16T17:00:00Z,0.1.0,${BENCH_VERSION},30,`), row);
  assert.match(row, /,low,1920,1080,borderless,0,on,/); // no limit = 0: Sheets drops text in a number column
  assert.match(row, /,"CPU, quoted",/); // commas quoted; quote marks are dropped from names
  assert.ok(!/[\r\n]/.test(row));
});

test('Send results: the pre-filled form link carries the result', async () => {
  const { benchmarkFormUrl, hasBenchmarkForm } = await import('../src/bench/send-results.js');
  const { readFileSync } = await import('node:fs');
  const r = makeResult({
    stats: { avgFps: 48.2, low1Fps: 30.1 }, settings: { quality: 'low', fpsCap: 0 }, render: { width: 1920, height: 1080 },
    system: anonymousSystem({ gpuRenderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)' }),
  });
  const link = 'https://docs.google.com/forms/d/e/X/viewform?usp=pp_url&entry.1=%7BavgFps%7D&entry.2={gpu}&entry.3=%7BfpsCap%7D&entry.4=%7BgpuDriver%7D&entry.5=%7Bnope%7D';
  assert.equal(benchmarkFormUrl(r, link),
    'https://docs.google.com/forms/d/e/X/viewform?usp=pp_url&entry.1=48.2&entry.2=Intel(R)%20Iris(R)%20Xe%20Graphics&entry.3=0&entry.4=-&entry.5=%7Bnope%7D');
  assert.equal(hasBenchmarkForm(''), false);
  assert.equal(hasBenchmarkForm(link), true);
  // The form script asks for exactly the CSV columns, in order.
  const gs = readFileSync(new URL('../tools/benchmark/create-benchmark-form.gs', import.meta.url), 'utf8');
  const keys = [...gs.matchAll(/^\s+\['(\w+)', '/gm)].map((m) => m[1]);
  assert.deepEqual(keys, CSV_COLUMNS.map(([k]) => k));
});

test('warm-up: the frames have settled after a stretch without hitches', async () => {
  const { settled } = await import('../src/bench/benchmark.js');
  const steady = Array.from({ length: 200 }, (_, i) => i * 16.7);
  assert.equal(settled(steady, 200 * 16.7), true);
  const hitch = [...steady.slice(0, 150), ...steady.slice(160)]; // a 183 ms gap 0.8 s ago
  assert.equal(settled(hitch, 200 * 16.7), false);
  const slow = Array.from({ length: 100 }, (_, i) => i * 40); // a steady 25 FPS PC settles too
  assert.equal(settled(slow, 100 * 40), true);
  assert.equal(settled([0, 16, 33], 3000), false); // nothing drawn lately
});
