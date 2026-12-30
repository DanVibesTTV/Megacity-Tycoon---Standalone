// The host's side of an online game. The host's PC runs the one real game (a Match): it rolls the
// dice, plays the bots, applies every move and keeps the credits. Players who joined only send
// which option they pick; the host checks that it is their decision and that the option is
// allowed before applying it, and sends everyone the public state after each move. A player who
// edits their own copy of the game (a hex editor, the dev tools) changes only what their own
// screen shows.
//
// Engine-neutral: no DOM, no Three.js, no network API (the transport does that, see
// src/net/transport.js), so tests run it in Node and a port can reuse the messages.
//
// Messages (JSON objects, field t is the type), version NET_PROTOCOL:
//   player → host  hello { v, version, clientId, name }    pick { move, index }
//   host → player  welcome { you }                          refuse { reason }
//                  lobby { modeId, seats: [{ id, name, seat, color, kind: 'host'|'player'|'bot' }] }
//                  start { you, players, modeId, rules, state, moves }
//                  move { events, log, players, state, moves }     sync { players, state, moves, note }
//                  nope { reason }   (a pick that wasn't accepted; the player can pick again)
// `you` is the player's lobby id (welcome) or seat index in the game (start; null = watching).
// clientId is a random secret the player's PC keeps; reconnecting with it takes the seat back.

import { Emitter } from './transport.js';
import { canPlayTogether } from './version.js';
import { Match, SEATS, MODES, MAX_PLAYERS, MIN_PLAYERS, publicState } from '../local/match.js';
import { PERSONAS, DEFAULT_LEVEL, personaById, levelById, isAutoName } from '../bots/personas.js';

export const NET_PROTOCOL = 1;

const cleanName = (s, fallback) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || fallback;

export class OnlineHost extends Emitter {
  // transport: a host transport. version: the game version (players' versions may differ
  // only in the last number, or their copy of the rules could disagree with the host's).
  constructor({ transport, hostName = 'Host', version = '', modeId = MODES[0].id }) {
    super();
    Object.assign(this, { transport, version });
    this.code = null;
    this.modeId = MODES.some((m) => m.id === modeId) ? modeId : MODES[0].id;
    this.nextId = 1;
    // Lobby seats in turn order. kind 'host' (this PC), 'player' (joined), 'bot'.
    this.seats = [{ id: this.nextId++, kind: 'host', name: cleanName(hostName, 'Host'), seat: SEATS[0].id }];
    this.peers = new Map();      // peer → { clientId, name, id } (after hello)
    this.byClient = new Map();   // clientId → lobby seat id
    this.banned = new Set();     // clientIds the host kicked
    this.match = null;           // the running game
    this.remote = new Map();     // seat index → clientId, for players who joined
    this.waiting = null;         // { g, move, resolve, d } while a joined player has the decision
    this.early = null;           // { g, move, index } a pick that arrived before the host waited for it
    this.quiet = false;          // no move messages (simulating the rest of a game)
    this.offs = [];
  }

