// Local match: Megacity Tycoon for players sharing one PC (hot-seat) plus bots.
// Replaces the chat-driven core/session.js of Twitch-Board-Games with a small, DOM-free loop:
// whose turn it is, applying choices, bot moves, and save/continue. Runs in Node for tests.
//
// Glitch, City Council and the Backer Wheel are played by players under the game's local rules
// (rules.local, on by default): those decisions simply carry a seat like any other. With
// local rules off, the chat-era fallbacks still work: crowd decisions (seat null) are settled
// by "the city" with the game's own timeout pick, and side votes are settled as they open.

import { createGame } from '../../games/megacity/logic.js';
import { createRng } from '../../core/rng.js';
import { MatchRecorder } from './history.js';
import { botPersonaFor, levelById } from '../bots/personas.js';
import manifest from '../../games/megacity/manifest.json' with { type: 'json' };

export { manifest };
export const SEATS = manifest.seats;
export const MODES = manifest.modes;
export const MIN_PLAYERS = manifest.players.min;
export const MAX_PLAYERS = manifest.players.max;
export const SAVE_VERSION = 1;

const cleanName = (s, fallback) => String(s ?? '').trim().slice(0, 20) || fallback;

export class Match {
  // players: [{ name, bot, seat }] in turn order; seat = a manifest seat id (colour).
  // modeId: a manifest mode ('quick' | 'full' | 'classic'). seed: optional, for replays/tests.
  static create({ players, modeId = MODES[0].id, seed, rules: extra = {} }) {
    if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
      throw new Error(`Megacity needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
    }
    const used = new Set();
    const list = players.map((p, k) => {
      let seat = SEATS.find((s) => s.id === p.seat && !used.has(s.id)) ?? SEATS.find((s) => !used.has(s.id));
      used.add(seat.id);
      const out = { name: cleanName(p.name, p.bot ? `Bot ${seat.name}` : `Player ${k + 1}`), bot: !!p.bot, seat: seat.id, color: seat.color };
      // A bot's personality (src/bots/personas.js) and difficulty; none = the classic bot.
      if (p.bot && p.persona) Object.assign(out, { persona: p.persona, level: levelById(p.level).id });
      return out;
    });
    const mode = MODES.find((m) => m.id === modeId) ?? MODES[0];
    const rules = { ...(manifest.defaultRules ?? {}), ...(mode.rules ?? {}), ...extra };
    const rng = createRng(seed);
    const game = createGame({ seats: list.map((p) => p.seat), rng, rules });
    const match = new Match({ players: list, modeId: mode.id, rules, rng, game });
    match.history = new MatchRecorder(match);
    return match;
  }

  // Continues a game from save(). Bots and humans keep their places.
  static resume(save) {
    if (!save || save.v !== SAVE_VERSION || save.gameId !== manifest.id) throw new Error('Not a Megacity save');
    const rng = createRng(save.rngSeed);
    rng.setState(save.rngState);
    const game = createGame({ seats: save.players.map((p) => p.seat), rng, rules: save.rules, saved: save.game });
    const match = new Match({ players: save.players.map((p) => ({ ...p })), modeId: save.modeId, rules: save.rules, rng, game });
    match.history = new MatchRecorder(match, save.history); // older saves: the record starts here
    return match;
  }

  // A read-only copy of a game running on another PC (online play, src/net/client.js): built from
  // the public state the host sends. Everything that reads the game works (decision(), statuses,
  // clickable squares, results); choose() is never called on it, since the host decides.
  static mirror({ players, modeId, rules, state }) {
    const rng = noRng();
    const game = createGame({ seats: players.map((p) => p.seat), rng, rules, saved: state });
    const m = new Match({ players: players.map((p) => ({ ...p })), modeId, rules, rng, game });
    m.mirrored = true;
    return m;
  }

  // A mirror takes the host's newer state (players: names and who is a bot can change too).
  updateMirror({ players, state, moves }) {
    if (!this.mirrored) throw new Error('Only a mirrored game takes a state from outside');
    if (players) this.players = players.map((p) => ({ ...p }));
    this.game = createGame({ seats: this.players.map((p) => p.seat), rng: this.rng, rules: this.rules, saved: state });
    if (moves != null) this.moves = moves;
  }

  constructor({ players, modeId, rules, rng, game }) {
    Object.assign(this, { players, modeId, rules, rng, game });
    this.mode = MODES.find((m) => m.id === modeId) ?? MODES[0];
    this.moves = 0;
    this.listeners = new Map();
    this.thoughts = []; // the bots' decision log (debug mode), newest last; not saved
  }

  on(type, fn) { (this.listeners.get(type) ?? this.listeners.set(type, new Set()).get(type)).add(fn); return () => this.listeners.get(type).delete(fn); }
  emit(type, data) { for (const fn of this.listeners.get(type) ?? []) fn(data); }

  get state() { return this.game.state; }
  get over() { return !this.game.decision(); }

  // The current decision, or null when the game is over.
  decision() { return this.game.decision(); }

  // Who decides d: a player index, or null for the city (crowd decisions).
  deciderOf(d = this.decision()) {
    if (!d || d.seat == null) return null;
    return d.seat;
  }

  // 'human' | 'bot' | 'city' | null (game over)
  controllerOf(d = this.decision()) {
    if (!d) return null;
    const g = this.deciderOf(d);
    if (g == null) return 'city';
    return this.players[g].bot ? 'bot' : 'human';
  }

  // Options a person can pick (not hidden, not disabled), as indices.
  enabledOptions(d = this.decision()) {
    return (d?.options ?? []).map((o, i) => (o.hidden || o.disabled ? -1 : i)).filter((i) => i !== -1);
  }

  // Can option i of the current decision be applied? Hidden options count (square shortcuts).
  canChoose(i, d = this.decision()) {
    const o = d?.options?.[i];
    return !!o && !o.disabled;
  }

  // Each seat's bot personality for the rules ({ focus, style, level } or null).
  personas() { return this.players.map(botPersonaFor); }

  // The pick a bot (or the city) makes now.
  autoChoice(d = this.decision()) {
    if (!d) return -1;
    if (d.seat == null) return this.game.timeoutChoice?.() ?? this.game.botChoice({ personas: this.personas() });
    return this.game.botChoice({ personas: this.personas() });
  }

  // Like autoChoice, and for a bot also writes down why (the decision log in debug mode):
  // { index, thought } where thought = { g, name, round, move, prompt, pick, intent, notes, plan }
  // or null (the city decides). Thoughts are kept in this.thoughts and sent as 'thought'.
  botMove(d = this.decision()) {
    if (!d) return { index: -1, thought: null };
    const g = this.deciderOf(d);
    // Rolling the dice is not a choice: it isn't logged.
    if (g == null || !this.game.botDecide || d.kind === 'roll') return { index: this.autoChoice(d), thought: null };
    const personas = this.personas();
    const r = this.game.botDecide({ personas });
    const thought = {
      g,
      name: this.players[g].name,
      round: this.state.round,
      move: this.moves,
      prompt: this.text(d.prompt ?? ''),
      pick: this.text(d.options[r.index]?.label ?? ''),
      intent: this.text(r.intent ?? ''),
      notes: (r.notes ?? []).map((n) => this.text(n)),
      plan: this.text(this.game.botPlan?.(g, { personas }) ?? ''),
    };
    this.thoughts.push(thought);
    if (this.thoughts.length > 400) this.thoughts.splice(0, this.thoughts.length - 400);
    this.emit('thought', thought);
    return { index: r.index, thought };
  }

  // Options whose subject is board square sq, for clicking the board: [{ index, label }].
  optionsForSquare(sq, d = this.decision()) {
    if (!d) return [];
    const out = [];
    d.options.forEach((o, index) => {
      if (o.disabled) return;
      if (!squaresOf(d, o, index, this.state).includes(sq)) return;
      const it = o.data?.act === 'sell' ? o.data.item : null;
      const label = it ? `Sell ${it.kind === 'apt' ? 'an apartment' : 'the property'} (+${it.value} cr)` : o.label;
      out.push({ index, label, hidden: !!o.hidden });
    });
    return out;
  }

  // Squares that can be clicked in the current decision.
  clickableSquares(d = this.decision()) {
    const set = new Set();
    if (!d) return set;
    d.options.forEach((o, index) => {
      if (o.disabled) return;
      for (const sq of squaresOf(d, o, index, this.state)) set.add(sq);
    });
    return set;
  }

  // Applies option `index` of the current decision. Returns { events, log }.
  choose(index) {
    if (this.mirrored) throw new Error('This game runs on the host: send the pick there');
    const d = this.decision();
    if (!d) throw new Error('The game is over');
    if (!this.canChoose(index, d)) throw new Error(`Option ${index} can't be picked now`);
    const r = this.game.apply(index, { elapsedMs: 0 }) ?? { events: [], log: [] };
    const events = [...(r.events ?? [])];
    const log = [...(r.log ?? [])];
    this.moves++;
    // Side votes (City Council) have no chat to vote: settle each one as soon as it opens.
    this.#settleSideVotes(events, log);
    const result = { events, log, decision: d, index };
    this.emit('move', result);
    if (events.some((e) => e.type === 'round')) this.emit('round', result);
    if (!this.decision()) this.emit('over', this.results());
    return result;
  }

  #settleSideVotes(events, log) {
    for (let guard = 0; guard < 4 && typeof this.game.sideVote === 'function'; guard++) {
      const sv = this.game.sideVote();
      if (!sv) return;
      const r = this.game.side('vote', { id: sv.id, index: sv.fallback ?? 0 }) ?? {};
      events.push(...(r.events ?? []));
      log.push(...(r.log ?? []));
    }
  }

