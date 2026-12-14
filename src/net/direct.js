// Direct links between PCs (WebRTC data channels), with the relay as the way in and the backup.
//
// Players always connect through the relay first: it turns the 6-digit code into the right host
// and carries the first messages. Over that connection the two PCs then exchange WebRTC offers
// and network candidates and try to open a direct data channel. If it opens, game messages move
// to it (faster, and the relay carries almost nothing); if it never opens (some routers and
// mobile hotspots block it) or breaks, messages simply keep going through the relay.
//
// Both wrappers have the transport interface of src/net/transport.js, so OnlineHost and
// OnlineClient don't know which way a message went. Every message carries a sequence number,
// so switching paths mid-game can't change the order in which messages arrive.
//
// What it costs: a direct link lets the two PCs see each other's IP address (as in any
// peer-to-peer game). STUN servers (below) only tell each PC its public address; no game data
// goes through them.

import { Emitter } from './transport.js';

export const STUN_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const LINK_TIMEOUT_MS = 15000;

// One link to one other PC: in-order delivery over relay or data channel, whichever is up.
class Link {
  constructor({ relaySend, deliver, onState }) {
    Object.assign(this, { relaySend, deliver, onState });
    this.out = 0;          // next sequence number we send
    this.in = 0;           // next sequence number we deliver
    this.held = new Map(); // seq → data, arrived early by the other path
    this.pc = null;
    this.dc = null;
    this.state = 'relay';  // 'relay' | 'trying' | 'direct'
  }

  send(data) {
    const m = { s: this.out++, d: data };
    if (this.dc?.readyState === 'open') {
      try { this.dc.send(JSON.stringify(m)); return; } catch { /* fall back to the relay */ }
    }
    this.relaySend({ _seq: m });
  }

  // A sequenced message from either path.
  receive(m) {
    if (!m || typeof m.s !== 'number' || m.s < this.in) return;
    this.held.set(m.s, m.d);
    while (this.held.has(this.in)) {
      const d = this.held.get(this.in);
      this.held.delete(this.in);
      this.in++;
      this.deliver(d);
    }
  }

