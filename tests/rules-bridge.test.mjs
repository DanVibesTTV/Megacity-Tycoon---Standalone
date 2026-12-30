import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { RulesBridge, scenesOf } from '../src/bridge/rules-bridge.js';
import { Match } from '../src/local/match.js';

const bots = (n = 4) => Array.from({ length: n }, (_, k) => ({ name: `Bot ${k}`, bot: true }));

// Plays a match over the bridge the way an engine does, calling see(scenes, turn before, turn after).
function playOut(b, first, see = () => {}) {
  let turn = first;
  for (let n = 0; turn.t === 'turn' && n < 30000; n++) {
    const [scenes, next] = b.handle({ t: 'next', move: turn.move });
    assert.equal(scenes.t, 'scenes', scenes.reason);
    see(scenes.scenes, turn, next);
    turn = next;
  }
  assert.equal(turn.t, 'over');
  return turn;
}

test('a match over the bridge ends exactly like the same match played directly', () => {
  for (const modeId of ['quick', 'full']) {
    const b = new RulesBridge();
    const end = playOut(b, b.handle({ t: 'new', players: bots(), modeId, seed: 7 })[0]);
    const m = Match.create({ players: bots(), modeId, seed: 7 });
    while (m.decision()) m.choose(m.controllerOf() === 'bot' ? m.botMove().index : m.autoChoice());
    assert.deepEqual(end.results, JSON.parse(JSON.stringify(m.results())));
    assert.equal(end.move, m.moves);
  }
});

test('following the scenes alone gives every building the right level and colour', () => {
  let switches = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const b = new RulesBridge();
    const lit = new Map(); // sq → seat whose colour the building shows
    const com = new Map(), apts = new Map();
    playOut(b, b.handle({ t: 'new', players: bots(), modeId: 'full', seed })[0], (scenes, _, after) => {
      for (const e of scenes) {
        if (e.type === 'commercial') { assert.equal(e.from, com.get(e.sq) ?? 0); com.set(e.sq, e.level); if (e.on) lit.set(e.sq, e.seat); else lit.delete(e.sq); }
        if (e.type === 'build') { assert.equal(e.from, e.apts - 1); apts.set(e.sq, e.apts); }
        if (e.type === 'comSwitch') { switches++; assert.equal(lit.get(e.sq) ?? -1, e.was); if (e.on) lit.set(e.sq, e.seat); else lit.delete(e.sq); }
      }
      const s = b.match.state;
      s.com.forEach((level, sq) => {
        assert.equal(com.get(sq) ?? 0, level);
        const on = level > 0 && s.owner[sq] >= 0 && !s.players[s.owner[sq]].out && b.match.game.comActive(sq) > 0;
        assert.equal(lit.get(sq) ?? -1, on ? s.owner[sq] : -1, `square ${sq} at move ${after.move}`);
      });
    });
  }
  assert.ok(switches > 20, `only ${switches} colour changes seen`);
});

test('a colour change comes before the end of the match', () => {
  const on = new Map([[7, { level: 1, seat: 0, on: true }]]), off = new Map([[7, { level: 1, seat: 0, on: false }]]);
  assert.deepEqual(scenesOf([{ type: 'gameOver' }], on, off).map((e) => e.type), ['comSwitch', 'gameOver']);
});

test('late, wrong and foreign answers change nothing', () => {
  const b = new RulesBridge();
  assert.equal(b.handle({ t: 'next', move: 0 })[0].t, 'error');
  const [turn] = b.handle({ t: 'new', players: [{ name: 'Dan' }, ...bots(1)], modeId: 'quick', seed: 3 });
  const before = JSON.stringify(b.match.state);
  assert.equal(turn.decision.by, 'human');
  for (const msg of [{ t: 'next', move: turn.move }, { t: 'choose', move: turn.move + 1, index: 0 }, { t: 'choose', move: turn.move, index: 99 }, { t: 'choose', move: turn.move }, { t: 'x' }, null]) {
    assert.equal(b.handle(msg)[0].t, 'error');
  }
  assert.equal(JSON.stringify(b.match.state), before);
  const [scenes, next] = b.handle({ t: 'choose', move: turn.move, index: turn.decision.options.findIndex((o) => !o.disabled) });
  assert.equal(scenes.t, 'scenes');
  assert.equal(next.move, turn.move + 1);
  assert.equal(b.handle({ t: 'choose', move: turn.move, index: 0 })[0].t, 'error'); // the double click
});

test('the deck order stays with the rules, and a save continues the same match', () => {
  const b = new RulesBridge();
  let [turn] = b.handle({ t: 'new', players: bots(), modeId: 'quick', seed: 5 });
  for (let n = 0; n < 60; n++) [, turn] = b.handle({ t: 'next', move: turn.move });
  assert.ok(Object.values(turn.state.decks).every((d) => d.length === 0));
  const [{ save }] = b.handle({ t: 'save' });
  const b2 = new RulesBridge();
  const [again] = b2.handle({ t: 'load', save: JSON.parse(JSON.stringify(save)) });
  assert.deepEqual(playOut(b2, again).results, playOut(b, turn).results);
});

test('the program speaks lines, survives rubbish and ends with its input', { timeout: 20000 }, async () => {
  const p = spawn(process.execPath, [fileURLToPath(new URL('../tools/unreal/rules.mjs', import.meta.url))], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  const read = async () => JSON.parse((await lines.next()).value);
  const hello = await read();
  assert.equal(hello.t, 'ready');
  assert.equal(hello.squares.length, 40);
  p.stdin.write('rubbish\n');
  assert.equal((await read()).t, 'error');
  p.stdin.write(`${JSON.stringify({ t: 'new', players: bots(), modeId: 'quick', seed: 1 })}\n`);
  assert.equal((await read()).t, 'turn');
  p.stdin.end();
  assert.equal(await new Promise((r) => p.on('exit', r)), 0);
});