  // Plays the current decision as its bot or the city would. Returns the result, or null.
  step() {
    const d = this.decision();
    if (!d) return null;
    return this.choose(this.autoChoice(d));
  }

  // Every player still in the game is a bot: all humans went bankrupt, or nobody human played.
  // From here on nothing needs a person, so the game can be simulated to the end (simulate()).
  onlyBotsLeft() {
    if (!this.decision()) return false;
    return this.players.every((p, g) => p.bot || this.state.players[g].out);
  }

  // Plays moves as the bots (and the city) would, without presenting them, until the game ends,
  // `budgetMs` has passed, `maxMoves` were played, or a human has a decision. Every move goes
  // through choose(), so listeners (match history, events) see each one as in a played game.
  // Returns { moves, over }.
  simulate({ budgetMs = Infinity, maxMoves = Infinity, now = () => Date.now() } = {}) {
    const start = now();
    let moves = 0;
    while (moves < maxMoves) {
      const d = this.decision();
      if (!d || this.controllerOf(d) === 'human') break;
      this.step();
      moves++;
      if ((moves & 15) === 0 && now() - start >= budgetMs) break;
    }
    return { moves, over: !this.decision() };
  }

  // How far the game is, for a progress bar: { round, maxRounds, left, share }. share is 0–1 in
  // games with a round limit, and null in Classic (last player standing: no fixed end).
  progress() {
    const s = this.state;
    const maxRounds = this.rules.maxRounds || 0;
    const left = s.players.filter((p) => !p.out).length;
    const round = maxRounds ? Math.min(s.round, maxRounds) : s.round;
    const share = !this.decision() ? 1 : maxRounds ? Math.min(1, Math.max(0, (s.round - 1) / maxRounds)) : null;
    return { round, maxRounds, left, share };
  }

