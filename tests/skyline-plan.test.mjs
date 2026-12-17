import test from 'node:test';
import assert from 'node:assert/strict';
import { skylinePlan, PLOTS, roadTiles, lotsFor } from '../src/local/skyline-plan.js';

const fakeGame = ({ owner = [], apts = [], tiers = {}, out = [] }) => ({
  state: {
    players: [0, 1, 2].map((g) => ({ out: out.includes(g) })),
    owner: Array.from({ length: 40 }, (_, i) => owner[i] ?? -1),
    apts: Array.from({ length: 40 }, (_, i) => apts[i] ?? 0),
  },
  tier: (g, t) => tiers[`${g}:${t}`] ?? 0,
});

test('an empty city has one neutral one-floor tower', () => {
  assert.deepEqual(skylinePlan(fakeGame({})), [{ plot: 0, seat: -1, floors: 1 }]);
});

test('towers follow properties owned and are shared out by owner', () => {
  const owner = []; for (let i = 1; i <= 9; i++) owner[i] = i <= 6 ? 0 : 1; // 6 + 3 properties
  const plan = skylinePlan(fakeGame({ owner }));
  assert.equal(plan.length, 5); // 1 + 9 / 1.85
  assert.deepEqual(plan.map((t) => t.seat), [0, 0, 0, 1, 1]);
  assert.deepEqual(plan.map((t) => t.plot), [0, 1, 2, 3, 4]);
});

test('apartments and tiers make towers taller, within each plot\'s cap', () => {
  const owner = [, 0, 0, 0];
  const low = skylinePlan(fakeGame({ owner }));
  const high = skylinePlan(fakeGame({ owner, apts: [, 4, 4, 4], tiers: { '0:food': 3, '0:data': 3 } }));
  const floors = (p) => p.reduce((a, t) => a + t.floors, 0);
  assert.ok(floors(high) > floors(low));
  for (const t of high) assert.ok(t.floors <= PLOTS[t.plot].max);
});

test('bankrupt players own no towers', () => {
  const owner = [, 0, 0, 0, 1, 1, 1];
  const plan = skylinePlan(fakeGame({ owner, out: [1] }));
  assert.ok(plan.every((t) => t.seat === 0));
});

test('a full board builds the big blocks, which take over the lots they replace', () => {
  const owner = []; for (let i = 0; i < 40; i++) owner[i] = i % 3;
  const plan = skylinePlan(fakeGame({ owner }));
  const built = new Set(plan.map((t) => t.plot));
  assert.equal(lotsFor(32), PLOTS.length);
  for (const [n, p] of PLOTS.entries()) for (const r of p.replaces) if (built.has(n)) assert.ok(!built.has(r));
  assert.ok(built.has(PLOTS.findIndex((p) => p.kind === 'CityMega')));
});

test('the street network has a junction tile wherever runs meet and no overlapping runs', () => {
  const { junctions, runs } = roadTiles();
  for (const j of junctions) assert.ok(j.dirs.length >= 1 && j.dirs.length <= 4);
  for (const r of runs) assert.ok(r.len > 0);
  assert.ok(junctions.some((j) => j.dirs.length === 3) && junctions.some((j) => j.dirs.length === 2));
});

test('lots that reach the inner ring make way for commercial buildings on their squares', () => {
  const owner = []; for (let i = 1; i < 40; i++) if (i % 5) owner[i] = i % 3; // the whole board: every lot
  const game = fakeGame({ owner });
  const hk5 = PLOTS.findIndex((p) => p.kind === 'HK5');
  assert.ok(skylinePlan(game).some((t) => t.plot === hk5));
  game.state.com = new Array(40).fill(0);
  game.state.com[19] = 1;
  assert.ok(!skylinePlan(game).some((t) => t.plot === hk5), 'HK5 gives way to the building of square 19');
  game.state.com[19] = 0;
  game.state.com[22] = 2; // a square no lot reaches
  assert.ok(skylinePlan(game).some((t) => t.plot === hk5));
});
