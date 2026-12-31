// Lets another engine (the Unreal version) show a match that these rules run.
//
// The engine sends one message, gets one or more back, and asks for the next move only when it has
// finished showing the last one (or the player skipped it). So bots wait for the scenes without
// any timing in here. A skip can never go wrong: every reply holds the state after the move.
//
// Messages are JSON objects, field t is the type; tools/unreal/rules.mjs sends them as lines.
//   engine → rules  new { players: [{ name, bot, seat, persona, level }], modeId, seed, rules }
//                   load { save }      save {}        quit {}
//                   choose { move, index }   a person's pick for the decision with that move number
//                   next { move }            let the bot (or the city) make this move
//   rules → engine  ready { v, modes, seats, squares, districts, corners, personas, levels, players, defaults }
//                   turn { move, state, players, decision }     what to decide now
//                   scenes { move, scenes, log }                what happened, in order; a turn follows
//                   over { move, state, players, results }      instead of a turn when the match ended
//                   saved { save, label, mode }     error { reason, move }
// A bot's persona 'random' picks one when the match starts. A person's decision also has the words
// and numbers for its buttons: see choices.js.
//
// Scenes are the game's own events (roll, move, buy, pay, build, commercial, …) plus one that the
// rules don't announce, because nothing in the game depends on it:
//   comSwitch { sq, typeId, level, on, was, seat }   a commercial building starts or stops working,
//                                                    or works for a new owner: it changes colour
// Fields added for the camera work: build and commercial get `from` (the level before), commercial
// gets `on` (whether it works at once: then it lights up in the same scene, without a comSwitch).

import { Match, SEATS, MODES, MIN_PLAYERS, MAX_PLAYERS, publicState } from '../local/match.js';
import { SQUARES, DISTRICTS, CORNERS } from '../../games/megacity/logic.js';
import { createRng } from '../../core/rng.js';
import { PERSONAS, LEVELS, RANDOM_PERSONA, DEFAULT_LEVEL, resolveBots } from '../bots/personas.js';
import { explainDecision } from './choices.js';

export const BRIDGE_PROTOCOL = 1;

// The commercial buildings that stand now: sq → { level, seat, on }.
function commercials(match) {
  const s = match.state;
  const out = new Map();
  (s.com ?? []).forEach((level, sq) => {
    if (!level) return;
    const seat = s.owner[sq];
    const on = seat >= 0 && !s.players[seat].out && match.game.comActive(sq) > 0;
    out.set(sq, { level, seat, on });
  });
  return out;
}

// The scenes of one move: its events, and the colour changes found by comparing before and after.
export function scenesOf(events, before, after) {
  const scenes = events.map((e) => ({ ...e }));
  const built = new Set();
  for (const e of scenes) {
    if (e.type === 'build') e.from = e.apts - 1;
    if (e.type !== 'commercial') continue;
    e.from = e.level - 1;
    e.on = !!after.get(e.sq)?.on;
    // An upgrade of a building that works already, or a new one: its own scene shows the light.
    if (e.on || !before.get(e.sq)?.on) built.add(e.sq);
  }
  for (const [sq, now] of after) {
    const old = before.get(sq);
    if (!old || built.has(sq)) continue;
    if (old.on === now.on && !(now.on && old.seat !== now.seat)) continue;
    scenes.push({ type: 'comSwitch', sq, typeId: SQUARES[sq].type, level: now.level, on: now.on, was: old.on ? old.seat : -1, seat: now.on ? now.seat : -1 });
  }
  // The end of the match comes last, after every colour change.
  return [...scenes.filter((e) => e.type !== 'gameOver'), ...scenes.filter((e) => e.type === 'gameOver')];
}

// Bots whose personality is 'random' get one now; the others stay as they are.
function settleRandom(players, seed) {
  if (!Array.isArray(players) || !players.some((p) => p?.bot && p.persona === RANDOM_PERSONA)) return players;
  const rng = createRng(seed);
  const settled = resolveBots(players, (n) => rng.int(0, n - 1));
  return players.map((p, k) => (p.bot && p.persona ? settled[k] : p));
}

export class RulesBridge {
  constructor() { this.match = null; }

  hello() {
    return {
      t: 'ready', v: BRIDGE_PROTOCOL,
      modes: MODES.map(({ id, name, description }) => ({ id, name, blurb: description })),
      seats: SEATS.map(({ id, name, color }) => ({ id, name, color })),
      squares: SQUARES, districts: DISTRICTS, corners: CORNERS, personas: PERSONAS, levels: LEVELS,
      players: { min: MIN_PLAYERS, max: MAX_PLAYERS }, defaults: { persona: RANDOM_PERSONA, level: DEFAULT_LEVEL },
    };
  }

  // One message in, the replies out. Never throws: a bad message gets an error and changes nothing.
  handle(msg) {
    try {
      switch (msg?.t) {
        case 'new':
          this.match = Match.create({ players: settleRandom(msg.players, msg.seed), modeId: msg.modeId, seed: msg.seed, rules: msg.rules });
          return [this.#turn()];
        case 'load':
          this.match = Match.resume(msg.save);
          return [this.#turn()];
        case 'save': return [this.#saved()];
        case 'choose': return this.#choose(msg);
        case 'next': return this.#next(msg);
        default: return [this.#error('Unknown message')];
      }
    } catch (err) { return [this.#error(err.message)]; }
  }

  #need() { if (!this.match) throw new Error('No match is running'); return this.match; }

  #saved() { const m = this.#need(); return { t: 'saved', save: m.save(), label: m.label(), mode: m.mode.name }; }

  #error(reason) { return { t: 'error', reason, move: this.match?.moves ?? null }; }

  // An answer to an older decision (a double click, a late reply) must not decide the next one.
  #current(msg) {
    const m = this.#need();
    if (msg.move !== m.moves) throw new Error('That decision is over');
    if (!m.decision()) throw new Error('The game is over');
    return m;
  }

  #choose(msg) {
    const m = this.#current(msg);
    if (m.controllerOf() !== 'human') throw new Error('It is not a person\'s decision');
    return this.#play(msg.index);
  }

  #next(msg) {
    const m = this.#current(msg);
    const who = m.controllerOf();
    if (who === 'human') throw new Error('A person decides now');
    return this.#play(who === 'bot' ? m.botMove().index : m.autoChoice());
  }

  #play(index) {
    const m = this.match;
    const before = commercials(m);
    const r = m.choose(index);
    return [{ t: 'scenes', move: m.moves, scenes: scenesOf(r.events, before, commercials(m)), log: r.log.map((l) => m.text(l)) }, this.#turn()];
  }

  #turn() {
    const m = this.match;
    const base = {
      move: m.moves, state: publicState(m.state),
      players: m.players.map((p, g) => ({ ...p, status: m.status(g), netWorth: m.netWorth(g) })),
    };
    const d = m.decision();
    if (!d) return { t: 'over', ...base, results: m.results() };
    const squares = d.options.map(() => []);
    for (const sq of m.clickableSquares(d)) for (const o of m.optionsForSquare(sq, d)) squares[o.index].push(sq);
    const by = m.controllerOf(d);
    const { options: words, ...more } = by === 'human' ? explainDecision(m, d) : { options: [] };
    return {
      t: 'turn', ...base,
      decision: {
        kind: d.kind, seat: m.deciderOf(d) ?? -1, by, prompt: m.text(d.prompt ?? ''), ...more,
        options: d.options.map((o, i) => ({ label: m.text(o.label ?? ''), squares: squares[i], disabled: !!o.disabled, hidden: !!o.hidden, ...words[i] })),
      },
    };
  }
}