  // Players, winner first: [{ g, name, color, bot, line }].
  results() {
    return this.game.ranking().map((g) => ({ g, ...this.players[g], line: this.game.resultLine?.(g) ?? '' }));
  }

  status(g) { return this.game.seatStatus?.(g) ?? ''; }
  netWorth(g) { return this.game.netWorth?.(g) ?? 0; }

  // Turns the game's colour names ("Pink: roll the dice") into player names ("Dan: roll the dice").
  // Player names that are themselves colour words are left as they are.
  text(s) {
    let out = String(s ?? '');
    this.players.forEach((p) => {
      const colour = p.seat.charAt(0).toUpperCase() + p.seat.slice(1);
      if (p.name === colour) return;
      out = out.replace(new RegExp(`\\b${colour}\\b`, 'g'), p.name);
    });
    return out;
  }

  label() { return this.game.saveLabel?.() ?? `Move ${this.moves}`; }

  // A JSON-safe snapshot to continue later (Match.resume).
  save() {
    return {
      v: SAVE_VERSION,
      gameId: manifest.id,
      savedAt: Date.now(),
      label: this.label(),
      modeId: this.modeId,
      rules: { ...this.rules },
      players: this.players.map((p) => ({ ...p })),
      rngSeed: this.rng.seed,
      rngState: this.rng.getState(),
      game: JSON.parse(JSON.stringify(this.game.save())),
      history: this.history?.toJSON() ?? null, // match history so far (src/local/history.js)
    };
  }
}

// The game state without what nobody at the table may know: the order of the card decks.
// (The dice come from the RNG, whose state never leaves the host either.) What online players get.
export function publicState(state) {
  const s = JSON.parse(JSON.stringify(state));
  s.decks = Object.fromEntries(Object.keys(s.decks ?? {}).map((k) => [k, []]));
  return s;
}

// A mirror never draws: its game is only read.
function noRng() {
  const no = () => { throw new Error('a mirrored game cannot draw random numbers'); };
  return { seed: 0, next: no, int: no, pick: no, getState: () => 0, setState: () => {} };
}

// All the squares option o is about: a commercial permit has several, the rest one or none.
export function squaresOf(d, o, n, state) {
  if (d.kind === 'pickCom' && o.squares) return o.squares;
  const sq = squareOf(d, o, n, state);
  return sq == null ? [] : [sq];
}

// Which board square option o (index n) of decision d is about, or null.
export function squareOf(d, o, n, state) {
  switch (d.kind) {
    case 'buy': case 'takeover': return n === 0 ? state.pending?.sq ?? null : null;
    case 'pickBuild': case 'tradeWant': case 'tradeGive': case 'transit': case 'glitchTeleport':
      return typeof o.data === 'number' ? o.data : null;
    case 'pickSell': case 'debt': return o.data?.i ?? null;
    case 'build':
      if (o.data?.act === 'build') return o.data.i;
      if (o.data?.act === 'sell') return o.data.item?.i ?? null;
      if (o.data?.act === 'com') return o.data.i;
      return null;
    case 'pickCom': return o.data?.i ?? null;
    default: return null;
  }
}
