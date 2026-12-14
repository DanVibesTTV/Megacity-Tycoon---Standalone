// Where the plaza city's street furniture stands: streetlights along the runs, traffic lights
// and bins at the junctions, benches, posters and crates along the kerbs, path lights in front
// of the lots. Pure layout (no three.js), shared by city-life.js and the tests.
//
// Rotations turn a model that faces +Z (bench seats, light arms, poster fronts) to face the road.

import { roadTiles, ROAD_W, PLOTS } from './skyline-plan.js';

const H = ROAD_W / 2;
export const KERB = H + 0.02;   // just off the pavement: benches, posters, crates, path lights

// Turn that points a model's +Z along (dx, dz).
const facing = (dx, dz) => Math.atan2(dx, dz);

// A point `off` to one side of a run's centre line, `along` it, and the turn that faces the road.
function besideRun(r, side, along, off) {
  return r.alongX
    ? { x: r.x + along, z: r.z + side * off, rot: facing(0, -side) }
    : { x: r.x + side * off, z: r.z + along, rot: facing(-side, 0) };
}

// Streetlights: about one every 0.9 along each long run, alternating sides, arms over the road.
export function lightSpots() {
  const out = [];
  let n = 0;
  for (const r of roadTiles().runs) {
    if (r.len < 0.6) continue;
    const count = Math.max(1, Math.round(r.len / 0.9));
    for (let k = 0; k < count; k++) {
      const along = (k + 0.5) / count * r.len - r.len / 2;
      out.push(besideRun(r, n++ % 2 ? 1 : -1, along, H - 0.004));
    }
  }
  return out;
}

// Traffic lights at junctions of three or four roads: on a corner, hanging over the road on
// the +Z or −Z side (the model's pole is at its left end: corner (−,+) facing +Z, (+,−) facing −Z).
export function trafficLightSpots() {
  const out = [];
  for (const j of roadTiles().junctions) {
    if (j.dirs.length < 3) continue;
    for (const [sx, sz] of [[-1, 1], [1, -1]]) {
      if (!j.dirs.includes(sz > 0 ? '+z' : '-z')) continue;
      out.push({ x: j.x + sx * (H + 0.012), z: j.z + sz * (H + 0.012), rot: sz > 0 ? 0 : Math.PI, junction: [j.x, j.z] });
    }
  }
  return out;
}

// Bins on the other corners of every junction.
export function binSpots() {
  const out = [];
  for (const j of roadTiles().junctions) {
    if (j.dirs.length < 2) continue;
    for (const [sx, sz] of [[1, 1], [-1, -1]]) out.push({ x: j.x + sx * KERB, z: j.z + sz * KERB, rot: facing(-sx, -sz) });
  }
  return out;
}

// Kerb slots along the runs (both sides, every 0.14), clear of the lots, the given busy spots
// ({ x, z, r }) and the junctions. Each: { x, z, rot (faces the road), run }.
export function kerbSlots(busy = []) {
  const lots = PLOTS.map((p) => ({ x: p.x, z: p.z, r: p.kind === 'snap' ? 0.42 : 0.62 }));
  const avoid = [...lots, ...busy];
  const out = [];
  roadTiles().runs.forEach((r, run) => {
    if (r.len < 0.5) return;
    const count = Math.floor((r.len - 0.2) / 0.14);
    for (const side of [-1, 1]) {
      for (let k = 0; k < count; k++) {
        const along = (k + 0.5) / count * (r.len - 0.2) - (r.len - 0.2) / 2;
        const s = besideRun(r, side, along, KERB);
        if (avoid.some((b) => Math.hypot(b.x - s.x, b.z - s.z) < b.r)) continue;
        out.push({ ...s, run });
      }
    }
  });
  return out;
}

// Path lights in front of a lot: a pair on each side of its frontage on the nearest street.
export function pathLightSpots(plot) {
  const p = PLOTS[plot];
  let best = null;
  for (const r of roadTiles().runs) {
    const along = r.alongX ? p.x - r.x : p.z - r.z;
    const across = r.alongX ? p.z - r.z : p.x - r.x;
    if (Math.abs(along) > r.len / 2 || Math.abs(across) < H) continue;
    if (!best || Math.abs(across) < Math.abs(best.across)) best = { r, along, across };
  }
  if (!best || Math.abs(best.across) > 0.95) return [];
  const { r, along, across } = best;
  const side = Math.sign(across);
  return [-0.24, -0.12, 0.12, 0.24]
    .map((d) => along + d)
    .filter((a) => Math.abs(a) < r.len / 2 - 0.05)
    .map((a) => besideRun(r, side, a, H + 0.008));
}
