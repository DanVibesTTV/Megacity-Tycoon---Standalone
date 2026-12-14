import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Match } from '../src/local/match.js';
import { moveAlerts, startedAlert, endedAlert, chatLine, alertText, predictionOutcomes, ALERTS } from '../src/streamer/alerts.js';
import { sanitizeStreamer, cleanLumiaToken, DEFAULT_STREAMER } from '../src/streamer/config.js';
import { SecretStore } from '../desktop/streamer/secrets.js';
import { StreamerService, cleanAlert } from '../desktop/streamer/service.js';

const KEY = 'lumia-secret-key-1234567890';

// ── alerts ──

test('alerts use the stream version keys and the players\' names', () => {
  const m = Match.create({ players: [{ name: 'Dan' }, { name: 'Ava' }, { name: 'Bot', bot: true }], modeId: 'quick', seed: 7 });
  const s = startedAlert(m);
  assert.equal(s.key, 'game_started');
  assert.equal(s.vars.players, 'Dan, Ava, Bot');
  assert.equal(s.vars.game, 'megacity');
  assert.equal(s.vars.humanCount, 2);
  const a = moveAlerts(m, [
    { type: 'takeover', seat: 0, from: 1, sq: 1, cost: 300 },
    { type: 'coin', seat: 1, call: 0, flip: 1, win: false },
    { type: 'bankrupt', seat: 1, to: 0, amount: 50 },
    { type: 'move' },
  ]);
  assert.deepEqual(a.map((x) => x.key), ['megacity_takeover', 'megacity_jackpot', 'megacity_bankrupt']);
  assert.equal(a[0].vars.playerName, 'Dan');
  assert.equal(a[0].vars.fromName, 'Ava');
  assert.equal(a[1].vars.amount, -100);
  assert.equal(a[2].vars.creditorName, 'Dan');
  for (const x of a) for (const v of Object.values(x.vars)) assert.ok(['string', 'number', 'boolean'].includes(typeof v));
  assert.match(chatLine('megacity_takeover', a[0].vars), /Dan takes .* from Ava for 300 cr/);
  assert.equal(chatLine('game_stopped', {}), null);
  assert.match(alertText('megacity_bankrupt', a[2].vars).title, /Megacity Tycoon: Bankruptcy/);
});

test('a played match ends with the winner and a ranking', () => {
  const m = Match.create({ players: [{ name: 'A', bot: true }, { name: 'B', bot: true }], modeId: 'quick', seed: 3 });
  const seen = [];
  m.on('move', (r) => seen.push(...moveAlerts(m, r.events)));
  m.simulate();
  assert.ok(m.over);
  const e = endedAlert(m, 12);
  assert.equal(e.vars.winnerName, m.results()[0].name);
  assert.equal(e.vars.ranking.split(', ').length, 2);
  assert.ok(seen.every((x) => ALERTS.some((a) => a.key === x.key)));
});

test('prediction outcomes are distinct, short and comma free', () => {
  assert.deepEqual(predictionOutcomes(['Dan', 'dan', 'A, B', '']), ['Dan', 'dan (2)', 'A B', 'Player 4']);
  assert.ok(predictionOutcomes(['x'.repeat(40)])[0].length <= 25);
});

// ── settings ──

test('streamer settings are off by default and sanitized', () => {
  assert.equal(sanitizeStreamer(null).enabled, false);
  const s = sanitizeStreamer({ enabled: true, lumiaApiPort: 80, predictionSeconds: 7, twitchClientId: 'bad id!', lumiaToken: KEY });
  assert.equal(s.enabled, true);
  assert.equal(s.lumiaApiPort, DEFAULT_STREAMER.lumiaApiPort);
  assert.equal(s.predictionSeconds, DEFAULT_STREAMER.predictionSeconds);
  assert.equal(s.twitchClientId, '');
  assert.ok(!('lumiaToken' in s), 'a secret never becomes a setting');
  assert.equal(cleanLumiaToken('  abc  '), 'abc');
  assert.equal(cleanLumiaToken('a b'), null);
});

// ── secrets ──

const fakeSafe = (backend = 'gnome_libsecret') => ({
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => backend,
  encryptString: (s) => Buffer.from(`enc:${Buffer.from(s).toString('hex')}`),
  decryptString: (b) => Buffer.from(String(b).slice(4), 'hex').toString(),
});

test('secrets are stored encrypted, never in plain text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-sec-'));
  const file = join(dir, 's.json');
  const a = new SecretStore({ file, safeStorage: fakeSafe(), platform: 'linux' });
  a.set('lumiaToken', KEY);
  assert.ok(!readFileSync(file, 'utf8').includes(KEY));
  const b = new SecretStore({ file, safeStorage: fakeSafe(), platform: 'linux' });
  assert.equal(b.get('lumiaToken'), KEY);
  b.set('lumiaToken', null);
  assert.ok(!existsSync(file));
  rmSync(dir, { recursive: true, force: true });
});

