// Street traffic for the plaza city: cars that drive the street network (skyline-plan.js ROADS)
// on the right-hand lane and never run into each other. No three.js here (testable under node,
// reusable by another engine); src/local/city-life.js puts models on the positions.
//
// How nobody crashes:
//   - on a lane, a car keeps at least GAP behind the car ahead of it (also while that car is
//     still crossing the junction it just entered)
//   - a junction holds one car at a time, and a car only enters it when the lane it will leave
//     by has room for it, so it never stops inside a junction (and junctions can't jam each
//     other)
//
//   const t = createTraffic({ count: 6, seed: 1 });
//   t.step(dt);                  // seconds
//   t.cars → [{ id, x, z, heading }]   heading: radians about Y, 0 = facing +Z
//   t.add() → a new car (on a free lane) or null;  t.remove() → the last car, taken away

import { ROADS, ROAD_W } from './skyline-plan.js';

export const CAR_LEN = 0.14;            // board units, the longest car (models are fitted to it)
export const LANE = 0.06;              // lane centre from the road's centre line
export const GAP = CAR_LEN + 0.035;     // centre to centre, nose to tail plus a little
const JR = ROAD_W / 2;                  // a junction is the square where roads cross
const STOP = JR + CAR_LEN / 2;          // where a lane begins and ends, from the junction centre
const ACCEL = 0.6;                      // units/s²
const TURN_SPEED = 0.55;                // share of top speed inside a junction

// The street network as directed lanes between junctions (right-hand traffic).
export function roadGraph(roads = ROADS) {
  const key = (x, z) => `${x.toFixed(3)},${z.toFixed(3)}`;
  const nodes = [];
  const byKey = new Map();
  const node = (x, z) => {
    const k = key(x, z);
    if (!byKey.has(k)) { byKey.set(k, nodes.length); nodes.push({ x, z, out: [], in: [] }); }
    return byKey.get(k);
  };
  for (const [x1, z1, x2, z2] of roads) { node(x1, z1); node(x2, z2); }
  const lanes = [];
  const edge = (a, b) => {
    const A = nodes[a], B = nodes[b];
    const L = Math.hypot(B.x - A.x, B.z - A.z);
    const dx = (B.x - A.x) / L, dz = (B.z - A.z) / L;
    const rx = -dz, rz = dx; // the driver's right
    const lane = {
      id: lanes.length, from: a, to: b, dx, dz,
      x0: A.x + dx * STOP + rx * LANE, z0: A.z + dz * STOP + rz * LANE,
      len: Math.max(0, L - 2 * STOP),
    };
    lanes.push(lane);
    A.out.push(lane.id);
    B.in.push(lane.id);
  };
  for (const [x1, z1, x2, z2] of roads) {
    const alongX = Math.abs(z2 - z1) < 1e-6;
    const lo = alongX ? Math.min(x1, x2) : Math.min(z1, z2), hi = alongX ? Math.max(x1, x2) : Math.max(z1, z2);
    const on = nodes.map((n, i) => [n, i]).filter(([n]) => (alongX ? Math.abs(n.z - z1) < 1e-6 && n.x >= lo - 1e-6 && n.x <= hi + 1e-6
      : Math.abs(n.x - x1) < 1e-6 && n.z >= lo - 1e-6 && n.z <= hi + 1e-6)).sort(([a], [b]) => (alongX ? a.x - b.x : a.z - b.z));
    for (let i = 0; i + 1 < on.length; i++) { edge(on[i][1], on[i + 1][1]); edge(on[i + 1][1], on[i][1]); }
  }
  return { nodes, lanes };
}

// The path through a junction from lane a's end to lane b's start: a cubic Bézier.
function junctionPath(a, b) {
  const p0 = [a.x0 + a.dx * a.len, a.z0 + a.dz * a.len];
  const p3 = [b.x0, b.z0];
  const k = STOP * (a.dx * b.dx + a.dz * b.dz < -0.5 ? 1.4 : 0.75); // U-turns swing wider
  const p1 = [p0[0] + a.dx * k, p0[1] + a.dz * k], p2 = [p3[0] - b.dx * k, p3[1] - b.dz * k];
  const at = (t) => {
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const d = [-3 * u * u, 3 * u * u - 6 * u * t, 6 * u * t - 3 * t * t, 3 * t * t];
    const P = [p0, p1, p2, p3];
    return {
      x: P.reduce((s, p, i) => s + p[0] * w[i], 0), z: P.reduce((s, p, i) => s + p[1] * w[i], 0),
      hx: P.reduce((s, p, i) => s + p[0] * d[i], 0), hz: P.reduce((s, p, i) => s + p[1] * d[i], 0),
    };
  };
  // arc-length table so cars move at an even speed
  const N = 24, table = [0];
  let prev = at(0), len = 0;
  for (let i = 1; i <= N; i++) { const p = at(i / N); len += Math.hypot(p.x - prev.x, p.z - prev.z); table.push(len); prev = p; }
  const pos = (s) => {
    let i = 1;
    while (i < N && table[i] < s) i++;
    const t = (i - 1 + Math.min(1, Math.max(0, (s - table[i - 1]) / ((table[i] - table[i - 1]) || 1)))) / N;
    return at(t);
  };
  return { len, pos };
}

