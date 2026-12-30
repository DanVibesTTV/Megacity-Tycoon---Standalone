import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryNetwork, cleanCode, formatCode } from '../src/net/transport.js';
import { OnlineHost, NET_PROTOCOL } from '../src/net/host.js';
import { OnlineClient } from '../src/net/client.js';
import { RelayHost, RelayClient } from '../src/net/relay-transport.js';
import { startRelayServer } from '../tools/relay/relay-server.mjs';
import { Match, publicState } from '../src/local/match.js';
import { DirectHost, DirectClient } from '../src/net/direct.js';
import { personaById } from '../src/bots/personas.js';

// A stand-in for the browser's RTCPeerConnection: two PCs whose offer/answer meet open a data
// channel to each other (or never do, with blocked: true, like a strict router).
function fakeRtc({ blocked = false } = {}) {
  const offers = new Map();
  let n = 0;
  const stats = { direct: 0 };
  class Channel {
    constructor() { this.readyState = 'connecting'; this.other = null; }
    send(text) {
      if (this.readyState !== 'open') throw new Error('not open');
      stats.direct++;
      const o = this.other;
      setTimeout(() => o.readyState === 'open' && o.onmessage?.({ data: text }), 0);
    }
    close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; this.onclose?.(); this.other?.close(); }
  }
  class PC {
    constructor() { this.remoteDescription = null; this.connectionState = 'new'; }
    createDataChannel() { this.dc = new Channel(); return this.dc; }
    async createOffer() { const id = `offer-${n++}`; offers.set(id, this); return { type: 'offer', sdp: id }; }
    async createAnswer() { return { type: 'answer', sdp: 'answer' }; }
    async setLocalDescription() { setTimeout(() => this.onicecandidate?.({ candidate: { candidate: 'x' } }), 0); }
    async addIceCandidate() {}
    async setRemoteDescription(d) {
      this.remoteDescription = d;
      if (d.type === 'offer') { offers.get(d.sdp).answerer = this; return; }
      if (blocked) return;
      const mine = this.dc;
      const theirs = new Channel();
      mine.other = theirs; theirs.other = mine;
      setTimeout(() => {
        mine.readyState = 'open'; theirs.readyState = 'open';
        this.answerer.ondatachannel?.({ channel: theirs });
        mine.onopen?.(); theirs.onopen?.();
      }, 3);
    }
    close() { this.dc?.close(); }
  }
  return { RTC: PC, stats };
}

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => {
  const end = Date.now() + ms;
  while (!fn()) { if (Date.now() > end) throw new Error('timed out'); await tick(); }
};

async function setup({ players = 2, version = '1.0.0' } = {}) {
  const net = createMemoryNetwork();
  const host = new OnlineHost({ transport: net.host(), hostName: 'Dan', version });
  const code = await host.open();
  const clients = [];
  for (let k = 0; k < players; k++) {
    const c = new OnlineClient({ transport: net.client(`pc-${k}`), name: `Friend ${k + 1}`, clientId: `client-id-${k}-xxxxxxxx`, version });
    await c.join(code);
    clients.push(c);
  }
  await until(() => host.seats.length === players + 1);
  return { net, host, code, clients };
}

// The host's game loop as src/local/app.js runs it, without the screen: the host's own seat and
// bots pick like bots, joined players are asked.
async function hostLoop(host, match, { onMove } = {}) {
  let moves = 0;
  while (match.decision() && moves < 20000) {
    const d = match.decision();
    const g = match.deciderOf(d);
    const index = g != null && host.isRemote(g) && !match.players[g].bot ? await host.waitForPick(d) : match.autoChoice(d);
    match.choose(index);
    moves++;
    onMove?.(match);
    if (moves % 50 === 0) await tick(0);
  }
}

// A joined player: shows each move, picks when the decision is theirs.
async function clientLoop(c, { check, choose = (m) => m.enabledOptions()[0] } = {}) {
  for (;;) {
    const msg = await c.next();
    if (msg.t === 'closed' || msg.t === 'lobby') return msg.t;
    if (msg.t === 'nope') continue;
    check?.(c, msg);
    const m = c.match;
    const d = m.decision();
    if (!d) return 'over';
    if (m.deciderOf(d) === c.seat && !m.players[c.seat].bot) c.pick(choose(m, d));
  }
}

test('invite codes: 6 digits, typed with or without spaces', () => {
  assert.equal(cleanCode(' 482 913 '), '482913');
  assert.equal(cleanCode('482-913'), '482913');
  assert.equal(cleanCode('48291'), null);
  assert.equal(cleanCode('abcdef'), null);
  assert.equal(formatCode('482913'), '482 913');
});

