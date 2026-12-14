// Streamer Mode in the desktop app (main process): keeps the settings (streamer.json), the
// secrets (secrets.js), the Lumia links (lumia.js) and the Twitch logins (twitch.js), and routes
// what the game page sends:
//
//   alert   → the Lumia plugin; when it isn't there, a short line in Twitch chat instead
//             (through Lumia's API if connected, otherwise the streamer's or bot's Twitch login)
//   predict → "Who wins?" Twitch prediction: through Lumia's API if connected, otherwise Twitch
//
// With Streamer Mode off nothing here talks to Twitch or Lumia. Secrets never go to the game page,
// except the Lumia key when the player clicks the eye icon to see it. Nothing logs a secret.
//
// No Electron import here (main.js passes safeStorage in), so the tests run it in plain Node.

import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { sanitizeStreamer, cleanLumiaToken } from '../../src/streamer/config.js';
import { SecretStore } from './secrets.js';
import { LumiaApi, LumiaPlugin } from './lumia.js';
import { Twitch } from './twitch.js';

const CHAT_GAP_MS = 1600;  // Twitch allows 20 messages per 30 s; stay well below
const CHAT_QUEUE_MAX = 6;  // more than this waiting: the oldest moments are dropped
const PLUGIN_RECHECK_MS = 10000;

export class StreamerService {
  // files: { config, secrets }; builtInClientId: the public Twitch client ID shipped with the game.
  constructor({ files, safeStorage, builtInClientId = '', fetch = globalThis.fetch, WebSocketImpl = globalThis.WebSocket, platform = process.platform, onChange = () => {} }) {
    this.files = files;
    this.builtInClientId = builtInClientId;
    this.onChange = onChange;
    this.config = this.#loadConfig();
    this.secrets = new SecretStore({ file: files.secrets, safeStorage, platform });
    this.plugin = new LumiaPlugin({ port: this.config.lumiaPluginPort, fetch });
    this.lumia = new LumiaApi({ port: this.config.lumiaApiPort, WebSocketImpl });
    const auth = {
      loadAuth: async (kind) => this.secrets.getJson(`twitch:${kind}`),
      saveAuth: async (value, kind) => this.secrets.setJson(`twitch:${kind}`, value),
    };
    this.twitch = new Twitch({ store: auth, clientId: this.clientId, fetch });
    this.prediction = null;  // 'lumia' | 'twitch' while one runs
    this.chatQueue = [];
    this.last = null;        // { ok, text, at }: the last thing sent or the last failure
    this.running = false;
    for (const part of [this.plugin, this.lumia, this.twitch]) part.on('change', () => this.#changed());
  }

  get clientId() { return this.config.twitchClientId || this.builtInClientId; }

  #loadConfig() {
    try { return sanitizeStreamer(JSON.parse(readFileSync(this.files.config, 'utf8'))); } catch { return sanitizeStreamer(null); }
  }

