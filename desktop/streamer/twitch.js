// Twitch for Streamer Mode, when Lumia Stream isn't there: log in, post game moments in chat,
// run the "Who wins?" prediction. Ported from the companion app of Twitch-Board-Games
// (app/twitch.mjs), without reading chat: the standalone game is played with the mouse.
//
// Login: OAuth device code flow (https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/#device-code-grant-flow).
//   The streamer opens twitch.tv/activate and types a short code. Needs the client ID of a Twitch
//   app registered as a *Public* client (client IDs aren't secret; public clients have no secret
//   and refresh tokens without one).
// Accounts: the streamer (required: predictions, chat) and optionally a bot account that posts
//   the game's chat messages. Without a bot, messages come from the streamer.
// Chat out:    Helix POST /chat/messages
// Predictions: Helix /predictions (Affiliate or Partner channels only)
//
// Tokens live in the encrypted SecretStore (secrets.js). Nothing here logs a token.

export const SCOPES = ['user:write:chat', 'channel:manage:predictions'];
export const BOT_SCOPES = ['user:write:chat'];
const ID = 'https://id.twitch.tv/oauth2';
const HELIX = 'https://api.twitch.tv/helix';

class Emitter {
  #h = new Map();
  on(e, fn) { (this.#h.get(e) ?? this.#h.set(e, new Set()).get(e)).add(fn); return () => this.#h.get(e)?.delete(fn); }
  emit(e, ...a) { for (const fn of this.#h.get(e) ?? []) { try { fn(...a); } catch (err) { console.error('[twitch] handler failed', err?.message); } } }
}

const form = (obj) => new URLSearchParams(obj);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One logged-in Twitch account: device code login, token refresh, validation.
export class Account extends Emitter {
  // store: { loadAuth(kind), saveAuth(auth|null, kind) }
  constructor({ kind, scopes, store, clientId, fetch }) {
    super();
    Object.assign(this, { kind, scopes, store, clientId, fetch });
    this.auth = null;      // { access_token, refresh_token, login, user_id }
    this.pending = null;   // device code login in progress
  }

  get login() { return this.auth?.login ?? null; }
  get userId() { return this.auth?.user_id ?? null; }

  async load() {
    this.auth = await this.store.loadAuth(this.kind);
    return this.auth ? this.validate() : false;
  }

  // Returns { user_code, verification_uri, expires_in } right away; emits 'login' or 'loginFailed' later.
  async startLogin() {
    if (!this.clientId) throw new Error('No Twitch client ID set up');
    const res = await this.fetch(`${ID}/device`, { method: 'POST', body: form({ client_id: this.clientId, scopes: this.scopes.join(' ') }) });
    const dev = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dev.message ?? `Twitch said ${res.status}`);
    this.pending = dev;
    this.#poll(dev).catch((err) => { if (this.pending === dev) this.pending = null; this.emit('loginFailed', err.message); });
    return { user_code: dev.user_code, verification_uri: dev.verification_uri, expires_in: dev.expires_in };
  }

  async #poll(dev) {
    const until = Date.now() + dev.expires_in * 1000;
    let wait = (dev.interval ?? 5) * 1000;
    while (Date.now() < until && this.pending === dev) {
      await sleep(wait);
      if (this.pending !== dev) return;
      const res = await this.fetch(`${ID}/token`, {
        method: 'POST',
        body: form({ client_id: this.clientId, scopes: this.scopes.join(' '), device_code: dev.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        this.pending = null;
        this.auth = { access_token: body.access_token, refresh_token: body.refresh_token };
        if (await this.validate()) this.emit('login', this.login);
        else this.emit('loginFailed', 'Twitch did not accept the new login');
        return;
      }
      const msg = String(body.message ?? '');
      if (msg.includes('slow_down')) wait += 5000;
      else if (!msg.includes('authorization_pending')) throw new Error(`login failed: ${msg || res.status}`);
    }
    if (this.pending === dev) throw new Error('the login code ran out, try again');
  }

  cancelLogin() { this.pending = null; }

  async logout() {
    this.pending = null;
    const token = this.auth?.access_token;
    this.auth = null;
    await this.store.saveAuth(null, this.kind);
    if (token) this.fetch(`${ID}/revoke`, { method: 'POST', body: form({ client_id: this.clientId, token }) }).catch(() => {});
  }

  // Checks the token (refreshing it if needed) and learns whose it is. Returns false (and forgets
  // the login) when it is no longer valid; throws when Twitch can't be reached.
  async validate() {
    if (!this.auth) return false;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.fetch(`${ID}/validate`, { headers: { Authorization: `OAuth ${this.auth.access_token}` } });
      if (res.ok) {
        const v = await res.json();
        this.missingScopes = this.scopes.filter((s) => !v.scopes?.includes(s));
        Object.assign(this.auth, { login: v.login, user_id: v.user_id });
        await this.store.saveAuth(this.auth, this.kind);
        return true;
      }
      if (res.status !== 401 || attempt > 0 || !(await this.refresh())) break;
    }
    await this.store.saveAuth(null, this.kind);
    this.auth = null;
    return false;
  }

  async refresh() {
    if (!this.auth?.refresh_token) return false;
    this.refreshing ??= (async () => {
      const res = await this.fetch(`${ID}/token`, {
        method: 'POST',
        body: form({ client_id: this.clientId, grant_type: 'refresh_token', refresh_token: this.auth.refresh_token }),
      });
      if (!res.ok) return false;
      const body = await res.json();
      // Refresh tokens are single-use: always keep the new one.
      Object.assign(this.auth, { access_token: body.access_token, refresh_token: body.refresh_token ?? this.auth.refresh_token });
      await this.store.saveAuth(this.auth, this.kind);
      return true;
    })().catch(() => false).finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async helix(method, path, body) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!this.auth) throw new Error(`${this.kind === 'bot' ? 'bot account' : 'Twitch'} not logged in`);
      const res = await this.fetch(`${HELIX}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.auth.access_token}`, 'Client-Id': this.clientId, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401 && attempt === 0 && (await this.refresh())) continue;
      const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(`Twitch ${method} ${path.split('?')[0]}: ${data.message ?? res.status}`);
        err.status = res.status;
        throw err;
      }
      return data;
    }
    throw new Error('Twitch login expired');
  }
}

// Streamer account + optional bot account. Emits 'change' whenever state() changes.
export class Twitch extends Emitter {
  constructor({ store, clientId, fetch = globalThis.fetch }) {
    super();
    Object.assign(this, { store, clientId, fetch });
    const common = { store, clientId, fetch };
    this.main = new Account({ kind: 'main', scopes: SCOPES, ...common });
    this.bot = new Account({ kind: 'bot', scopes: BOT_SCOPES, ...common });
    this.mainState = { state: 'logged-out', detail: '' };
    this.botState = { state: 'none', detail: '' };
    this.code = { main: null, bot: null };  // device code being shown: { user_code, verification_uri }
    this.prediction = null;                // { id, outcomes: [{ id, title }] }

    this.main.on('login', () => { this.code.main = null; this.#afterMainLogin(); });
    this.main.on('loginFailed', (msg) => { this.code.main = null; this.#set('main', 'logged-out', msg); });
    this.bot.on('login', () => { this.code.bot = null; this.#checkBot(); });
    this.bot.on('loginFailed', (msg) => { this.code.bot = null; this.#set('bot', 'none', msg); });
  }

  setClientId(id) {
    this.clientId = id;
    this.main.clientId = id;
    this.bot.clientId = id;
  }

  #set(which, state, detail = '') {
    if (which === 'main') this.mainState = { state, detail };
    else this.botState = { state, detail };
    this.emit('change');
  }

  // What the Streamer Mode tab shows. No tokens.
  state() {
    return {
      main: { ...this.mainState, login: this.main.login, code: this.code.main, missingScopes: this.main.missingScopes ?? [] },
      bot: { ...this.botState, login: this.bot.login, code: this.code.bot },
    };
  }

  get connected() { return this.mainState.state === 'connected' && !!this.main.auth; }

  async start() {
    try {
      if (await this.main.load()) this.#afterMainLogin();
      else this.#set('main', 'logged-out');
    } catch (err) {
      this.#set('main', 'error', `can't reach Twitch (${err.message}), trying again soon`);
      clearTimeout(this.retryStart);
      this.retryStart = setTimeout(() => this.start(), 30000);
      this.retryStart.unref?.();
      return;
    }
    try {
      if (await this.bot.load()) await this.#checkBot();
    } catch (err) {
      this.#set('bot', 'error', `can't reach Twitch (${err.message})`);
    }
  }

  async login() {
    const code = await this.main.startLogin();
    this.code.main = { user_code: code.user_code, verification_uri: code.verification_uri };
    this.#set('main', 'logging-in', '');
    return code;
  }

  async loginBot() {
    if (!this.main.auth) throw new Error('log in with your streaming account first');
    const code = await this.bot.startLogin();
    this.code.bot = { user_code: code.user_code, verification_uri: code.verification_uri };
    this.#set('bot', 'logging-in', '');
    return code;
  }

  cancelLogin(which) {
    const acc = which === 'bot' ? this.bot : this.main;
    acc.cancelLogin();
    this.code[which === 'bot' ? 'bot' : 'main'] = null;
    if (which === 'bot') this.#set('bot', this.bot.auth ? 'connected' : 'none');
    else this.#set('main', this.main.auth ? 'connected' : 'logged-out');
  }

  async logout() {
    clearInterval(this.validateTimer);
    await this.main.logout();
    await this.bot.logout(); // the bot only posts for this streamer's channel
    this.prediction = null;
    this.mainState = { state: 'logged-out', detail: '' };
    this.#set('bot', 'none');
  }

  async logoutBot() {
    await this.bot.logout();
    this.#set('bot', 'none');
  }

  #afterMainLogin() {
    clearInterval(this.validateTimer);
    // Twitch asks apps to validate tokens hourly.
    this.validateTimer = setInterval(() => this.#revalidate(), 60 * 60 * 1000);
    this.validateTimer.unref?.();
    this.#set('main', 'connected', this.main.missingScopes?.length ? 'log in again to allow predictions and chat' : '');
    if (this.bot.auth) this.#checkBot();
  }

  async #revalidate() {
    try {
      if (!(await this.main.validate())) this.#set('main', 'logged-out', 'the login ran out, log in again');
      if (this.bot.auth && !(await this.bot.validate())) this.#set('bot', 'none', 'the bot login ran out, connect it again');
    } catch { /* offline for a moment: try again next hour */ }
  }

  // The bot must be a different account than the streamer's.
  async #checkBot() {
    if (this.bot.userId && this.main.userId && this.bot.userId === this.main.userId) {
      await this.bot.logout();
      this.#set('bot', 'none', `that was your streaming account (${this.main.login}). Open the link in a private window and log in as the bot there`);
      return;
    }
    this.#set('bot', 'connected');
  }

  // Sends as the bot when one is connected, otherwise as the streamer. If the bot can't post
  // (banned, timed out, chat restrictions), the message goes out from the streamer instead.
  async sendChat(text) {
    const message = String(text).slice(0, 500);
    if (this.botState.state === 'connected' && this.bot.auth) {
      try {
        return await this.#send(this.bot, message);
      } catch (err) {
        if (err.status === 401) this.#set('bot', 'none', 'bot login ran out, connect it again');
        else this.#set('bot', 'connected', `last message failed (${err.message}), sent from your account instead`);
      }
    }
    return this.#send(this.main, message);
  }

  async #send(account, message) {
    const data = await account.helix('POST', '/chat/messages', { broadcaster_id: this.main.userId, sender_id: account.userId, message });
    const result = data.data?.[0];
    if (result && !result.is_sent) throw new Error(`chat message dropped: ${result.drop_reason?.message ?? 'unknown reason'}`);
    return { ok: true, from: account.login };
  }

  // Predictions (always the streamer's account).
  async predict(action, { title, outcomes, seconds, index } = {}) {
    const id = this.main.userId;
    if (action === 'create') {
      const body = {
        broadcaster_id: id,
        title: String(title).slice(0, 45),
        outcomes: outcomes.slice(0, 10).map((t) => ({ title: String(t).slice(0, 25) })),
        prediction_window: Math.max(30, Math.min(1800, Math.round(seconds ?? 60))),
      };
      const p = (await this.main.helix('POST', '/predictions', body)).data?.[0];
      this.prediction = p ? { id: p.id, outcomes: p.outcomes } : null;
      return { ok: true };
    }
    if (!this.prediction) return { ok: false, detail: 'no prediction running' };
    const patch = { broadcaster_id: id, id: this.prediction.id };
    if (action === 'cancel') patch.status = 'CANCELED';
    else if (action === 'resolve') {
      const outcome = this.prediction.outcomes[index];
      if (!outcome) throw new Error(`no outcome ${index}`);
      Object.assign(patch, { status: 'RESOLVED', winning_outcome_id: outcome.id });
    } else throw new Error(`unknown prediction action ${action}`);
    this.prediction = null;
    await this.main.helix('PATCH', '/predictions', patch);
    return { ok: true };
  }

  close() {
    this.main.cancelLogin();
    this.bot.cancelLogin();
    clearInterval(this.validateTimer);
    clearTimeout(this.retryStart);
  }
}