test('public state hides the card decks, nothing else', () => {
  const m = Match.create({ players: [{ name: 'A' }, { name: 'B', bot: true }], seed: 4 });
  for (let k = 0; k < 200 && m.decision(); k++) m.step();
  const pub = publicState(m.state);
  assert.deepEqual(Object.values(pub.decks).flat(), []);
  assert.deepEqual(pub.players, m.state.players);
  assert.deepEqual(pub.owner, m.state.owner);
});

test('lobby: players join with the code, get colours, the host adds bots and picks the mode', async () => {
  const { host, clients } = await setup({ players: 2 });
  host.addBot();
  host.setMode('full');
  await until(() => clients[1].lobby?.seats.length === 4 && clients[1].lobby.modeId === 'full');
  const seats = clients[1].lobby.seats;
  assert.deepEqual(seats.map((s) => s.kind), ['host', 'player', 'player', 'bot']);
  assert.deepEqual(seats.slice(0, 3).map((s) => s.name), ['Dan', 'Friend 1', 'Friend 2']);
  // A lobby bot gets a personality, named after it, at normal difficulty.
  assert.equal(seats[3].name, personaById(seats[3].persona).name);
  assert.equal(seats[3].level, 'normal');
  host.setBot(seats[3].id, { persona: 'district-aggressive', level: 'hard' });
  // (the bot may have been this one by chance, so wait for the level, which always changes)
  await until(() => clients[1].lobby.seats[3].level === 'hard');
  assert.equal(clients[1].lobby.seats[3].name, 'DistrictKingBot');
  assert.equal(clients[1].lobby.seats[3].level, 'hard');
  assert.equal(new Set(seats.map((s) => s.seat)).size, 4, 'every seat has its own colour');
  assert.equal(clients[0].you, seats[1].id);
  assert.ok(!JSON.stringify(seats).includes('client-id'), 'secret player ids are never sent to others');
});

test('a full online game: every copy shows exactly the host game, and it finishes', async () => {
  const { host, clients } = await setup({ players: 2 });
  host.addBot();
  const match = host.start();
  let checked = 0;
  const check = (c, msg) => {
    if (msg.t !== 'move') return;
    // The copy's decision is the one the host had right after the same move.
    assert.equal(c.match.moves, msg.moves);
    checked++;
  };
  const runs = clients.map((c) => clientLoop(c, { check }));
  await hostLoop(host, match);
  assert.equal(match.decision(), null, 'the game ended');
  const ends = await Promise.all(runs);
  assert.deepEqual(ends, ['over', 'over']);
  for (const c of clients) {
    assert.deepEqual(c.match.state.players, match.state.players, 'same credits, positions, everything');
    assert.deepEqual(c.match.results().map((r) => r.name), match.results().map((r) => r.name));
  }
  assert.ok(checked > 20);
});

test('anti-cheat: a joined player can only pick allowed options in their own decisions', async () => {
  const { host, clients } = await setup({ players: 1 });
  const [c] = clients;
  const match = host.start();
  assert.equal((await c.next()).t, 'start');
  const nopes = [];
  const listen = c.transport.on('message', ({ data }) => { if (data.t === 'nope') nopes.push(data.reason); });
  // Not their turn (the host, seat 0, starts).
  c.transport.send({ t: 'pick', move: match.moves, index: 0 });
  await until(() => nopes.length === 1);
  assert.match(nopes[0], /not your turn/);
  // Host plays until seat 1 has a decision.
  while (match.deciderOf() !== 1) match.step();
  // Their own credits, edited on their PC: changes nothing on the host.
  const before = match.state.players[1].cash;
  c.match.state.players[1].cash = 999999;
  c.transport.send({ t: 'pick', move: match.moves, index: 99 });
  c.transport.send({ t: 'pick', move: match.moves - 1, index: 0 });
  c.transport.send({ t: 'pick', move: match.moves, index: 'x' });
  c.transport.send({ t: 'hello', v: NET_PROTOCOL, clientId: 'someone-else-entirely', name: 'Sneaky' });
  await until(() => nopes.length === 4);
  assert.match(nopes[1], /not available/);
  assert.match(nopes[2], /out of date/);
  assert.match(nopes[3], /not available/);
  assert.equal(match.state.players[1].cash, before);
  assert.equal(host.seats.length, 2, 'a second hello on the same connection is ignored');
  // A correct pick goes through and the next state from the host replaces the edited copy.
  const pick = host.waitForPick(match.decision());
  c.transport.send({ t: 'pick', move: match.moves, index: match.enabledOptions()[0] });
  match.choose(await pick);
  // Earlier moves (the host's own turns above) are queued first: read up to the latest one.
  let msg;
  do msg = await c.next(); while (msg.t !== 'move' || c.match.moves < match.moves);
  assert.equal(c.match.state.players[1].cash, match.state.players[1].cash);
  listen();
});