  async open() {
    const t = this.transport;
    this.offs.push(
      t.on('join', () => {}), // nothing until the player says hello
      t.on('message', ({ peer, data }) => this.#fromPeer(peer, data)),
      t.on('leave', ({ peer }) => this.#left(peer)),
      t.on('closed', ({ reason }) => this.#offline(reason)),
      t.on('link', () => this.emit('change')), // a direct link opened or closed (src/net/direct.js)
    );
    const { code } = await t.open();
    this.code = code;
    this.emit('change');
    return code;
  }

  close() {
    this.offs.forEach((off) => off());
    this.offs = [];
    this.#releaseWait();
    this.transport.close();
  }

  // ── Lobby ──

  get playing() { return !!this.match; }

  lobby() {
    return {
      modeId: this.modeId,
      seats: this.seats.map((s) => ({
        id: s.id, name: s.name, seat: s.seat, kind: s.kind,
        ...(s.kind === 'bot' && s.persona ? { persona: s.persona, level: s.level } : {}),
        color: SEATS.find((x) => x.id === s.seat)?.color,
        connected: s.kind !== 'player' || [...this.peers.values()].some((p) => p.id === s.id),
      })),
    };
  }

  setMode(modeId) {
    if (this.playing || !MODES.some((m) => m.id === modeId)) return;
    this.modeId = modeId;
    this.#lobbyChanged();
  }

  setHostName(name) {
    this.seats[0].name = cleanName(name, 'Host');
    this.#lobbyChanged();
  }

  addBot() {
    if (this.playing || this.seats.length >= MAX_PLAYERS) return false;
    const seat = this.#freeSeat();
    // A personality no other bot here has (src/bots/personas.js), at normal difficulty.
    const used = new Set(this.seats.map((s) => s.persona));
    const free = PERSONAS.filter((p) => !used.has(p.id));
    const persona = (free.length ? free : PERSONAS)[Math.floor(Math.random() * (free.length || PERSONAS.length))];
    this.seats.push({ id: this.nextId++, kind: 'bot', name: this.#botName(persona.id), seat: seat.id, persona: persona.id, level: DEFAULT_LEVEL });
    this.#lobbyChanged();
    return true;
  }

  // Changes a lobby bot's personality and/or difficulty: { persona, level }.
  setBot(id, { persona, level } = {}) {
    const s = this.seats.find((x) => x.id === id && x.kind === 'bot');
    if (!s || this.playing) return;
    if (personaById(persona) && persona !== s.persona) {
      s.persona = persona;
      if (isAutoName(s.name)) s.name = this.#botName(persona, s);
    }
    if (level) s.level = levelById(level).id;
    this.#lobbyChanged();
  }

  // The persona's name, numbered when another seat has it already (DistrictKingBot 2).
  #botName(persona, except = null) {
    const base = personaById(persona).name;
    const names = new Set(this.seats.filter((s) => s !== except).map((s) => s.name));
    for (let n = 1; ; n++) { const name = n === 1 ? base : `${base} ${n}`; if (!names.has(name)) return name; }
  }

  removeBot(id) {
    const k = this.seats.findIndex((s) => s.id === id && s.kind === 'bot');
    if (this.playing || k === -1) return;
    this.seats.splice(k, 1);
    this.#lobbyChanged();
  }

  // Next free colour for a lobby seat.
  cycleColour(id) {
    const s = this.seats.find((x) => x.id === id);
    if (!s || this.playing) return;
    const used = new Set(this.seats.map((x) => x.seat));
    const start = SEATS.findIndex((x) => x.id === s.seat);
    for (let n = 1; n <= SEATS.length; n++) {
      const c = SEATS[(start + n) % SEATS.length];
      if (used.has(c.id)) continue;
      if (s.kind === 'bot' && s.name === `Bot ${SEATS[start].name}`) s.name = `Bot ${c.name}`;
      s.seat = c.id;
      break;
    }
    this.#lobbyChanged();
  }

  // Kicks a joined player (lobby seat id). In a game a bot takes over their seat for good.
  kick(id) {
    const s = this.seats.find((x) => x.id === id && x.kind === 'player');
    if (!s) return;
    this.banned.add(s.clientId);
    this.byClient.delete(s.clientId);
    for (const [peer, p] of this.peers) if (p.id === id) { this.peers.delete(peer); this.transport.kick(peer); }
    if (this.match) {
      const g = this.#seatIndexOf(s.clientId);
      s.kind = 'bot';
      s.name = `${s.name} (bot)`;
      if (g != null) {
        this.remote.delete(g);
        this.match.players[g].bot = true;
        this.match.players[g].name = s.name;
        this.#hostHasIt(g);
        this.#sync(`${s.name.replace(/ \(bot\)$/, '')} was kicked: a bot plays their seat.`);
      }
    } else {
      this.seats = this.seats.filter((x) => x !== s);
    }
    this.#lobbyChanged();
  }

  // Starts the game with the lobby's seats. Returns the Match (the app plays it like a local one,
  // asking waitForPick() whenever isRemote(seat) has the decision).
  start() {
    if (this.playing) return this.match;
    if (this.seats.length < MIN_PLAYERS) throw new Error(`Megacity needs ${MIN_PLAYERS} players`);
    const match = Match.create({
      modeId: this.modeId,
      players: this.seats.map((s) => ({ name: s.name, seat: s.seat, bot: s.kind === 'bot', persona: s.persona, level: s.level })),
    });
    this.remote.clear();
    this.seats.forEach((s, g) => { if (s.kind === 'player') this.remote.set(g, s.clientId); });
    // A joined player who isn't connected right now (dropped in the lobby) starts with a bot.
    for (const [g, clientId] of this.remote) if (!this.#peerOf(clientId)) match.players[g].bot = true;
    this.attach(match);
    for (const [peer, p] of this.peers) this.transport.send(peer, this.#startMsg(p.clientId));
    this.emit('change');
    return match;
  }

  // Follows a Match: every move goes to the players. Also used when the match object is replaced
  // (watching bots play out a simulated end rewinds to a copy).
  attach(match) {
    this.offMove?.();
    this.match = match;
    this.offMove = match.on('move', (r) => {
      if (this.quiet) return;
      this.#broadcast({ t: 'move', events: r.events, log: r.log, ...this.#view() });
    });
  }

  // Quiet while the rest of a game is simulated (thousands of moves); sync() afterwards.
  setQuiet(q, note) { this.quiet = q; if (!q) this.#sync(note); }

  // Back to the lobby after a game (or when the host leaves the game screen).
  endGame() {
    this.#releaseWait();
    this.offMove?.();
    this.offMove = null;
    this.match = null;
    this.remote.clear();
    // Seats a bot took over during the game (kicked players) stay bots.
    this.seats = this.seats.map((s) => (s.kind === 'bot' ? { ...s, name: s.name.replace(/ \(bot\)$/, '') } : s));
    this.#lobbyChanged();
  }

  // ── During a game ──

  isRemote(g) { return this.remote.has(g); }
  isConnected(g) { const c = this.remote.get(g); return !!c && !!this.#peerOf(c); }
  // Lobby seat id of game seat g (for kicking from the game screen).
  lobbyIdOf(g) { return this.seats[g]?.id ?? null; }

  // Resolves with the option the joined player at seat g picks for decision d (checked), or with
  // the bot's pick if they drop out or are kicked meanwhile.
  waitForPick(d) {
    const g = this.match.deciderOf(d);
    const move = this.match.moves;
    return new Promise((resolve) => {
      this.waiting = { g, move, d, resolve };
      const e = this.early;
      this.early = null;
      if (e && e.g === g && e.move === move && this.match.canChoose(e.index, d)) this.#take(e.index);
      else if (!this.isConnected(g) || this.match.players[g].bot) this.#hostHasIt(g);
    });
  }

  #take(index) {
    const w = this.waiting;
    this.waiting = null;
    w?.resolve(index);
  }

  // The seat's player is gone: if they had the decision, the bot picks for them.
  #hostHasIt(g) {
    if (this.waiting?.g === g) this.#take(this.match.autoChoice(this.waiting.d));
  }

  #releaseWait() {
    if (this.waiting && this.match) this.#take(this.match.autoChoice(this.waiting.d));
    this.waiting = null;
    this.early = null;
  }

  // How lobby seat id reaches us: 'direct' | 'trying' | 'relay', or null (not joined / no info).
  linkOf(id) {
    for (const [peer, p] of this.peers) if (p.id === id) return this.transport.linkOf?.(peer) ?? null;
    return null;
  }

  // The connection to the server is gone: bots take every joined seat, the game goes on locally.
  #offline(reason) {
    this.peers.clear();
    if (this.match) {
      for (const g of this.remote.keys()) this.match.players[g].bot = true;
      if (this.waiting) this.#hostHasIt(this.waiting.g);
    }
    this.emit('closed', { reason });
  }

  // ── Messages ──

  #fromPeer(peer, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') return this.#hello(peer, m);
    const p = this.peers.get(peer);
    if (!p) return;
    if (m.t === 'pick') return this.#pick(peer, p, m);
  }

  #hello(peer, m) {
    if (this.peers.has(peer)) return;
    const refuse = (reason) => { this.transport.send(peer, { t: 'refuse', reason }); setTimeout(() => this.transport.kick(peer), 200); };
    if (m.v !== NET_PROTOCOL || (this.version && !canPlayTogether(this.version, m.version))) {
      return refuse(`The host plays version ${this.version || '?'} and you have ${m.version || '?'}. Update the game first.`);
    }
    const clientId = String(m.clientId ?? '').slice(0, 64);
    if (clientId.length < 8) return refuse('Your game sent no player id.');
    if (this.banned.has(clientId)) return refuse('The host removed you from this game.');
    if ([...this.peers.values()].some((p) => p.clientId === clientId)) return refuse('You are already in this game in another window.');
    let s = this.seats.find((x) => x.kind === 'player' && x.clientId === clientId);
    if (!s) {
      if (this.playing) return refuse('That game has already started.');
      if (this.seats.length >= MAX_PLAYERS) {
        // Full: a joining player takes the last bot's seat.
        const bot = this.seats.findLastIndex((x) => x.kind === 'bot');
        if (bot === -1) return refuse('That game is full.');
        this.seats.splice(bot, 1);
      }
      s = { id: this.nextId++, kind: 'player', name: cleanName(m.name, 'Player'), seat: this.#freeSeat().id, clientId };
      this.seats.push(s);
    }
    this.peers.set(peer, { clientId, name: s.name, id: s.id });
    this.byClient.set(clientId, s.id);
    this.transport.send(peer, { t: 'welcome', you: s.id });
    if (this.match) {
      // Back in a running game: their seat is theirs again.
      const g = this.#seatIndexOf(clientId);
      if (g != null) this.match.players[g].bot = false;
      this.transport.send(peer, this.#startMsg(clientId));
      this.#sync(`${s.name} is back.`);
    }
    this.#lobbyChanged();
  }

  #pick(peer, p, m) {
    const nope = (reason) => this.transport.send(peer, { t: 'nope', reason });
    if (!this.match) return nope('No game is running.');
    const g = this.#seatIndexOf(p.clientId);
    const d = this.match.decision();
    const index = Number(m.index);
    if (g == null || !d || this.match.deciderOf(d) !== g) return nope('It is not your turn.');
    if (m.move !== this.match.moves) return nope('That choice is out of date.');
    if (!Number.isInteger(index) || !this.match.canChoose(index, d)) return nope('That option is not available.');
    if (this.waiting?.g === g && this.waiting.move === m.move) this.#take(index);
    else this.early = { g, move: m.move, index }; // the host is still showing the last move
  }

  #left(peer) {
    const p = this.peers.get(peer);
    this.peers.delete(peer);
    if (!p) return;
    if (this.match) {
      const g = this.#seatIndexOf(p.clientId);
      if (g != null) {
        this.match.players[g].bot = true; // a bot plays for them until they come back
        this.#hostHasIt(g);
        this.#sync(`${p.name} lost the connection: a bot plays for them until they are back.`);
      }
    } else {
      // Left the lobby: the seat goes.
      this.seats = this.seats.filter((s) => s.id !== p.id);
      this.byClient.delete(p.clientId);
    }
    this.#lobbyChanged();
  }

  #view() {
    const m = this.match;
    return { players: m.players.map((p) => ({ ...p })), state: publicState(m.state), moves: m.moves };
  }

  #startMsg(clientId) {
    const m = this.match;
    return { t: 'start', you: this.#seatIndexOf(clientId), modeId: m.modeId, rules: m.rules, ...this.#view() };
  }

  #sync(note = '') {
    if (!this.match || this.quiet) return;
    this.#broadcast({ t: 'sync', note, ...this.#view() });
    this.emit('change');
  }

  #broadcast(msg) { for (const peer of this.peers.keys()) this.transport.send(peer, msg); }

  #lobbyChanged() {
    if (!this.match) this.#broadcast({ t: 'lobby', ...this.lobby() });
    this.emit('change');
  }

  #peerOf(clientId) {
    for (const [peer, p] of this.peers) if (p.clientId === clientId) return peer;
    return null;
  }

  #seatIndexOf(clientId) {
    for (const [g, c] of this.remote) if (c === clientId) return g;
    return null;
  }

  #freeSeat() {
    const used = new Set(this.seats.map((s) => s.seat));
    return SEATS.find((s) => !used.has(s.id));
  }
}
