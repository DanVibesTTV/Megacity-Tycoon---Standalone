// A player's side of an online game (see src/net/host.js for the messages). It keeps a read-only
// copy of the host's game (Match.mirror) for the board and the side panel, and sends only the
// option the player picks. The host checks every pick, so changing this copy changes nothing
// in the real game.

import { Emitter } from './transport.js';
import { Match } from '../local/match.js';
import { NET_PROTOCOL } from './host.js';

const ID_KEY = 'megacity.online.clientId';

// A random id this PC keeps, so a dropped connection takes its seat back on rejoining.
export function clientIdFor(storage = globalThis.localStorage) {
  let id = null;
  try { id = storage?.getItem(ID_KEY); } catch { /* blocked */ }
  if (!id || id.length < 16) {
    const a = new Uint8Array(12);
    globalThis.crypto.getRandomValues(a);
    id = [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
    try { storage?.setItem(ID_KEY, id); } catch { /* blocked */ }
  }
  return id;
}

export class OnlineClient extends Emitter {
  constructor({ transport, name, clientId, version = '' }) {
    super();
    Object.assign(this, { transport, name, clientId, version });
    this.you = null;      // lobby seat id
    this.lobby = null;    // latest lobby message
    this.seat = null;     // seat index in the running game (null: watching)
    this.match = null;    // mirror of the host's game
    this.queue = [];      // game messages not yet shown
    this.waiters = [];
    this.closedReason = null;
    this.offs = [];
  }

  // Connects and says hello. Resolves once the host welcomed us; rejects with the reason if the
  // code is wrong, the game is full or has started, the versions differ, or we were kicked.
  async join(code) {
    const t = this.transport;
    let settle = null;
    const welcomed = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    this.offs.push(
      t.on('message', ({ data }) => {
        if (data?.t === 'welcome') { this.you = data.you; settle?.resolve(); settle = null; return; }
        if (data?.t === 'refuse') { settle?.reject(new Error(data.reason)); settle = null; return; }
        this.#fromHost(data);
      }),
      t.on('closed', ({ reason }) => {
        settle?.reject(new Error(reason === 'kicked' ? 'The host removed you from this game.' : reason));
        settle = null;
        this.#closed(reason);
      }),
    );
    await t.connect(code);
    t.send({ t: 'hello', v: NET_PROTOCOL, version: this.version, clientId: this.clientId, name: this.name });
    await welcomed;
  }

  leave() {
    this.offs.forEach((off) => off());
    this.offs = [];
    this.transport.close();
    this.#closed('left');
  }

  get playing() { return !!this.match; }

  // The next game message ({ t: 'start' | 'move' | 'sync' | 'nope' | 'closed', … }), applied to
  // the mirror as it is handed out, so the board can show the moves one after another.
  next() {
    if (this.queue.length) return Promise.resolve(this.#apply(this.queue.shift()));
    if (this.closedReason) return Promise.resolve({ t: 'closed', reason: this.closedReason });
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  // Is a game message waiting? (lets the screen skip a pick that is already out of date)
  get pending() { return this.queue.length > 0; }

  // Sends the option the player picked for the current decision.
  pick(index) {
    if (!this.match) return;
    this.transport.send({ t: 'pick', move: this.match.moves, index });
  }

  #fromHost(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'lobby') {
      this.lobby = m;
      this.emit('lobby', m);
      // During a game, the lobby means the host ended it: the game screen hears it in turn.
      if (this.match || this.queue.some((q) => q.t === 'start')) this.#push({ t: 'lobby' });
      return;
    }
    if (m.t === 'start' || m.t === 'move' || m.t === 'sync' || m.t === 'nope') this.#push(m);
    if (m.t === 'start') this.emit('starting', m); // the lobby screen hands over to the game screen
  }

  #push(m) {
    const w = this.waiters.shift();
    if (w) w(this.#apply(m));
    else this.queue.push(m);
  }

  #apply(m) {
    if (m.t === 'start') {
      this.seat = m.you;
      this.match = Match.mirror({ players: m.players, modeId: m.modeId, rules: m.rules, state: m.state });
      this.match.moves = m.moves;
    } else if ((m.t === 'move' || m.t === 'sync') && this.match) {
      this.match.updateMirror({ players: m.players, state: m.state, moves: m.moves });
    } else if (m.t === 'lobby') {
      this.match = null;
      this.seat = null;
    }
    return m;
  }

  #closed(reason) {
    if (this.closedReason) return;
    this.closedReason = reason;
    for (const w of this.waiters.splice(0)) w({ t: 'closed', reason });
    this.emit('closed', { reason });
  }
}
