import test from 'node:test';
import assert from 'node:assert/strict';
import { lightSpots, trafficLightSpots, binSpots, kerbSlots, pathLightSpots, KERB } from '../src/local/street-plan.js';
import { roadTiles, ROAD_W, PLOTS } from '../src/local/skyline-plan.js';

const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r;

test('streetlights stand at the road edge, arms over the road', () => {
  const lights = lightSpots();
  assert.ok(lights.length >= 14);
  for (const l of lights) {
    // the arm (+Z turned by rot) points back towards a road centre line
    const ax = Math.sin(l.rot), az = Math.cos(l.rot);
    const onRun = roadTiles().runs.some((r) => (r.alongX
      ? Math.abs(Math.abs(l.z - r.z) - (ROAD_W / 2 - 0.004)) < 1e-6 && Math.sign(r.z - l.z) === Math.sign(az)
      : Math.abs(Math.abs(l.x - r.x) - (ROAD_W / 2 - 0.004)) < 1e-6 && Math.sign(r.x - l.x) === Math.sign(ax)));
    assert.ok(onRun, JSON.stringify(l));
  }
});

test('traffic lights only at junctions of three or more roads, over a road that is there', () => {
  const spots = trafficLightSpots();
  assert.ok(spots.length > 0);
  const tiles = roadTiles().junctions;
  for (const s of spots) {
    const j = tiles.find((t) => t.x === s.junction[0] && t.z === s.junction[1]);
    assert.ok(j.dirs.length >= 3);
    assert.ok(j.dirs.includes(s.rot === 0 ? '+z' : '-z'));
  }
});

test('kerb props keep off the lots, the busy spots and each other', () => {
  const busy = [{ x: 0, z: -0.85, r: 0.5 }];
  const slots = kerbSlots(busy);
  assert.ok(slots.length > 20);
  for (const s of slots) {
    assert.ok(!near(s, busy[0], busy[0].r));
    for (const p of PLOTS) assert.ok(!near(s, p, p.kind === 'snap' ? 0.42 : 0.62));
  }
  // bins on junction corners, off the road
  const js = roadTiles().junctions;
  for (const b of binSpots()) assert.ok(js.some((j) => Math.abs(Math.abs(b.x - j.x) - KERB) < 1e-9 && Math.abs(Math.abs(b.z - j.z) - KERB) < 1e-9));
  assert.ok(KERB > ROAD_W / 2);
});

test('path lights line the street in front of a lot', () => {
  const spots = pathLightSpots(0);
  assert.ok(spots.length >= 2);
  for (const s of spots) assert.ok(Math.hypot(s.x - PLOTS[0].x, s.z - PLOTS[0].z) < 1);
});
