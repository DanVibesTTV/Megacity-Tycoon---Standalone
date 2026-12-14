// The relay transport (see src/net/transport.js for the interface): WebSockets to a code relay
// (tools/relay/code-relay.mjs). The host's PC and the players' PCs only ever connect out to the
// relay, so nobody has to open router ports, and nobody sees anybody else's IP address.
//
// Relay wire format (JSON text messages):
//   host   /ws/room/host?v=1             relay → host: { t: 'room', code }
//                                         relay → host: { t: 'join', peer } · { t: 'msg', peer, data } · { t: 'leave', peer }
//                                         host → relay: { t: 'to', peer, data } · { t: 'kick', peer }
//   player /ws/room/join?v=1&code=NNNNNN  relay → player: { t: 'ok' }, then { t: 'msg', data }
//                                         player → relay: { t: 'msg', data }
// The relay closes a player's socket with a 44xx code and a reason ("no game with that code",
// "kicked", "game is full", "too many tries") or 4001 'kicked' / 4002 'host left' later on.

import { Emitter, cleanCode } from './transport.js';

export const RELAY_PROTOCOL = 1;
export const DEFAULT_RELAY = 'wss://games.danvibes.net';

const wsUrl = (base, path) => `${String(base || DEFAULT_RELAY).trim().replace(/\/+$/, '').replace(/^http/, 'ws')}${path}`;

export class RelayHost extends Emitter {
  constructor({ server = DEFAULT_RELAY, WebSocketImpl = globalThis.WebSocket } = {}) {
    super();
    Object.assign(this, { server, WebSocketImpl });
    this.ws = null;
    this.code = null;
  }

  open() {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = this.ws = new this.WebSocketImpl(wsUrl(this.server, `/ws/room/host?v=${RELAY_PROTOCOL}`)); } catch (err) { reject(err); return; }
      let opened = false;
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'room') { opened = true; this.code = m.code; resolve({ code: m.code }); }
        else if (m.t === 'join') this.emit('join', { peer: m.peer });
        else if (m.t === 'msg') this.emit('message', { peer: m.peer, data: m.data });
        else if (m.t === 'leave') this.emit('leave', { peer: m.peer });
      };
      ws.onclose = (e) => {
        if (this.ws !== ws) return;
        this.ws = null;
        const reason = e.reason || 'connection lost';
        if (!opened) reject(new Error(e.code === 1006 ? 'could not reach the server' : reason));
        else this.emit('closed', { reason });
      };
      ws.onerror = () => {}; // onclose follows with the details
    });
  }

  #out(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(peer, data) { this.#out({ t: 'to', peer, data }); }
  kick(peer) { this.#out({ t: 'kick', peer }); }
  close() { const ws = this.ws; this.ws = null; try { ws?.close(1000, 'host left'); } catch { /* already closed */ } }
}

export class RelayClient extends Emitter {
  constructor({ server = DEFAULT_RELAY, WebSocketImpl = globalThis.WebSocket } = {}) {
    super();
    Object.assign(this, { server, WebSocketImpl });
    this.ws = null;
  }

  connect(code) {
    const c = cleanCode(code);
    if (!c) return Promise.reject(new Error('invite codes have 6 digits'));
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = this.ws = new this.WebSocketImpl(wsUrl(this.server, `/ws/room/join?v=${RELAY_PROTOCOL}&code=${c}`)); } catch (err) { reject(err); return; }
      let ok = false;
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'ok') { ok = true; resolve(); }
        else if (m.t === 'msg') this.emit('message', { data: m.data });
      };
      ws.onclose = (e) => {
        if (this.ws !== ws) return;
        this.ws = null;
        const reason = e.code === 4001 ? 'kicked' : e.code === 4002 ? 'host left' : e.reason || (e.code === 1006 ? 'could not reach the server' : 'connection lost');
        if (!ok) reject(new Error(reason));
        else this.emit('closed', { reason });
      };
      ws.onerror = () => {};
    });
  }

  send(data) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'msg', data })); }
  close() { const ws = this.ws; this.ws = null; try { ws?.close(1000, 'left'); } catch { /* already closed */ } }
}