  #saveConfig() {
    try {
      mkdirSync(dirname(this.files.config), { recursive: true });
      const tmp = `${this.files.config}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.config, null, 2));
      renameSync(tmp, this.files.config);
    } catch (err) {
      console.error('[streamer] could not save streamer.json:', err.code ?? 'error');
    }
  }

  #changed() { try { this.onChange(this.state()); } catch { /* window gone */ } }

  #note(ok, text) { this.last = { ok, text: String(text).slice(0, 200), at: Date.now() }; this.#changed(); }

  // Starts the links (Streamer Mode on) or stops them (off). Logins stay saved either way.
  async start() {
    if (!this.config.enabled) return this.stop();
    if (this.running) return;
    this.running = true;
    this.lumia.configure({ token: this.secrets.get('lumiaToken'), port: this.config.lumiaApiPort });
    this.plugin.check();
    // Lumia (and so the plugin) can start after the game: look again every few seconds until found.
    clearInterval(this.pluginTimer);
    this.pluginTimer = setInterval(() => { if (this.running && !this.plugin.found) this.plugin.check(); }, PLUGIN_RECHECK_MS);
    this.pluginTimer.unref?.();
    if (this.clientId) await this.twitch.start();
  }

  stop() {
    this.running = false;
    clearInterval(this.pluginTimer);
    this.lumia.close();
    this.twitch.close();
    this.chatQueue = [];
    this.#changed();
  }

  // What the Streamer Mode tab shows. Never contains a token.
  state() {
    const lumiaKey = this.secrets.has('lumiaToken');
    return {
      config: { ...this.config },
      secure: this.secrets.secure,
      clientIdBuiltIn: !this.config.twitchClientId,
      hasClientId: !!this.clientId,
      lumia: { hasKey: lumiaKey, api: { ...this.lumia.status }, plugin: { ...this.plugin.status } },
      twitch: this.twitch.state(),
      routes: this.routes(),
      last: this.last,
    };
  }

  // Where alerts, chat lines and predictions go right now.
  routes() {
    const on = this.config.enabled;
    const lumiaApi = this.lumia.connected;
    const tw = this.twitch.connected;
    return {
      alerts: !on || !this.config.alerts ? 'off' : this.plugin.found ? 'lumia' : 'waiting',
      chat: !on || !this.config.chat ? 'off' : lumiaApi ? 'lumia' : tw ? 'twitch' : 'none',
      predictions: !on || !this.config.predictions ? 'off' : lumiaApi ? 'lumia' : tw ? 'twitch' : 'none',
    };
  }

  async setConfig(patch) {
    const wasOn = this.config.enabled;
    const before = this.config;
    this.config = sanitizeStreamer({ ...this.config, ...(patch ?? {}) });
    this.#saveConfig();
    if (this.config.twitchClientId !== before.twitchClientId) this.twitch.setClientId(this.clientId);
    this.plugin.setPort(this.config.lumiaPluginPort);
    if (this.config.enabled !== wasOn) await (this.config.enabled ? this.start() : this.stop());
    else if (this.running) this.lumia.configure({ port: this.config.lumiaApiPort });
    this.#changed();
    return this.state();
  }

  // ── Lumia key ──

  setLumiaKey(raw) {
    const token = raw == null || raw === '' ? null : cleanLumiaToken(raw);
    if (raw && !token) return { ...this.state(), error: 'That does not look like a Lumia API key.' };
    this.secrets.set('lumiaToken', token);
    if (this.running) this.lumia.configure({ token });
    this.#changed();
    return this.state();
  }

  revealLumiaKey() { return this.secrets.get('lumiaToken') ?? ''; }

  // Checks both Lumia links now (the "Test" button), sending one harmless test alert.
  async testLumia() {
    const found = await this.plugin.check();
    if (found) {
      await this.plugin.alert('game_event', { game: 'megacity', gameName: 'Megacity Tycoon', event: 'test', eventTitle: 'Test', eventText: 'Megacity Tycoon is connected to Lumia Stream' });
      this.#note(true, 'Sent a test alert to Lumia (Other Game Event).');
    } else this.#note(false, `The Stream Board Games plugin did not answer (${this.plugin.status.detail}). In Lumia, check that the plugin is installed and turned on, and that its Port setting matches the Plugin port under Advanced here.`);
    return this.state();
  }

  // ── Twitch ──

  async twitchLogin(which) {
    if (!this.clientId) return { ...this.state(), error: 'No Twitch client ID is set up.' };
    try {
      const code = which === 'bot' ? await this.twitch.loginBot() : await this.twitch.login();
      return { ...this.state(), code };
    } catch (err) {
      return { ...this.state(), error: err.message };
    }
  }

  twitchCancel(which) { this.twitch.cancelLogin(which); return this.state(); }

  async twitchLogout(which) {
    if (which === 'bot') await this.twitch.logoutBot();
    else { await this.twitch.logout(); this.prediction = null; }
    return this.state();
  }

  // ── from the game page ──

  // { key, vars, title, text, chat }: chat = the line for Twitch chat when no plugin takes it.
  async alert(msg) {
    if (!this.config.enabled) return { sent: false };
    const a = cleanAlert(msg);
    if (!a) return { sent: false };
    if (this.config.alerts && (await this.plugin.alert(a.key, a.vars, a))) return { sent: true, to: 'lumia' };
    if (this.config.chat && a.chat) return { sent: this.#queueChat(a.chat), to: 'chat' };
    return { sent: false };
  }

  #queueChat(text) {
    if (this.routes().chat === 'none') return false;
    this.chatQueue.push(text);
    while (this.chatQueue.length > CHAT_QUEUE_MAX) this.chatQueue.shift();
    if (!this.chatTimer) this.#drainChat();
    return true;
  }

  async #drainChat() {
    const text = this.chatQueue.shift();
    if (text == null) { this.chatTimer = null; return; }
    try {
      if (this.lumia.connected) this.lumia.sendChat(text);
      else if (this.twitch.connected) await this.twitch.sendChat(text);
    } catch (err) {
      this.#note(false, `Chat message failed: ${err.message}`);
    }
    this.chatTimer = setTimeout(() => this.#drainChat(), CHAT_GAP_MS);
    this.chatTimer.unref?.();
  }

  // { action: 'create' | 'resolve' | 'cancel', title, outcomes, index }
  async predict(msg) {
    const action = msg?.action;
    if (action === 'create') {
      if (!this.config.enabled || !this.config.predictions) return { ok: false };
      const outcomes = Array.isArray(msg.outcomes) ? msg.outcomes.map((o) => String(o).slice(0, 25)) : [];
      if (outcomes.length < 2 || outcomes.length > 10) return { ok: false, detail: 'a prediction needs 2 to 10 players' };
      const args = { title: String(msg.title ?? 'Who wins?').slice(0, 45), outcomes, seconds: this.config.predictionSeconds };
      if (this.prediction) await this.predict({ action: 'cancel' });
      try {
        if (this.lumia.connected) { this.lumia.predict('create', args); this.prediction = 'lumia'; }
        else if (this.twitch.connected) { await this.twitch.predict('create', args); this.prediction = 'twitch'; }
        else return { ok: false, detail: 'connect Lumia Stream or log in with Twitch' };
        this.#note(true, `Prediction started: ${args.title}`);
        return { ok: true, via: this.prediction };
      } catch (err) {
        this.#note(false, `Prediction failed: ${err.message}`);
        return { ok: false, detail: err.message };
      }
    }
    if (action !== 'resolve' && action !== 'cancel') return { ok: false };
    const via = this.prediction;
    this.prediction = null;
    if (!via) return { ok: false, detail: 'no prediction running' };
    const index = Number.isInteger(msg.index) ? msg.index : -1;
    try {
      if (via === 'lumia') this.lumia.predict(action, { index });
      else await this.twitch.predict(action, { index });
      this.#note(true, action === 'resolve' ? 'Prediction paid out.' : 'Prediction refunded.');
      return { ok: true };
    } catch (err) {
      this.#note(false, `Prediction ${action} failed: ${err.message}`);
      return { ok: false, detail: err.message };
    }
  }

  close() {
    this.lumia.close();
    this.twitch.close();
    clearTimeout(this.chatTimer);
    clearInterval(this.pluginTimer);
  }
}

// What the page sends is checked like the Lumia plugin checks it: a sane key, flat short values.
export function cleanAlert(msg) {
  const key = typeof msg?.key === 'string' ? msg.key : '';
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(key)) return null;
  const vars = {};
  if (msg.vars && typeof msg.vars === 'object') {
    for (const [k, v] of Object.entries(msg.vars).slice(0, 40)) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(k)) continue;
      if (typeof v === 'number' || typeof v === 'boolean') vars[k] = v;
      else if (typeof v === 'string') vars[k] = v.slice(0, 500);
    }
  }
  const str = (v) => (typeof v === 'string' ? v.slice(0, 500) : '');
  return { key, vars, title: str(msg.title), text: str(msg.text), chat: str(msg.chat) };
}

// IPC for the game page (preload.cjs → window.megacityDesktop.streamer).
export function registerStreamerIpc(ipcMain, service) {
  ipcMain.handle('streamer:get', () => service.state());
  ipcMain.handle('streamer:set', (_e, patch) => service.setConfig(patch));
  ipcMain.handle('streamer:lumia-key', (_e, key) => service.setLumiaKey(key));
  ipcMain.handle('streamer:lumia-key-reveal', () => service.revealLumiaKey());
  ipcMain.handle('streamer:lumia-test', () => service.testLumia());
  ipcMain.handle('streamer:twitch-login', (_e, which) => service.twitchLogin(which === 'bot' ? 'bot' : 'main'));
  ipcMain.handle('streamer:twitch-cancel', (_e, which) => service.twitchCancel(which === 'bot' ? 'bot' : 'main'));
  ipcMain.handle('streamer:twitch-logout', (_e, which) => service.twitchLogout(which === 'bot' ? 'bot' : 'main'));
  ipcMain.handle('streamer:alert', (_e, msg) => service.alert(msg));
  ipcMain.handle('streamer:predict', (_e, msg) => service.predict(msg));
}
