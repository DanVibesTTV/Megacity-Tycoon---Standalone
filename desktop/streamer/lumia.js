// Lumia Stream for Streamer Mode. Two separate links, both to this PC only (127.0.0.1):
//
// 1. The "Stream Board Games" Lumia plugin (Twitch-Board-Games/lumia-plugin, from the Lumia
//    marketplace) runs a small alert server, default port 39250. Each game moment is POSTed to
//    /alert as { key, vars, title, text } and fires as a Lumia alert. No key needed.
// 2. Lumia's own API (Lumia → Settings → API, default port 39231) with the API key: used for the
//    "Who wins?" Twitch prediction and chat messages through Lumia.
//    IMPORTANT: Lumia runs every JSON message sent on this socket as a command. Only real
//    commands go out here, never pings.
//
// The API key is only put into the socket URL; it is never logged or shown in a status line.

const HOST = '127.0.0.1';

class Emitter {
  #h = new Map();
  on(e, fn) { (this.#h.get(e) ?? this.#h.set(e, new Set()).get(e)).add(fn); return () => this.#h.get(e)?.delete(fn); }
  emit(e, ...a) { for (const fn of this.#h.get(e) ?? []) { try { fn(...a); } catch (err) { console.error('[lumia] handler failed', err?.message); } } }
}

// ── the plugin's alert server ──

export class LumiaPlugin extends Emitter {
  constructor({ port, fetch = globalThis.fetch, now = () => Date.now(), retryMs = 30000 }) {
    super();
    Object.assign(this, { port, fetch, now, retryMs });
    this.status = { state: 'unknown', version: null, detail: '' }; // unknown | found | missing
    this.downUntil = 0;
  }

  get base() { return `http://${HOST}:${this.port}`; }
  get found() { return this.status.state === 'found'; }

  setPort(port) {
    if (port === this.port) return;
    this.port = port;
    this.downUntil = 0;
    this.check();
  }

  #set(state, version = null, detail = '') {
    const next = { state, version, detail };
    if (JSON.stringify(next) === JSON.stringify(this.status)) return;
    this.status = next;
    this.emit('change');
  }

  // GET /health: is the plugin running (and which version)?
  async check() {
    try {
      const res = await this.fetch(`${this.base}/health`, { signal: AbortSignal.timeout(2000) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) throw new Error(`HTTP ${res.status}`);
      this.downUntil = 0;
      this.#set('found', body.version ?? null);
      return true;
    } catch (err) {
      this.downUntil = this.now() + this.retryMs;
      this.#set('missing', null, why(err, this.port));
      return false;
    }
  }

  // Sends one alert. false when the plugin isn't there (then it is asked again after retryMs).
  async alert(key, vars, { title = '', text = '' } = {}) {
    if (this.now() < this.downUntil) return false;
    try {
      const res = await this.fetch(`${this.base}/alert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-BoardGames': '1' },
        body: JSON.stringify({ key, vars, title, text }),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return false;
      if (!this.found) this.check();
      return true;
    } catch (err) {
      this.downUntil = this.now() + this.retryMs;
      this.#set('missing', null, why(err, this.port));
      return false;
    }
  }
}

// A short reason the plugin could not be reached, for the Streamer Mode tab.
function why(err, port) {
  const code = err?.cause?.code ?? err?.code ?? '';
  if (code === 'ECONNREFUSED') return `nothing is listening on port ${port}`;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return `port ${port} did not answer in time`;
  if (/^HTTP \d+/.test(err?.message ?? '')) return `port ${port} answered ${err.message}, but not as the plugin`;
  return `port ${port}: ${code || err?.message || 'no answer'}`;
}

// ── Lumia's API (needs the API key) ──

export class LumiaApi extends Emitter {
  constructor({ port, WebSocketImpl = globalThis.WebSocket }) {
    super();
    Object.assign(this, { port, WebSocketImpl });
    this.token = null;
    this.status = { state: 'off', detail: '' }; // off | connecting | connected | error
    this.outcomes = [];
    this.retry = 0;
  }

  get connected() { return this.status.state === 'connected' && this.ws?.readyState === 1; }

  #set(state, detail = '') {
    if (state === this.status.state && detail === this.status.detail) return;
    this.status = { state, detail };
    this.emit('change');
  }

  // Connects with this key (null = disconnect). Port changes reconnect too.
  configure({ token = this.token, port = this.port } = {}) {
    const same = token === this.token && port === this.port;
    this.token = token;
    this.port = port;
    if (same && (this.ws || !token)) return;
    this.#close();
    if (!token) { this.#set('off'); return; }
    this.retry = 0;
    this.#connect();
  }

  #connect() {
    if (!this.token || !this.WebSocketImpl) return;
    this.#set('connecting', `port ${this.port}`);
    let ws;
    try {
      ws = new this.WebSocketImpl(`ws://${HOST}:${this.port}/api?token=${encodeURIComponent(this.token)}&name=MegacityTycoon`);
    } catch {
      this.#set('error', 'could not open the connection');
      this.#later();
      return;
    }
    this.ws = ws;
    ws.onopen = () => { if (this.ws === ws) { this.retry = 0; this.#set('connected'); } };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.status.state !== 'error') this.#set('error', 'Lumia Stream is not running, or the API key is wrong');
      this.#later();
    };
    ws.onerror = () => { if (this.ws === ws) this.#set('error', 'Lumia Stream is not running, or the API key is wrong'); };
    ws.onmessage = () => {}; // nothing to read: Streamer Mode only sends
  }

  #later() {
    clearTimeout(this.timer);
    if (!this.token) return;
    this.retry = Math.min(this.retry + 1, 5);
    this.timer = setTimeout(() => this.#connect(), 2000 * 2 ** (this.retry - 1)); // 2 s … 32 s
    this.timer.unref?.();
  }

  #close() {
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* already closed */ }
  }

  #send(body) {
    if (!this.connected) throw new Error('Lumia Stream is not connected');
    this.ws.send(JSON.stringify(body));
  }

  // Twitch prediction through Lumia. Lumia splits outcomes on commas and resolves by title.
  predict(action, { title, outcomes, seconds, index } = {}) {
    if (action === 'create') {
      this.outcomes = outcomes.map((o) => String(o).replace(/,/g, ' '));
      this.#send({ type: 'create-prediction', params: { name: String(title).slice(0, 45), value: this.outcomes.join(','), duration: seconds, platform: 'twitch' } });
    } else if (action === 'resolve') {
      this.#send({ type: 'end-prediction', params: { name: 'RESOLVED', value: this.outcomes[index], platform: 'twitch' } });
    } else if (action === 'cancel') {
      this.#send({ type: 'end-prediction', params: { name: 'CANCELED', platform: 'twitch' } });
    }
    return { ok: true };
  }

  sendChat(text) {
    this.#send({ type: 'chatbot-message', params: { value: String(text).slice(0, 500), platform: 'twitch' } });
    return { ok: true };
  }

  close() { this.token = null; this.#close(); this.#set('off'); }
}
