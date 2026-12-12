// Match history: a per-round record of each local game, kept for the last few games so the
// player can look back at them (src/local/history-view.js draws the charts).
//
// MatchRecorder listens to a Match and keeps, per round and per player: cash, net worth,
// properties, apartments, trade tiers, and where the money came from and went (rent, Payday,
// purchases, upgrades, taxes…), plus a list of highlights (takeovers, bankruptcies, Glitch,
// City Council, Backer Wheel…). Everything is local: HistoryStore writes to localStorage only.
// DOM-free, so it runs in Node for tests. Standalone-only: not touched by the upstream sync.

import { SQUARES, TYPES, TYPE_NAMES, CARDS, COUNCIL, DISTRICTS } from '../../games/megacity/logic.js';

export const HISTORY_VERSION = 1;
export const HISTORY_LIMIT = 10;
const KEY = 'megacity.history.v1';

// Cash flow categories. Every cash change of a move is put in one of these; what no event
// explains (trades, swaps, bankruptcy payouts…) lands in 'otherIn' / 'otherOut'.
export const FLOW = {
  in: [
    { id: 'payday', label: 'Payday' },
    { id: 'rentIn', label: 'Fees collected' },
    { id: 'stakeIn', label: 'Stake income' },
    { id: 'sales', label: 'Sales & takeover payouts' },
    { id: 'luckIn', label: 'Cards & luck' },
    { id: 'bankruptIn', label: 'Bankruptcy payouts' },
    { id: 'otherIn', label: 'Trades, swaps & other' },
  ],
  out: [
    { id: 'rentOut', label: 'Fees paid' },
    { id: 'stakeOut', label: 'Stake cuts paid' },
    { id: 'purchases', label: 'Property purchases' },
    { id: 'takeovers', label: 'Takeovers' },
    { id: 'building', label: 'Apartments' },
    { id: 'upgrades', label: 'Tier upgrades' },
    { id: 'permits', label: 'Permits & stakes' },
    { id: 'taxes', label: 'Levy, taxes & bail' },
    { id: 'luckOut', label: 'Cards & luck' },
    { id: 'otherOut', label: 'Trades, swaps & other' },
  ],
};
export const FLOW_IN = new Set(FLOW.in.map((c) => c.id));

const PAY_OUT = { fee: 'rentOut', supply: 'rentOut', stake: 'stakeOut', levy: 'taxes', audit: 'taxes', council: 'taxes', bail: 'taxes', card: 'luckOut', jackpot: 'luckOut' };
const PAY_IN = { fee: 'rentIn', supply: 'rentIn', stake: 'stakeIn' };
const COLLECT = { payday: 'payday', card: 'luckIn', jackpot: 'luckIn' };

const first = (s) => String(s ?? '').split(':')[0];

// What one player owns right now.
function holdings(state, g) {
  let props = 0;
  let apts = 0;
  state.owner.forEach((o, i) => { if (o === g && SQUARES[i].kind === 'property') { props++; apts += state.apts[i] ?? 0; } });
  const tiers = (state.bought[g] ?? []).reduce((a, b) => a + b, 0);
  return { props, apts, tiers };
}

export class MatchRecorder {
  // saved: a previous toJSON() (continuing a saved game), or null for a new game.
  constructor(match, saved = null) {
    this.match = match;
    if (saved?.v === HISTORY_VERSION && Array.isArray(saved.points)) {
      Object.assign(this, JSON.parse(JSON.stringify(saved)));
    } else {
      this.v = HISTORY_VERSION;
      this.id = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
      this.startedAt = Date.now();
      this.points = [this.#point(Math.max(0, match.state.round - 1))]; // the start; then one per finished round
      this.flows = [];                  // flows[r - 1][g] = { category: amount } for round r
      this.highlights = [];             // { round, kind, seat, text }
      this.biggest = null;              // largest single fee: { round, seat, to, amount, sq }
    }
    this.lastCash = match.state.players.map((p) => p.cash);
    this.unsub = match.on('move', (r) => this.#onMove(r));
  }

  get round() { return this.match.state.round; }

  #point(round) {
    const m = this.match;
    const s = m.state;
    return {
      round,
      cash: s.players.map((p) => p.cash),
      net: s.players.map((_, g) => m.netWorth(g)),
      ...Object.fromEntries(['props', 'apts', 'tiers'].map((k) => [k, s.players.map((_, g) => holdings(s, g)[k])])),
    };
  }

  #bucket(round) {
    const n = this.match.players.length;
    while (this.flows.length < round) this.flows.push(Array.from({ length: n }, () => ({})));
    return this.flows[round - 1];
  }

