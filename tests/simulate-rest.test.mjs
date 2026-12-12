// "Only bots left": Match.onlyBotsLeft() and Match.simulate() (src/local/match.js), used by
// src/local/simulate-view.js to finish a game without playing it out on the board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../src/local/match.js';

const lineup = (humans, n = 4) => Array.from({ length: n }, (_, k) => ({ bot: k >= humans }));

// Plays everyone (the human too, as a bot would) until the human at seat 0 is bankrupt.
function humanOut(modeId = 'classic') {
  for (let seed = 1; seed < 400; seed++) {
    const m = Match.create({ players: lineup(1), modeId, seed });
    while (m.decision() && !m.state.players[0].out) m.step();
    if (m.decision() && m.state.players[0].out) return m;
  }
  throw new Error('no seed where the human goes out first');
}

test('only bots left: false while a human is in, true once every human is out', () => {
  const m = Match.create({ players: lineup(1), modeId: 'quick', seed: 3 });
  assert.equal(m.onlyBotsLeft(), false);
  const out = humanOut();
  assert.equal(out.onlyBotsLeft(), true);
  assert.equal(Match.create({ players: lineup(0), modeId: 'quick', seed: 3 }).onlyBotsLeft(), true);
});

test('simulate never plays a human decision', () => {
  const m = Match.create({ players: lineup(1), modeId: 'quick', seed: 5 });
  while (m.controllerOf() !== 'human') m.step();
  assert.deepEqual(m.simulate(), { moves: 0, over: false });
});

test('simulate finishes the game in slices, with the same result as stepping', () => {
  for (const modeId of ['quick', 'full', 'classic']) {
    const a = Match.create({ players: lineup(0), modeId, seed: 11 });
    const b = Match.create({ players: lineup(0), modeId, seed: 11 });
    while (b.decision()) b.step();
    let slices = 0;
    let t = 0;
    while (a.decision()) { a.simulate({ budgetMs: 5, now: () => (t += 1) }); slices++; }
    assert.ok(slices > 1, `${modeId}: ran in slices`);
    assert.deepEqual(a.results().map((r) => r.g), b.results().map((r) => r.g));
    assert.equal(a.progress().share, 1);
  }
});

test('a simulated rest is recorded in match history round by round, cash flow included', () => {
  const m = humanOut('full');
  const from = m.state.round;
  let rounds = 0;
  m.on('round', () => rounds++);
  m.simulate();
  assert.equal(m.decision(), null);
  const entry = m.history.finish();
  assert.ok(rounds >= 1 && m.state.round > from);
  // one point at the start, then one per finished round
  assert.equal(entry.points.length, entry.flows.length + 1);
  assert.ok(entry.flows.length >= Math.min(m.state.round, m.rules.maxRounds) - 1);
  const last = entry.flows.at(-1);
  assert.ok(last.some((f) => Object.values(f ?? {}).some((v) => v > 0)), 'the last simulated round has cash flow');
  assert.ok(entry.highlights.some((h) => h.kind === 'bankrupt' && h.seat === 0), 'the human bankruptcy is a highlight');
});

test('saving part way through a simulation resumes into the same game', () => {
  const a = humanOut('classic');
  a.simulate({ maxMoves: 120 });
  const save = JSON.parse(JSON.stringify(a.save()));
  const b = Match.resume(save);
  assert.equal(b.onlyBotsLeft(), true);
  a.simulate();
  b.simulate();
  assert.deepEqual(b.results().map((r) => r.g), a.results().map((r) => r.g));
  assert.deepEqual(b.history.finish().points.at(-1), a.history.finish().points.at(-1));
});

test('progress: share of rounds with a limit, open-ended in Classic', () => {
  const q = Match.create({ players: lineup(0), modeId: 'quick', seed: 2 });
  assert.equal(q.progress().maxRounds, 8);
  assert.ok(q.progress().share >= 0 && q.progress().share < 1);
  const c = Match.create({ players: lineup(0), modeId: 'classic', seed: 2 });
  assert.equal(c.progress().share, null);
  assert.equal(c.progress().left, 4);
});
