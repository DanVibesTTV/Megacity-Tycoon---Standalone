import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lightSpots, trafficLightSpots, kerbSlots, pathLightSpots } from '../src/local/street-plan.js';
import { theStreets } from '../src/local/street-net.js';
import { PLOTS } from '../src/local/skyline-plan.js';
import { checkStreetPlan, mapModule, DEFAULT, MAP_FILE } from '../tools/models/street-plan-check.mjs';

const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r;
const { nodes, streets } = theStreets();
// How far a point is from a street's centre line.
const away = (s, p) => {
  let d = Infinity;
  for (let at = 0; at <= s.len; at += 0.01) { const q = s.on(at); d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); }
  return d;
};
// The strips the dice roll in along: 0.6 to each side of these lines.
const inRoll = (p) => [-1, 1].some((side) => {
  for (let t = 0; t <= 1; t += 0.01) if (near(p, { x: side * (3.25 - 2.5 * t), z: 2.6 - 2 * t }, 0.59)) return true;
  return false;
});

test('the street plan fits the board, and the game has it as it is', () => {
  const plan = JSON.parse(fs.readFileSync(DEFAULT, 'utf8'));
  assert.deepEqual(checkStreetPlan(plan), { problems: [], notes: [] });
  // (a checkout on Windows may have CRLF line ends)
  assert.equal(fs.readFileSync(MAP_FILE, 'utf8').replaceAll('\r\n', '\n'), mapModule(plan), 'run: npm run streets:check -- --write');
});

test('streetlights stand at the street edge, arms over the street, off the ramps and the dice', () => {
  const lights = lightSpots();
  assert.ok(lights.length >= 20, `${lights.length} lights`);
  for (const l of lights) {
    const s = streets[l.street];
    assert.ok(Math.abs(away(s, l) - (s.width / 2 - 0.004)) < 0.01, JSON.stringify(l));
    // the arm (+Z turned by rot) points back towards the centre line
    assert.ok(away(s, { x: l.x + 0.05 * Math.sin(l.rot), z: l.z + 0.05 * Math.cos(l.rot) }) < away(s, l) - 0.04);
    assert.ok(!nodes[s.from].portal && !nodes[s.to].portal);
    for (const o of streets) if (o !== s) assert.ok(away(o, l) > o.width / 2 - 0.02, `street ${o.id} at ${JSON.stringify(l)}`);
    assert.ok(!inRoll(l));
  }
});

test('traffic lights only at junctions of three or more streets, beside the pavement', () => {
  const spots = trafficLightSpots();
  assert.ok(spots.length >= 4);
  for (const s of spots) {
    assert.ok(nodes[s.node].ends.length >= 3);
    assert.ok(near(s, nodes[s.node], 0.45));
    for (const o of streets) assert.ok(away(o, s) > o.width / 2, `on street ${o.id}: ${JSON.stringify(s)}`);
  }
});

test('kerb props keep off the streets, the lots, the busy spots and the dice', () => {
  const busy = [{ x: -3, z: -0.106, r: 0.5 }];
  const slots = kerbSlots(busy);
  assert.ok(slots.length > 20, `${slots.length} slots`);
  for (const s of slots) {
    assert.ok(!near(s, busy[0], busy[0].r) && !inRoll(s));
    for (const p of PLOTS) assert.ok(!near(s, p, p.kind === 'snap' ? 0.42 : 0.62));
    for (const o of streets) assert.ok(away(o, s) > o.width / 2);
  }
});

test('path lights line the street in front of a lot', () => {
  const lots = PLOTS.map((p, i) => [p, pathLightSpots(i)]).filter(([, s]) => s.length);
  assert.ok(lots.length >= PLOTS.length / 2);
  for (const [p, spots] of lots) for (const s of spots) {
    assert.ok(near(s, p, 1.1));
    for (const o of streets) assert.ok(away(o, s) > o.width / 2);
  }
});