  #add(round, g, cat, amount) {
    if (g == null || g < 0 || !amount) return;
    const b = this.#bucket(round)[g];
    b[cat] = (b[cat] ?? 0) + amount;
  }

  #name(g) { return this.match.players[g]?.name ?? '?'; }

  #note(round, kind, seat, text) { this.highlights.push({ round, kind, seat, text }); }

  #onMove({ events }) {
    const s = this.match.state;
    // The round this move was played in: a 'round' event means the round just ended with it.
    // (A move can end two rounds when every rival left is bankrupt at once.) After the last
    // round of Quick or Full, the closing moves still count as that last round.
    const ended = events.filter((e) => e.type === 'round').map((e) => e.round - 1);
    const max = this.match.rules.maxRounds || Infinity;
    const r = Math.min(ended.length ? ended[0] : s.round, max);
    const told = s.players.map(() => 0); // cash change the events explain, per player
    const add = (g, cat, amount) => {
      if (g == null || g < 0 || !amount) return;
      this.#add(r, g, cat, FLOW_IN.has(cat) ? amount : -amount);
      told[g] += FLOW_IN.has(cat) ? amount : -amount;
    };
    for (const e of events) {
      switch (e.type) {
        case 'pay':
          add(e.seat, PAY_OUT[e.why] ?? 'otherOut', e.amount);
          if (e.to >= 0) add(e.to, PAY_IN[e.why] ?? 'otherIn', e.amount);
          if ((e.why === 'fee' || e.why === 'supply') && e.to >= 0 && (!this.biggest || e.amount > this.biggest.amount)) {
            this.biggest = { round: r, seat: e.seat, to: e.to, amount: e.amount, sq: s.players[e.seat]?.pos ?? null };
          }
          break;
        case 'collect': add(e.seat, COLLECT[e.why] ?? 'otherIn', e.amount); break;
        case 'buy': add(e.seat, 'purchases', e.price); break;
        case 'takeover':
          add(e.seat, 'takeovers', e.cost);
          add(e.from, 'sales', e.cost);
          this.#note(r, 'takeover', e.seat, `${this.#name(e.seat)} took over ${SQUARES[e.sq]?.name ?? 'a property'} from ${this.#name(e.from)} (${e.cost} cr)`);
          break;
        case 'build': add(e.seat, 'building', e.cost); break;
        case 'tier':
          add(e.seat, 'upgrades', e.cost);
          if (e.tier >= 3) this.#note(r, 'tier', e.seat, `${this.#name(e.seat)} maxed out ${TYPE_NAMES[TYPES[e.typeId]] ?? TYPE_NAMES[e.typeId] ?? 'a trade'}`);
          break;
        case 'permit': add(e.seat, 'permits', e.cost); break;
        case 'stake':
          add(e.seat, 'permits', e.cost);
          this.#note(r, 'stake', e.seat, `${this.#name(e.seat)} ${e.switched ? 'switched their stake to' : 'bought a stake in'} ${this.#name(e.target)}`);
          break;
        case 'sell': add(e.seat, 'sales', e.amount); break;
        case 'bankrupt':
          if (e.to >= 0) add(e.to, 'bankruptIn', e.amount);
          this.#note(r, 'bankrupt', e.seat, `${this.#name(e.seat)} went bankrupt${e.to >= 0 ? ` (${this.#name(e.to)} collected ${e.amount} cr)` : ''}`);
          break;
        case 'glitch':
          this.#note(r, 'glitch', e.seat, `Glitch on ${this.#name(e.seat)}${e.picker != null ? `, picked by ${this.#name(e.picker)}` : ''}: ${first(CARDS.glitch[e.card])}`);
          break;
        case 'council': {
          const text = (COUNCIL[e.event?.kind] ?? '').replace('{district}', e.event?.district != null ? DISTRICTS[e.event.district]?.name : '');
          this.#note(r, 'council', null, `City Council: ${first(text)}`);
          break;
        }
        case 'wheel': this.#note(r, 'wheel', e.winner, `Backer Wheel: ${this.#name(e.winner)} won double Payday`); break;
        case 'swap': this.#note(r, 'swap', e.seat, `${this.#name(e.seat)} swapped cash with ${this.#name(e.with)}`); break;
        case 'coin': this.#note(r, 'coin', e.seat, `${this.#name(e.seat)} ${e.win ? 'won' : 'lost'} Jackpot or bust`); break;
        case 'trade': this.#note(r, 'trade', e.seat, `${this.#name(e.seat)} traded with ${this.#name(e.rival)}`); break;
        default: break;
      }
    }
    // Whatever the events don't explain (trade cash, swaps, bankruptcy payouts, liquidation).
    s.players.forEach((p, g) => {
      const rest = p.cash - this.lastCash[g] - told[g];
      if (rest > 0) this.#add(r, g, 'otherIn', rest);
      else if (rest < 0) this.#add(r, g, 'otherOut', rest);
    });
    this.lastCash = s.players.map((p) => p.cash);
    for (const e of ended) if (e <= max && !this.points.some((p) => p.round === e)) this.points.push(this.#point(e));
  }

  // The finished game as a history entry (call once the game is over).
  finish() {
    const m = this.match;
    const rounds = Math.max(this.flows.length, 1);
    // The final position: a round that just ended already has its point; a game that ended
    // mid-round (the last bankruptcy) gets one for that round.
    const last = this.points[this.points.length - 1];
    if (last.round < rounds) this.points.push(this.#point(rounds));
    else this.points[this.points.length - 1] = this.#point(last.round);
    return {
      v: HISTORY_VERSION,
      id: this.id,
      startedAt: this.startedAt,
      endedAt: Date.now(),
      modeId: m.modeId,
      modeName: m.mode?.name ?? m.modeId,
      rounds,
      players: m.players.map((p, g) => ({ name: p.name, bot: p.bot, seat: p.seat, color: p.color, out: !!m.state.players[g]?.out })),
      ranking: m.results().map((x) => x.g),
      points: this.points,
      flows: this.flows,
      highlights: this.highlights,
      biggest: this.biggest,
    };
  }

  // In-progress state to keep with a save (continuing restores it).
  toJSON() {
    const { v, id, startedAt, points, flows, highlights, biggest } = this;
    return { v, id, startedAt, points, flows, highlights, biggest };
  }

  dispose() { this.unsub?.(); }
}

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

