import test from 'node:test';
import assert from 'node:assert/strict';
import { skylinePlan, PLOTS } from '../src/local/skyline-plan.js';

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
  assert.equal(plan.length, 4); // 1 + 9 / 3
  assert.deepEqual(plan.map((t) => t.seat), [0, 0, 0, 1]);
  assert.deepEqual(plan.map((t) => t.plot), [0, 1, 2, 3]);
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