// Small seeded random numbers (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTraffic({ count = 4, seed = 1, speed = 0.42, graph = roadGraph() } = {}) {
  const { nodes, lanes } = graph;
  const rand = rng(seed);
  const paths = new Map(); // "a>b" → junction path
  const pathOf = (a, b) => {
    const k = `${a}>${b}`;
    if (!paths.has(k)) paths.set(k, junctionPath(lanes[a], lanes[b]));
    return paths.get(k);
  };
  const busy = new Map(); // junction node → car inside it
  const cars = [];

  function pickNext(laneId) {
    const L = lanes[laneId];
    const outs = nodes[L.to].out;
    const fwd = outs.filter((o) => lanes[o].to !== L.from);
    const pool = fwd.length ? fwd : outs; // U-turn only at a dead end
    return pool[Math.floor(rand() * pool.length)];
  }
  // Cars spread over the longest lanes to start, one per lane.
  const starts = lanes.filter((l) => l.len >= GAP).sort((a, b) => b.len - a.len || a.id - b.id);
  for (let i = 0; i < Math.min(count, starts.length); i++) {
    const lane = starts[(i * 7) % starts.length];
    if (cars.some((c) => c.lane === lane.id)) continue;
    cars.push({ id: i, lane: lane.id, s: lane.len * (0.3 + 0.4 * rand()), v: 0, top: speed * (0.85 + 0.3 * rand()), next: pickNext(lane.id), j: null, x: 0, z: 0, heading: 0 });
  }

  // How far along its lane the car may go: behind the car ahead, or the stop line.
  function limitOf(car) {
    const L = lanes[car.lane];
    let lim = L.len;
    for (const o of cars) {
      if (o === car) continue;
      // a car still on my lane ahead of me, or one crossing the junction out of my lane
      const os = o.lane === car.lane ? (o.j ? L.len + o.j.s : o.s) : null;
      if (os != null && os > car.s - 1e-9 && o !== car) lim = Math.min(lim, os - GAP);
    }
    return lim;
  }
  // Can the car at its stop line enter the junction now?
  function mayEnter(car) {
    const node = lanes[car.lane].to;
    if (busy.has(node)) return false;
    const room = cars.every((o) => o === car || o.lane !== car.next || o.j || o.s >= GAP);
    // nobody may be crossing out of the lane I'm going to... (they would be busy here anyway)
    return room;
  }

  function stepCar(car, dt) {
    const want = car.j ? car.top * TURN_SPEED : car.top;
    if (car.j) {
      car.v = Math.min(want, car.v + ACCEL * dt);
      car.j.s += car.v * dt;
      if (car.j.s >= car.j.path.len) {
        busy.delete(car.j.node);
        const over = car.j.s - car.j.path.len;
        car.lane = car.next;
        car.s = Math.min(over, Math.max(0, limitOf({ ...car, j: null, s: 0 })));
        car.j = null;
        car.next = pickNext(car.lane);
      }
      return;
    }
    const L = lanes[car.lane];
    let lim = limitOf(car);
    const atStop = car.s >= L.len - 1e-6;
    if (atStop && lim >= L.len - 1e-6 && mayEnter(car)) {
      const node = L.to;
      busy.set(node, car);
      car.j = { node, s: 0, path: pathOf(car.lane, car.next) };
      return;
    }
    // brake so as to stop at the limit
    const room = Math.max(0, lim - car.s);
    const vStop = Math.sqrt(2 * ACCEL * 1.5 * room);
    car.v = Math.min(want, vStop, car.v + ACCEL * dt);
    car.s = Math.min(lim, car.s + car.v * dt, L.len);
    if (car.s < 0) car.s = 0;
    if (lim <= car.s + 1e-9) car.v = Math.min(car.v, 0.02);
  }

  function place(car) {
    if (car.j) {
      const p = car.j.path.pos(car.j.s);
      car.x = p.x; car.z = p.z; car.heading = Math.atan2(p.hx, p.hz);
    } else {
      const L = lanes[car.lane];
      car.x = L.x0 + L.dx * car.s; car.z = L.z0 + L.dz * car.s; car.heading = Math.atan2(L.dx, L.dz);
    }
  }

  // A new car on an empty lane (null if none is free), or the last car taken off the street.
  let nextId = cars.length;
  function add() {
    const free = starts.filter((l) => !cars.some((c) => c.lane === l.id || (c.j && c.next === l.id)));
    if (!free.length) return null;
    const lane = free[Math.floor(rand() * free.length)];
    const car = { id: nextId++, lane: lane.id, s: lane.len * 0.5, v: 0, top: speed * (0.85 + 0.3 * rand()), next: pickNext(lane.id), j: null, x: 0, z: 0, heading: 0 };
    cars.push(car);
    place(car);
    return car;
  }
  function remove() {
    const car = cars.pop();
    if (car?.j) busy.delete(car.j.node);
    return car ?? null;
  }

  const api = {
    cars,
    graph,
    add,
    remove,
    step(dt) {
      // small fixed steps keep the gaps exact at any frame rate
      for (let left = Math.min(dt, 0.5); left > 1e-6; left -= 1 / 60) {
        const h = Math.min(1 / 60, left);
        // leaders first: furthest along their lane
        const order = [...cars].sort((a, b) => (b.j ? 1e3 + b.j.s : b.s) - (a.j ? 1e3 + a.j.s : a.s));
        for (const c of order) stepCar(c, h);
      }
      cars.forEach(place);
    },
  };
  cars.forEach(place);
  return api;
}