test('without real encryption, secrets are kept for this run only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-sec-'));
  const file = join(dir, 's.json');
  const a = new SecretStore({ file, safeStorage: fakeSafe('basic_text'), platform: 'linux' });
  assert.equal(a.secure, false);
  a.set('lumiaToken', KEY);
  assert.equal(a.get('lumiaToken'), KEY);
  assert.ok(!existsSync(file));
  rmSync(dir, { recursive: true, force: true });
});

// ── the service ──

class FakeWs {
  static all = [];
  constructor(url) { this.url = url; this.sent = []; this.readyState = 0; FakeWs.all.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0); }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
}

function fakeFetch({ plugin = true } = {}) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    if (String(url).includes(':39250')) {
      if (!plugin) throw new Error('ECONNREFUSED');
      return new Response(JSON.stringify({ ok: true, version: '0.26.0' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}

function service(opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mc-str-'));
  const fetch = fakeFetch(opts);
  const svc = new StreamerService({
    files: { config: join(dir, 'streamer.json'), secrets: join(dir, 'secrets.json') },
    safeStorage: fakeSafe(), platform: 'linux', fetch, WebSocketImpl: FakeWs, builtInClientId: 'abcdefghijklmnopqrstuvwxyz1234',
  });
  return { svc, fetch, dir };
}
const tick = () => new Promise((r) => setTimeout(r, 50));

test('Streamer Mode off: nothing is sent anywhere', async () => {
  const { svc, fetch, dir } = service();
  await svc.start();
  assert.deepEqual(await svc.alert({ key: 'game_started', vars: {} }), { sent: false });
  assert.equal((await svc.predict({ action: 'create', outcomes: ['A', 'B'] })).ok, false);
  assert.equal(fetch.calls.length, 0);
  svc.close();
  rmSync(dir, { recursive: true, force: true });
});

test('alerts go to the Lumia plugin, predictions through Lumia\'s API; the key stays secret', async () => {
  const { svc, fetch, dir } = service();
  svc.setLumiaKey(KEY);
  await svc.setConfig({ enabled: true });
  await tick();
  assert.equal(svc.lumia.connected, true);
  const r = await svc.alert({ key: 'megacity_takeover', vars: { playerName: 'Dan', bad: { x: 1 } }, title: 't', text: 'x', chat: 'chat' });
  assert.deepEqual(r, { sent: true, to: 'lumia' });
  const post = fetch.calls.find((c) => c.url.endsWith('/alert'));
  assert.equal(post.opts.headers['X-BoardGames'], '1');
  assert.deepEqual(JSON.parse(post.opts.body).vars, { playerName: 'Dan' });

  assert.equal((await svc.predict({ action: 'create', title: 'Who wins?', outcomes: ['Dan', 'Ava'] })).via, 'lumia');
  await svc.predict({ action: 'resolve', index: 1 });
  const ws = FakeWs.all.at(-1);
  assert.deepEqual(ws.sent.map((m) => m.type), ['create-prediction', 'end-prediction']);
  assert.equal(ws.sent[1].params.value, 'Ava');

  // The key is in no state, no settings file.
  assert.ok(!JSON.stringify(svc.state()).includes(KEY));
  assert.ok(!readFileSync(join(dir, 'streamer.json'), 'utf8').includes(KEY));
  assert.ok(!readFileSync(join(dir, 'secrets.json'), 'utf8').includes(KEY));
  assert.equal(svc.revealLumiaKey(), KEY);
  svc.close();
  rmSync(dir, { recursive: true, force: true });
});

test('without the plugin, game moments go to chat through Lumia', async () => {
  const { svc, dir } = service({ plugin: false });
  svc.setLumiaKey(KEY);
  await svc.setConfig({ enabled: true });
  await tick();
  const r = await svc.alert({ key: 'megacity_bankrupt', vars: {}, chat: '🏙️ Ava is bankrupt!' });
  assert.deepEqual(r, { sent: true, to: 'chat' });
  const ws = FakeWs.all.at(-1);
  assert.deepEqual(ws.sent.at(-1), { type: 'chatbot-message', params: { value: '🏙️ Ava is bankrupt!', platform: 'twitch' } });
  assert.equal(svc.routes().alerts, 'waiting');
  svc.close();
  rmSync(dir, { recursive: true, force: true });
});

test('alerts from the page are cleaned like the plugin cleans them', () => {
  assert.equal(cleanAlert({ key: 'Bad Key' }), null);
  const a = cleanAlert({ key: 'game_ended', vars: { winnerName: 'x'.repeat(900), '1bad': 1, ok: true } });
  assert.equal(a.vars.winnerName.length, 500);
  assert.deepEqual(Object.keys(a.vars), ['winnerName', 'ok']);
});