  useChannel(dc) {
    this.dc = dc;
    dc.onmessage = (e) => { try { this.receive(JSON.parse(e.data)); } catch { /* not ours */ } };
    dc.onopen = () => this.#set('direct');
    dc.onclose = () => { if (this.dc === dc) { this.dc = null; this.#set('relay'); } };
    if (dc.readyState === 'open') this.#set('direct');
  }

  watch(pc) {
    this.pc = pc;
    this.#set('trying');
    pc.onicecandidate = (e) => { if (e.candidate) this.relaySend({ _rtc: 'ice', c: e.candidate.toJSON?.() ?? e.candidate }); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { this.dc = null; this.#set('relay'); }
    };
    this.timer = setTimeout(() => { if (this.state === 'trying') { this.close(); } }, LINK_TIMEOUT_MS);
  }

  async signal(m) {
    const pc = this.pc;
    if (!pc) return;
    try {
      if (m._rtc === 'answer') { await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await this.flushIce(); }
      else if (m._rtc === 'ice' && m.c) {
        if (!pc.remoteDescription) (this.earlyIce ??= []).push(m.c); // before the offer/answer is in
        else await pc.addIceCandidate(m.c);
      }
    } catch { /* a stale candidate; the relay still works */ }
  }

  async flushIce() {
    const list = this.earlyIce ?? [];
    this.earlyIce = [];
    for (const c of list) { try { await this.pc?.addIceCandidate(c); } catch { /* stale */ } }
  }

  #set(state) {
    if (state === this.state) return;
    this.state = state;
    this.onState?.(state);
  }

  close() {
    clearTimeout(this.timer);
    try { this.dc?.close(); } catch { /* closed */ }
    try { this.pc?.close(); } catch { /* closed */ }
    this.dc = null;
    this.pc = null;
    this.#set('relay');
  }
}

const rtcAvailable = (RTC) => typeof RTC === 'function';

// Host side: wraps the relay host transport. Offers a direct link to each player who joins.
export class DirectHost extends Emitter {
  constructor(inner, { RTC = globalThis.RTCPeerConnection, iceServers = STUN_SERVERS } = {}) {
    super();
    Object.assign(this, { inner, RTC, iceServers });
    this.links = new Map(); // peer → Link
    inner.on('join', ({ peer }) => { this.#link(peer); this.emit('join', { peer }); });
    inner.on('message', ({ peer, data }) => this.#fromRelay(peer, data));
    inner.on('leave', ({ peer }) => { this.links.get(peer)?.close(); this.links.delete(peer); this.emit('leave', { peer }); });
    inner.on('closed', (e) => { for (const l of this.links.values()) l.close(); this.links.clear(); this.emit('closed', e); });
  }

  get code() { return this.inner.code; }
  open() { return this.inner.open(); }
  send(peer, data) { this.links.get(peer)?.send(data); }
  kick(peer) { this.links.get(peer)?.close(); this.links.delete(peer); this.inner.kick(peer); }
  close() { for (const l of this.links.values()) l.close(); this.links.clear(); this.inner.close(); }
  // 'direct' | 'trying' | 'relay' for each peer (the lobby shows it).
  linkOf(peer) { return this.links.get(peer)?.state ?? null; }

  #link(peer) {
    const link = new Link({
      relaySend: (m) => this.inner.send(peer, m),
      deliver: (data) => this.emit('message', { peer, data }),
      onState: () => this.emit('link', { peer, state: link.state }),
    });
    this.links.set(peer, link);
    if (!rtcAvailable(this.RTC)) return;
    let pc;
    try { pc = new this.RTC({ iceServers: this.iceServers }); } catch { return; }
    link.watch(pc);
    link.useChannel(pc.createDataChannel('game', { ordered: true }));
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer).then(() => offer))
      .then((offer) => this.inner.send(peer, { _rtc: 'offer', sdp: offer.sdp }))
      .catch(() => link.close());
  }

  #fromRelay(peer, data) {
    const link = this.links.get(peer);
    if (!link || !data || typeof data !== 'object') return;
    if (data._seq) link.receive(data._seq);
    else if (data._rtc) link.signal(data);
  }
}

// Player side: wraps the relay client transport. Answers the host's offer of a direct link.
export class DirectClient extends Emitter {
  constructor(inner, { RTC = globalThis.RTCPeerConnection, iceServers = STUN_SERVERS } = {}) {
    super();
    Object.assign(this, { inner, RTC, iceServers });
    this.link = null;
    inner.on('message', ({ data }) => this.#fromRelay(data));
    inner.on('closed', (e) => { this.link?.close(); this.emit('closed', e); });
  }

  get state() { return this.link?.state ?? 'relay'; }

  async connect(code) {
    this.link = new Link({
      relaySend: (m) => this.inner.send(m),
      deliver: (data) => this.emit('message', { data }),
      onState: (state) => this.emit('link', { state }),
    });
    await this.inner.connect(code);
  }

  send(data) { this.link?.send(data); }
  close() { this.link?.close(); this.inner.close(); }

  async #fromRelay(data) {
    const link = this.link;
    if (!link || !data || typeof data !== 'object') return;
    if (data._seq) return link.receive(data._seq);
    if (data._rtc === 'offer') {
      if (!rtcAvailable(this.RTC) || link.pc) return;
      try {
        const pc = new this.RTC({ iceServers: this.iceServers });
        link.watch(pc);
        pc.ondatachannel = (e) => link.useChannel(e.channel);
        await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
        await link.flushIce();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.inner.send({ _rtc: 'answer', sdp: answer.sdp });
      } catch {
        link.close();
      }
    } else if (data._rtc === 'ice') link.signal(data);
  }
}