test('kick in the lobby: the player is out and cannot come back', async () => {
  const { net, host, code, clients } = await setup({ players: 2 });
  const closed = new Promise((r) => clients[0].on('closed', r));
  host.kick(host.seats[1].id);
  assert.equal((await closed).reason, 'kicked');
  await until(() => clients[1].lobby?.seats.length === 2);
  const again = new OnlineClient({ transport: net.client('pc-0'), name: 'Friend 1', clientId: 'client-id-0-xxxxxxxx', version: '1.0.0' });
  await assert.rejects(again.join(code), /kicked|removed/);
  // A different PC with the same player id is refused by the host too.
  const other = new OnlineClient({ transport: net.client('pc-9'), name: 'Friend 1', clientId: 'client-id-0-xxxxxxxx', version: '1.0.0' });
  await assert.rejects(other.join(code), /removed/);
});

test('kick during a game: a bot takes the seat and the game goes on', async () => {
  const { host, clients } = await setup({ players: 2 });
  const match = host.start();
  const run0 = clientLoop(clients[0]);
  const run1 = clientLoop(clients[1]);
  let kicked = false;
  const closed = new Promise((r) => clients[0].on('closed', r));
  await hostLoop(host, match, {
    onMove: (m) => { if (!kicked && m.moves === 30) { kicked = true; host.kick(host.lobbyIdOf(1)); } },
  });
  assert.equal((await closed).reason, 'kicked');
  assert.equal(match.players[1].bot, true);
  assert.match(match.players[1].name, /\(bot\)/);
  assert.equal(match.decision(), null);
  assert.equal(await run0, 'closed');
  assert.equal(await run1, 'over');
});

test('a dropped player is played by a bot, and gets the seat back on rejoining', async () => {
  const { net, host, code, clients } = await setup({ players: 1 });
  const match = host.start();
  assert.equal((await clients[0].next()).t, 'start');
  clients[0].leave();
  await until(() => match.players[1].bot);
  // Bots play a few rounds for them.
  for (let k = 0; k < 40 && match.decision(); k++) match.choose(match.autoChoice());
  const back = new OnlineClient({ transport: net.client('pc-0'), name: 'Friend 1', clientId: 'client-id-0-xxxxxxxx', version: '1.0.0' });
  await back.join(code);
  const start = await back.next();
  assert.equal(start.t, 'start');
  assert.equal(back.seat, 1);
  assert.equal(match.players[1].bot, false);
  assert.deepEqual(back.match.state.players, match.state.players);
  // Someone else can't join a running game.
  const late = new OnlineClient({ transport: net.client('pc-5'), name: 'Late', clientId: 'client-id-late-xxxxxx', version: '1.0.0' });
  await assert.rejects(late.join(code), /already started/);
});

test('players with another game version are turned away', async () => {
  const net = createMemoryNetwork();
  const host = new OnlineHost({ transport: net.host(), version: '0.2.0' });
  const code = await host.open();
  const c = new OnlineClient({ transport: net.client(), name: 'Old', clientId: 'client-id-old-xxxxxx', version: '0.1.0' });
  await assert.rejects(c.join(code), /version 0\.2\.0.*0\.1\.0/);
});

test('players whose version differs only in the last number can join', async () => {
  const net = createMemoryNetwork();
  const host = new OnlineHost({ transport: net.host(), version: '0.2.0' });
  const code = await host.open();
  const c = new OnlineClient({ transport: net.client(), name: 'New', clientId: 'client-id-new-xxxxxx', version: '0.2.3' });
  await c.join(code);
  assert.equal(host.seats.length, 2);
});

test('a full lobby: a joining player takes a bot seat; with no bots left it is refused', async () => {
  const { net, host, code } = await setup({ players: 1 });
  while (host.addBot());
  assert.equal(host.seats.length, 6);
  const c = new OnlineClient({ transport: net.client('pc-7'), name: 'Seven', clientId: 'client-id-7-xxxxxxxx', version: '1.0.0' });
  await c.join(code);
  assert.equal(host.seats.filter((s) => s.kind === 'bot').length, 3);
  host.seats.forEach((s) => { if (s.kind === 'bot') s.kind = 'player'; });
  const d = new OnlineClient({ transport: net.client('pc-8'), name: 'Eight', clientId: 'client-id-8-xxxxxxxx', version: '1.0.0' });
  await assert.rejects(d.join(code), /full/);
});

test('the host ending a game sends everyone back to the lobby', async () => {
  const { host, clients } = await setup({ players: 1 });
  host.start();
  const run = clientLoop(clients[0]);
  host.endGame();
  assert.equal(await run, 'lobby');
  assert.equal(clients[0].match, null);
});

