import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, MODES, squaresOf } from '../src/local/match.js';
import { SaveSlots } from '../src/local/saves.js';

const bots = (n) => Array.from({ length: n }, (_, k) => ({ name: `B${k}`, bot: true }));

function playOut(m, limit = 100000) {
  let moves = 0;
  while (m.decision() && moves < limit) { m.step(); moves++; }
  return moves;
}

test('bots finish seeded games in every mode, 2 to 6 players', () => {
  for (const mode of MODES) {
    for (let n = 2; n <= 6; n++) {
      const m = Match.create({ players: bots(n), modeId: mode.id, seed: 1000 + n });
      playOut(m);
      assert.equal(m.decision(), null, `${mode.id} with ${n} players should end`);
      assert.equal(m.results().length, n);
    }
  }
});

test('local rules: glitch and council go to players, never to a crowd or a side vote', () => {
  const kinds = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const m = Match.create({ players: bots(4), modeId: 'quick', seed });
    while (m.decision()) {
      const d = m.decision();
      assert.notEqual(m.controllerOf(d), 'city', `${d.kind} has a player`);
      if (/^glitch|^council/.test(d.kind)) kinds.add(d.kind);
      m.step();
      assert.equal(m.game.sideVote?.() ?? null, null, 'no side vote opens');
    }
  }
  assert.ok(kinds.has('glitch') && kinds.has('council'), `saw ${[...kinds]}`);
});

test('without local rules, the city settles crowd decisions and side votes', () => {
  let crowd = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const m = Match.create({ players: bots(4), modeId: 'quick', seed, rules: { local: false } });
    while (m.decision()) {
      if (m.controllerOf() === 'city') crowd++;
      m.step();
      assert.equal(m.game.sideVote?.() ?? null, null, 'no side vote stays open');
    }
  }
  assert.ok(crowd > 0, 'some crowd decisions came up');
});

test('save and resume continue the exact same game', () => {
  const a = Match.create({ players: [{ name: 'Ann' }, { name: 'Bo', bot: true }, { name: 'Cy', bot: true }], modeId: 'full', seed: 77 });
  for (let i = 0; i < 150 && a.decision(); i++) a.choose(a.autoChoice());
  const snap = JSON.parse(JSON.stringify(a.save()));
  const b = Match.resume(snap);
  assert.deepEqual(b.players, a.players);
  for (let i = 0; i < 300 && a.decision(); i++) {
    const k = a.autoChoice();
    assert.equal(b.autoChoice(), k);
    a.choose(k); b.choose(k);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(b.state)), JSON.parse(JSON.stringify(a.state)));
});

test('disabled options are refused, hidden square shortcuts are allowed', () => {
  const m = Match.create({ players: [{ name: 'Ann' }, { name: 'Bo' }], modeId: 'quick', seed: 5 });
  let sawBuild = false;
  for (let i = 0; i < 4000 && m.decision(); i++) {
    const d = m.decision();
    const bad = d.options.findIndex((o) => o.disabled);
    if (bad !== -1) assert.throws(() => m.choose(bad));
    if (d.kind === 'build') {
      for (const sq of m.clickableSquares(d)) {
        for (const o of m.optionsForSquare(sq, d)) assert.ok(squaresOf(d, d.options[o.index], o.index, m.state).includes(sq));
      }
      if (m.clickableSquares(d).size) sawBuild = true;
    }
    m.choose(m.autoChoice());
  }
  assert.ok(sawBuild, 'a build phase offered squares to click');
});

test('player names replace colour names in prompts', () => {
  const m = Match.create({ players: [{ name: 'Dan', seat: 'cyan' }, { name: 'Pink', seat: 'pink' }], seed: 3 });
  assert.equal(m.players[0].seat, 'cyan');
  assert.equal(m.text('Cyan: roll the dice'), 'Dan: roll the dice');
  assert.equal(m.text('Pink pays Cyan 20'), 'Pink pays Dan 20');
});

test('save slots keep the newest first', () => {
  const store = new Map();
  const slots = new SaveSlots({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) });
  const m = Match.create({ players: bots(3), seed: 9 });
  slots.put('auto', { ...m.save(), savedAt: 1 });
  slots.put('manual', { ...m.save(), savedAt: 2 });
  assert.deepEqual(slots.list().map((s) => s.slot), ['manual', 'auto']);
  assert.ok(Match.resume(slots.get('auto')).decision());
  slots.remove('manual');
  assert.equal(slots.list().length, 1);
});

test('rejects too few or too many players', () => {
  assert.throws(() => Match.create({ players: bots(1) }));
  assert.throws(() => Match.create({ players: bots(7) }));
});
