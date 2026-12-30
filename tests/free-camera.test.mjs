// The free camera's path round the board (src/local/free-camera.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orbit, clampDistance, MIN_DISTANCE, MAX_ZOOM_OUT } from '../src/local/free-camera.js';

const home = { position: [0, 29.6, 20.8], target: [0, 0, 0.9] };
const far = Math.hypot(29.6, 19.9);
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} ≠ ${b}`));

test('no turn and no zoom is exactly the normal view', () => {
  const v = orbit(home, 0, far);
  near(v.position, home.position);
  near(v.target, home.target);
});

test('the camera stays on a circle round the middle, at the same height', () => {
  for (let a = 0; a < 7; a += 0.5) {
    const { position: [x, y, z], target: [tx, , tz] } = orbit(home, a, far);
    assert.ok(Math.abs(Math.hypot(x, z) - 20.8) < 1e-9 && Math.abs(y - 29.6) < 1e-9);
    assert.ok(Math.abs(x * tz - z * tx) < 1e-9, 'the middle stays centred, left to right');
  }
  assert.ok(orbit(home, 0.5, far).position[0] > 0, 'positive = to the right');
});

test('zoomed in all the way it looks at the exact middle', () => {
  near(orbit(home, 1, MIN_DISTANCE).target, [0, 0, 0]);
});

test('zoom has limits both ways, and never forbids the normal distance', () => {
  assert.equal(clampDistance(1, far), MIN_DISTANCE);
  assert.equal(clampDistance(999, far), far * MAX_ZOOM_OUT);
  assert.equal(clampDistance(far, far), far);
});
