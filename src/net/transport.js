// How online games move messages between the host's PC and the players who joined it.
//
// The game never talks to a network API directly: src/net/host.js and src/net/client.js only use
// the small interface below, so the way PCs reach each other can change without touching the
// rules or the screens. Today there are two:
//
//   memory — host and players in the same program (tests, and trying the lobby on one PC).
//   relay  — src/net/relay-transport.js: WebSockets through a code relay (tools/relay/), which
//            hands out the 6-digit invite codes and passes messages along. It stores nothing and
//            runs no game: the host's PC does.
//
// A Steam build can add a third (Steam lobbies / Steam networking) with the same interface.
//
// Host side (an Emitter):
//   open() → Promise<{ code }>     the invite code players type in
//   send(peer, data)                data: any JSON-safe value
//   kick(peer)                      disconnects the peer; the relay keeps them out of this room
//   close()
//   events: 'join' { peer } · 'message' { peer, data } · 'leave' { peer } · 'closed' { reason }
//
// Player side (an Emitter):
//   connect(code) → Promise         rejects with Error(reason) if there is no such game
//   send(data)    close()
//   events: 'message' { data } · 'closed' { reason }   (reason 'kicked' when the host kicked us)

export class Emitter {
  #on = new Map();
  on(type, fn) {
    if (!this.#on.has(type)) this.#on.set(type, new Set());
    this.#on.get(type).add(fn);
    return () => this.#on.get(type)?.delete(fn);
  }
  emit(type, data) { for (const fn of [...(this.#on.get(type) ?? [])]) fn(data); }
}

export const CODE_DIGITS = 6;

// "482 913", "482-913", " 482913 " → "482913"; anything else → null.
export function cleanCode(text) {
  const digits = String(text ?? '').replace(/[\s-]/g, '');
  return new RegExp(`^\\d{${CODE_DIGITS}}$`).test(digits) ? digits : null;
}

// "482913" → "482 913" (easier to read out over voice chat).
export function formatCode(code) {
  const c = cleanCode(code);
  return c ? `${c.slice(0, 3)} ${c.slice(3)}` : '';
}

// A random code from 100000 to 999999 (no leading zero, so it never looks five digits long).
export function randomCode(random = cryptoRandom) {
  return String(100000 + Math.floor(random() * 900000));
}

function cryptoRandom() {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}

// ── In-memory network ──
// createMemoryNetwork() → { host(): HostTransport, client(): ClientTransport }
// Messages are copied through JSON and delivered asynchronously, like a real network.

export function createMemoryNetwork() {
  const rooms = new Map(); // code → MemoryHost
  let nextPeer = 1;
  const later = (fn) => setTimeout(fn, 0);

  class MemoryHost extends Emitter {
    constructor() { super(); this.peers = new Map(); this.code = null; this.banned = new Set(); }
    async open() {
      do this.code = randomCode(Math.random); while (rooms.has(this.code));
      rooms.set(this.code, this);
      return { code: this.code };
    }
    send(peer, data) {
      const c = this.peers.get(peer);
      if (c) { const text = JSON.stringify(data); later(() => c.emit('message', { data: JSON.parse(text) })); }
    }
    kick(peer) {
      const c = this.peers.get(peer);
      if (!c) return;
      this.banned.add(c.who);
      this.peers.delete(peer);
      later(() => { c.room = null; c.emit('closed', { reason: 'kicked' }); this.emit('leave', { peer }); });
    }
    close() {
      rooms.delete(this.code);
      for (const c of this.peers.values()) later(() => { c.room = null; c.emit('closed', { reason: 'host left' }); });
      this.peers.clear();
    }
  }

  class MemoryClient extends Emitter {
    // who: stands in for the PC's address (a kicked PC can't come back to the same room).
    constructor(who = `pc${nextPeer}`) { super(); this.who = who; this.room = null; this.peer = null; }
    async connect(code) {
      const room = rooms.get(cleanCode(code));
      if (!room) throw new Error('no game with that code');
      if (room.banned.has(this.who)) throw new Error('kicked');
      this.room = room;
      this.peer = `p${nextPeer++}`;
      room.peers.set(this.peer, this);
      later(() => room.emit('join', { peer: this.peer }));
    }
    send(data) {
      const room = this.room;
      const peer = this.peer;
      if (!room) return;
      const text = JSON.stringify(data);
      later(() => { if (room.peers.get(peer) === this) room.emit('message', { peer, data: JSON.parse(text) }); });
    }
    close() {
      const room = this.room;
      if (!room) return;
      this.room = null;
      room.peers.delete(this.peer);
      later(() => room.emit('leave', { peer: this.peer }));
    }
  }

  return { host: () => new MemoryHost(), client: (who) => new MemoryClient(who), rooms };
}
