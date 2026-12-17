// The graphics benchmark (Settings → Graphics → Run benchmark): the pure part. No DOM, no
// Electron, no Three.js, so it runs in Node for the tests and a later port (Godot, a Steam build)
// can keep the same scenario, numbers and file format.
//
// The run: a full lobby of six bots in a late Classic game (always the same seed and round, so
// every PC draws the same city), played by the bots at fast speed for BENCH.seconds while the
// camera circles the board once. The warm-up before it is not counted: at least
// BENCH.warmupSeconds, and on until the frames have settled (the city's models, textures and
// far-away versions are made and sent to the graphics card in the first seconds, which takes
// longer on slow PCs), at most BENCH.maxWarmupSeconds.
//
// The numbers (results.js, from the time between frames the screen actually got):
//   avg FPS   frames per second over the whole run
//   1% low    the average FPS of the slowest 1% of frames (how bad the stutters get)
//   min / max the slowest and the fastest one-second stretch of the run
//
// System info is anonymous on purpose: CPU and GPU model, RAM, OS version. Never user names,
// computer names, serial numbers or paths.

import { Match, SEATS, MAX_PLAYERS } from '../local/match.js';
import { PERSONAS, DEFAULT_LEVEL } from '../bots/personas.js';

export * from './results.js';

export const BENCH = Object.freeze({
  seconds: 60,        // measured time
  warmupSeconds: 3,   // not measured (first frames of the scene, last shader compiles)
  maxWarmupSeconds: 20,
  settleSeconds: 2,   // the warm-up ends after this long without a hitch (see settled())
  modeId: 'classic',
  seed: 60,           // all six players are still in at round 19 with this seed (tests check it; was 13 before commercial buildings)
  round: 19,
});

// Have the frames settled? True when the last BENCH.settleSeconds of frame timestamps (ms) up to
// `now` have no hitch: no gap over 4× the usual (median) gap there (and a PC that is slow all
// along, without hitches, settles too).
export function settled(times, now, seconds = BENCH.settleSeconds) {
  const from = now - seconds * 1000;
  const recent = times.filter((t) => t >= from);
  if (recent.length < 3 || recent[0] - from > 250) return false; // too few frames to tell
  const gaps = recent.slice(1).map((t, i) => t - recent[i]);
  gaps.push(now - recent[recent.length - 1]);
  const median = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const worst = Math.max(...gaps);
  return worst <= Math.max(median * 4, 34);
}

// The benchmark's lobby: one bot of each personality, as many as the game allows.
export function benchmarkPlayers() {
  return SEATS.slice(0, MAX_PLAYERS).map((s, k) => {
    const p = PERSONAS[k % PERSONAS.length];
    return { name: p.name, bot: true, seat: s.id, persona: p.id, level: DEFAULT_LEVEL };
  });
}

// The match the benchmark plays: built by the bots themselves (no drawing) up to BENCH.round.
export function benchmarkMatch() {
  const match = Match.create({ players: benchmarkPlayers(), modeId: BENCH.modeId, seed: BENCH.seed });
  for (let n = 0; match.decision() && match.state.round < BENCH.round && n < 100000; n++) match.choose(match.autoChoice());
  return match;
}

