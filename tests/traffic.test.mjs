import test from 'node:test';
import assert from 'node:assert/strict';
import { createTraffic, roadGraph, CAR_LEN } from '../src/local/traffic.js';

test('every junction can be left (no lane leads nowhere)', () => {
  const { nodes, lanes } = roadGraph();
  assert.ok(lanes.length > 10);
  for (const n of nodes) assert.ok(n.out.length > 0 && n.in.length > 0);
});

for (const count of [3, 6, 10]) {
  test(`${count} cars drive ten minutes without touching or jamming`, () => {
    const t = createTraffic({ count, seed: count * 13 });
    assert.equal(t.cars.length, count);
    const moved = t.cars.map(() => 0);
    let closest = Infinity;
    const last = t.cars.map((c) => [c.x, c.z]);
    let stuckFor = t.cars.map(() => 0), worstStuck = 0;
    for (let i = 0; i < 600 * 20; i++) {
      t.step(1 / 20);
      t.cars.forEach((c, k) => {
        const d = Math.hypot(c.x - last[k][0], c.z - last[k][1]);
        moved[k] += d;
        stuckFor[k] = d < 1e-5 ? stuckFor[k] + 1 / 20 : 0;
        worstStuck = Math.max(worstStuck, stuckFor[k]);
        last[k] = [c.x, c.z];
      });
      for (let a = 0; a < t.cars.length; a++) for (let b = a + 1; b < t.cars.length; b++) {
        closest = Math.min(closest, Math.hypot(t.cars[a].x - t.cars[b].x, t.cars[a].z - t.cars[b].z));
      }
    }
    assert.ok(closest >= CAR_LEN * 0.6, `closest ${closest.toFixed(3)}`);
    assert.ok(worstStuck < 30, `a car waited ${worstStuck.toFixed(1)} s`);
    for (const m of moved) assert.ok(m > 20, `a car only drove ${m.toFixed(1)}`);
  });
}