test('relay server: codes, messages both ways, wrong codes, kick', async () => {
  const server = await startRelayServer({ port: 0, trustProxy: false, wrongCodes: 3 });
  const url = `ws://127.0.0.1:${server.port}`;
  try {
    const h = new RelayHost({ server: url });
    const { code } = await h.open();
    assert.ok(cleanCode(code));
    const joined = new Promise((r) => h.on('join', r));
    const c = new RelayClient({ server: url });
    await c.connect(code);
    const { peer } = await joined;
    const got = new Promise((r) => h.on('message', r));
    c.send({ t: 'hello', n: 1 });
    assert.deepEqual((await got).data, { t: 'hello', n: 1 });
    const back = new Promise((r) => c.on('message', r));
    h.send(peer, { t: 'welcome' });
    assert.deepEqual((await back).data, { t: 'welcome' });
    assert.deepEqual(server.relay.stats(), { rooms: 1, players: 1 });

    // A wrong code, then too many of them.
    const wrongCode = code === '111111' ? '222222' : '111111';
    for (let k = 0; k < 3; k++) await assert.rejects(new RelayClient({ server: url }).connect(wrongCode), /no game with that code/);
    await assert.rejects(new RelayClient({ server: url }).connect(code), /too many wrong codes/);
    server.relay.close();
  } finally {
    await server.close();
  }
});

test('relay server: a kicked address stays out; the host leaving closes the game', async () => {
  // Bots here play without the screen's pauses, far faster than a real game sends moves.
  const server = await startRelayServer({ port: 0, trustProxy: false, hostMsgsPerSecond: 1e6 });
  const url = `ws://127.0.0.1:${server.port}`;
  try {
    const h = new RelayHost({ server: url });
    const { code } = await h.open();
    const joined = new Promise((r) => h.on('join', r));
    const c = new RelayClient({ server: url });
    await c.connect(code);
    const { peer } = await joined;
    const closed = new Promise((r) => c.on('closed', r));
    h.kick(peer);
    assert.equal((await closed).reason, 'kicked');
    await assert.rejects(new RelayClient({ server: url }).connect(code), /kicked/);

    // A whole online game through the real relay, then the host leaves.
    const net = { host: h };
    const host = new OnlineHost({ transport: new RelayHost({ server: url }), hostName: 'Dan' });
    const code2 = await host.open();
    const friend = new OnlineClient({ transport: new RelayClient({ server: url }), name: 'Friend', clientId: 'client-id-relay-xxxx' });
    await friend.join(code2);
    await until(() => host.seats.length === 2);
    const match = host.start();
    const run = clientLoop(friend);
    await hostLoop(host, match);
    assert.equal(await run, 'over');
    assert.deepEqual(friend.match.state.players, match.state.players);
    const gone = new Promise((r) => friend.on('closed', r));
    host.close();
    assert.equal((await gone).reason, 'host left');
    net.host.close();
  } finally {
    await server.close();
  }
});

test('a copy built from the public state always offers the same decision as the host', () => {
  for (const modeId of ['quick', 'full', 'classic']) {
    const m = Match.create({ players: [{ name: 'A', bot: true }, { name: 'B', bot: true }, { name: 'C', bot: true }], modeId, seed: 77 });
    const copy = Match.mirror({ players: m.players, modeId: m.modeId, rules: m.rules, state: publicState(m.state) });
    for (let k = 0; k < 1500 && m.decision(); k++) {
      m.step();
      copy.updateMirror({ state: publicState(m.state), moves: m.moves });
      assert.deepEqual(copy.decision(), m.decision(), `${modeId}, move ${k}`);
      assert.deepEqual([...copy.clickableSquares()], [...m.clickableSquares()]);
    }
    assert.throws(() => copy.choose(0));
  }
});

for (const blocked of [false, true]) {
  test(`direct links: ${blocked ? 'blocked, the game stays on the relay' : 'game messages move to the direct link'}`, async () => {
    const { RTC, stats } = fakeRtc({ blocked });
    const net = createMemoryNetwork();
    let relayed = 0;
    const inner = net.host();
    const send = inner.send.bind(inner);
    inner.send = (peer, data) => { relayed++; send(peer, data); };
    const transport = new DirectHost(inner, { RTC });
    const host = new OnlineHost({ transport, hostName: 'Dan' });
    const code = await host.open();
    const friend = new OnlineClient({ transport: new DirectClient(net.client('pc-1'), { RTC }), name: 'Friend', clientId: 'client-id-direct-xxx' });
    await friend.join(code);
    await until(() => host.seats.length === 2);
    if (!blocked) await until(() => transport.linkOf([...host.peers.keys()][0]) === 'direct');
    host.addBot();
    const match = host.start();
    const run = clientLoop(friend);
    await hostLoop(host, match);
    assert.equal(await run, 'over');
    assert.deepEqual(friend.match.state.players, match.state.players, 'every message arrived, in order');
    if (blocked) assert.equal(stats.direct, 0);
    else assert.ok(stats.direct > relayed * 5, `direct ${stats.direct}, relayed ${relayed}`);
  });
}