// The last HISTORY_LIMIT finished games, newest first, and the on/off switch.
export class HistoryStore {
  constructor(storage = defaultStorage(), limit = HISTORY_LIMIT) {
    this.storage = storage;
    this.limit = limit;
    this.memory = { enabled: true, games: [] };
  }

  #read() {
    if (!this.storage) return this.memory;
    try {
      const v = JSON.parse(this.storage.getItem(KEY) ?? 'null');
      if (v && typeof v === 'object' && Array.isArray(v.games)) return { enabled: v.enabled !== false, games: v.games };
    } catch { /* unreadable: start over */ }
    return { enabled: true, games: [] };
  }

  #write(all) {
    if (!this.storage) { this.memory = all; return true; }
    // Too big for the storage quota: drop the oldest games until it fits.
    for (;;) {
      try { this.storage.setItem(KEY, JSON.stringify(all)); return true; } catch (err) {
        if (!all.games.length) { console.warn('[history] could not save', err); return false; }
        all.games.pop();
      }
    }
  }

  get enabled() { return this.#read().enabled; }
  setEnabled(on) { const all = this.#read(); all.enabled = !!on; return this.#write(all); }

  list() { return this.#read().games; }
  get(id) { return this.list().find((g) => g.id === id) ?? null; }

  add(entry) {
    const all = this.#read();
    if (!all.enabled || !entry?.id) return false;
    all.games = [entry, ...all.games.filter((g) => g.id !== entry.id)].slice(0, this.limit);
    return this.#write(all);
  }

  remove(id) {
    const all = this.#read();
    const before = all.games.length;
    all.games = all.games.filter((g) => g.id !== id);
    return all.games.length !== before && this.#write(all);
  }

  clear() { const all = this.#read(); all.games = []; return this.#write(all); }
}

// ── Summaries the history screen shows ──

// Totals per player over the whole game: { [category]: amount } (out categories negative).
export function totals(entry, g) {
  const out = {};
  for (const round of entry.flows) for (const [k, v] of Object.entries(round[g] ?? {})) out[k] = (out[k] ?? 0) + v;
  return out;
}

// Income, spending and net per round for player g: [{ round, in, out, net }].
export function perRound(entry, g) {
  return entry.flows.map((round, k) => {
    let inc = 0;
    let out = 0;
    for (const [c, v] of Object.entries(round[g] ?? {})) { if (FLOW_IN.has(c)) inc += v; else out += v; }
    return { round: k + 1, in: inc, out, net: inc + out };
  });
}

// How often the net worth leader changed after round 1, and who led most rounds.
export function leadInfo(entry) {
  let changes = 0;
  let prev = null;
  const led = entry.players.map(() => 0);
  for (const p of entry.points.slice(1)) {
    const top = p.net.reduce((b, v, g) => (v > p.net[b] ? g : b), 0);
    led[top]++;
    if (prev != null && top !== prev) changes++;
    prev = top;
  }
  return { changes, led };
}

// Highest net worth anyone reached, and when.
export function peak(entry) {
  let best = { value: -Infinity, seat: 0, round: 0 };
  for (const p of entry.points) p.net.forEach((v, g) => { if (v > best.value) best = { value: v, seat: g, round: p.round }; });
  return best;
}
