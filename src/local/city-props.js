// Street furniture and rooftops for the plaza city (part of city-life.js): streetlights along
// the streets (in place of the road kit's poles), traffic lights and bins at the junctions,
// benches with people sitting on them, posters along the kerbs, path lights in front of the
// built lots, and on the roofs antennas, water tanks, vents and billboards. Billboards and
// posters show the streamer's emotes (billboard-screen.js).
//
//   const props = createCityProps(stage, { spawn, drop, instance, top, busy, seed });
//   (instance(obj): draw a placed prop instanced, see instancer.js)
//   props.sync(level, builtPlots); props.tick(t, animated); props.dispose();

import * as THREE from 'three';
import { PLOTS } from './skyline-plan.js';
import { lightSpots, trafficLightSpots, binSpots, kerbSlots, pathLightSpots } from './street-plan.js';
import { createScreens } from './billboard-screen.js';
import { fullDetail } from './lod.js';

const ROOF_KINDS = ['Roof_ANT_1_1', 'Roof_ANT_1_5', 'Roof_ANT_1_10', 'Roof_ANT_2_13', 'Roof_ANT_3_8', 'Roof_WT_1', 'Roof_WT_2',
  'Roof_WT_3', 'Roof_Vents_1', 'Roof_ST_1', 'Roof_STC_2', 'Roof_STC_3'];
const BOARDS = ['Billboard1', 'Billboard2', 'Billboard3'];
const POSTERS = ['Poster1', 'Poster2', 'Poster3'];
const SITTERS = ['PersonM', 'PersonF'];
const LIFT = 0.035; // the traffic lights stand on a post this tall, clear of the cars

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCityProps(stage, { spawn, drop, instance = () => {}, top, busy = [], seed = 11 }) {
  const screens = createScreens({ onChange: () => stage.invalidate?.() });
  let screenSeed = 0;
  const rand = rng(seed);
  const shuffled = (list, r = rand) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Gives a billboard or poster its own glitch screen.
  function lightUp(m) {
    m.obj.traverse((o) => {
      if (!o.isMesh || o.material?.name !== 'SCREEN') return;
      o.geometry.computeBoundingBox();
      const s = o.geometry.boundingBox.getSize(new THREE.Vector3());
      o.material = screens.material(screenSeed++, s.x / Math.max(1e-6, s.y));
      o.userData.screen = true;
    });
    return m;
  }
  const put = (kind, x, y, z, rot, parent = undefined) => {
    const m = spawn(kind, parent);
    if (!m) return null;
    m.obj.position.set(x, y, z);
    m.obj.rotation.y = rot;
    if (/^(Billboard|Poster)/.test(kind)) lightUp(m);
    instance(m.obj); // all of these stand still: drawn instanced (screens stay as they are)
    return m;
  };
  const remove = (m) => {
    if (!m) return;
    m.obj.traverse((o) => { if (o.userData.screen) screens.forget(o.material); });
    drop(m);
  };

  // ── always there: streetlights (the kit's poles go) and traffic lights ──
  const fixed = [];
  const poles = stage.scene.getObjectByName('cityLightPoles');
  const streetlights = lightSpots().map((s) => put('StreetLight', s.x, top, s.z, s.rot)).filter(Boolean);
  if (streetlights.length && poles) poles.visible = false;
  fixed.push(...streetlights);
  for (const s of trafficLightSpots()) {
    const m = put('TrafficLight', 0, 0, 0, s.rot);
    if (!m) continue;
    // the model's post stands at its left end: put that on the corner, raised on a post
    const box = new THREE.Box3().setFromObject(m.obj);
    const foot = new THREE.Vector3(box.min.x + 0.0015, 0, (box.min.z + box.max.z) / 2 - 0.004);
    m.obj.position.set(s.x - foot.x, top + LIFT, s.z - foot.z);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0026, LIFT, 8), POST_MAT);
    post.position.set(s.x, top + LIFT / 2, s.z);
    post.userData.own = true;
    m.obj.parent.add(post);
    m.post = post;
    fixed.push(m);
  }

  // ── grow with the city: bins, benches (with sitters), posters, path lights ──
  const bins = shuffled(binSpots());
  const lights = [...streetlights.map((m) => ({ x: m.obj.position.x, z: m.obj.position.z, r: 0.06 }))];
  const fronts = PLOTS.map((_, i) => pathLightSpots(i));
  const slots = shuffled(kerbSlots([...busy, ...lights, ...fronts.flat().map((p) => ({ ...p, r: 0.07 }))]));
  // spread out: no two kerb props within 0.25 of each other
  const kerb = [];
  for (const s of slots) if (!kerb.some((k) => Math.hypot(k.x - s.x, k.z - s.z) < 0.25)) kerb.push(s);
  const benchSpots = kerb.filter((_, i) => i % 3 !== 2), posterSpots = kerb.filter((_, i) => i % 3 === 2);
  const made = { bins: [], benches: [], posters: [], fronts: new Map() };

  function grow(list, n, make) {
    while (list.length > n) [list.pop()].flat().forEach(remove);
    while (list.length < n) { const m = make(list.length); if (!m) break; list.push(m); }
  }
  function bench(i) {
    const s = benchSpots[i];
    const b = put('Bench', s.x, top, s.z, s.rot);
    if (!b) return null;
    const out = [b];
    if (i % 2 === 0) {
      const p = spawn(SITTERS[(i / 2) % 2]);
      if (p?.clips.sit) {
        p.clips.sit.play();
        p.mixer.update(0);
        // feet on the ground, hips over the seat
        p.obj.rotation.y = s.rot;
        p.obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(p.obj, true);
        const hips = p.obj.getObjectByProperty('isBone', true);
        const h = hips ? hips.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
        const along = (Math.floor(rand() * 3) - 1) * 0.028; // one of its three seats
        const seat = new THREE.Vector3(along, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
        p.obj.position.set(s.x + seat.x - h.x, top - box.min.y, s.z + seat.z - h.z);
        out.push(p);
      } else if (p) drop(p);
    }
    return out;
  }

  // ── roofs: clutter and billboards on each built tower, found by looking down on it ──
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const roofCache = new Map(); // landmark plot → spots (they never change)
  const queue = [];
  let job = null; // the roof being looked at
  const decorated = new WeakSet();
  let roofProps = []; // { group, m }: they go with their tower
  // A generator: it yields before each ray, so the work can be spread over frames. Only
  // run while the tower stands at full height (not rising).
  function* roofSpots(group) {
    group.updateMatrixWorld(true);
    fullDetail(group); // the real roof, not a far-away simplified one
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const step = Math.max(0.045, Math.max(size.x, size.z) / 16);
    const grid = new Map();
    const nrm = new THREE.Vector3();
    for (let x = box.min.x + step / 2; x < box.max.x; x += step) {
      for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
        yield;
        fullDetail(group); // a frame may have run since the last ray
        ray.set(new THREE.Vector3(x, box.max.y + 0.05, z), down);
        const hit = ray.intersectObject(group, true)[0];
        if (!hit?.face || hit.point.y < top + 0.1) continue;
        nrm.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        if (nrm.y < 0.9) continue;
        grid.set(`${Math.round((x - box.min.x) / step)},${Math.round((z - box.min.z) / step)}`, { x, z, y: hit.point.y });
      }
    }
    // a spot is usable where its neighbours (within `r` cells) are roof at the same height
    const spots = [];
    for (const [k, p] of grid) {
      const [i, j] = k.split(',').map(Number);
      let room = 0;
      for (let r = 1; r <= 3; r++) {
        let ok = true;
        for (let di = -r; di <= r && ok; di++) for (let dj = -r; dj <= r && ok; dj++) {
          const q = grid.get(`${i + di},${j + dj}`);
          if (!q || Math.abs(q.y - p.y) > 0.012) ok = false;
        }
        if (!ok) break;
        room = r * step;
      }
      if (room > 0) spots.push({ ...p, room });
    }
    // to the tower's own frame (it may be turned or scaled)
    const inv = group.matrixWorld.clone().invert();
    return spots.map((p) => ({ ...new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(inv), room: p.room }));
  }
  function* decorate(group) {
    const plot = group.userData.plot;
    const landmark = group.userData.landmark;
    let spots = landmark && roofCache.get(plot);
    if (!spots) { spots = yield* roofSpots(group); if (landmark) roofCache.set(plot, spots); }
    if (!spots.length || !group.parent) return;
    const r = rng(seed * 31 + plot * 7 + (group.userData.height * 1000 | 0));
    const placed = [];
    const ws = group.getWorldScale(new THREE.Vector3());
    const wq = group.getWorldQuaternion(new THREE.Quaternion());
    const turn = new THREE.Euler().setFromQuaternion(wq, 'YXZ').y;
    const add = (kind, p, rot, rad) => {
      const m = put(kind, p.x, p.y, p.z, rot - turn, group);
      if (!m) return;
      m.obj.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
      placed.push({ x: p.x * ws.x, z: p.z * ws.z, r: rad });
      roofProps.push({ group, m });
    };
    const free = (p, rad) => placed.every((q) => Math.hypot(q.x - p.x * ws.x, q.z - p.z * ws.z) > rad + q.r);
    // a billboard facing the camera on roomy roofs, every other tower
    const roomy = shuffled(spots.filter((p) => p.room >= 0.07), r);
    if (roomy.length && r() < 0.6) add(BOARDS[plot % 3], roomy[0], (r() - 0.5) * 0.5, 0.09);
    // clutter
    const want = Math.min(6, 1 + Math.floor(spots.length / 6));
    for (const p of shuffled(spots, r)) {
      if (placed.length >= want + 1) break;
      const kind = ROOF_KINDS[Math.floor(r() * ROOF_KINDS.length)];
      const rad = ROOF_SIZE[kind] ?? 0.03;
      if (p.room < rad * 0.8 || !free(p, rad)) continue;
      add(kind, p, Math.floor(r() * 4) * Math.PI / 2, rad);
    }
  }
  function towers() {
    const sky = stage.scene.getObjectByName('citySkyline');
    return sky ? sky.children.filter((g) => g.userData.plot != null) : [];
  }

  return {
    sync(level, built) {
      grow(made.bins, Math.min(bins.length, level ? 2 + level * 2 : 0), (i) => put('Bin', bins[i].x, top, bins[i].z, bins[i].rot));
      grow(made.benches, Math.min(benchSpots.length, level ? 1 + Math.floor(level * 0.8) : 0), bench);
      grow(made.posters, Math.min(posterSpots.length, Math.floor(level / 2)), (i) => put(POSTERS[i % 3], posterSpots[i].x, top, posterSpots[i].z, posterSpots[i].rot));
      for (const [plot, list] of made.fronts) if (!built.has(plot)) { list.forEach(remove); made.fronts.delete(plot); }
      for (const plot of built) {
        if (made.fronts.has(plot)) continue;
        made.fronts.set(plot, fronts[plot].map((s) => put('PathLight', s.x, top, s.z, s.rot)).filter(Boolean));
      }
      roofProps = roofProps.filter((p) => p.group.parent || (remove(p.m), false));
      for (const g of towers()) if (!decorated.has(g)) { decorated.add(g); queue.push(g); }
    },
    // Roofs are looked at a few milliseconds per call (call it each frame), or all at once.
    work(all = false) {
      const until = performance.now() + (all ? Infinity : 4);
      while (performance.now() < until) {
        if (!job) {
          const i = queue.findIndex((g) => !g.parent || g.scale.y >= 1);
          if (i < 0) return;
          const g = queue.splice(i, 1)[0];
          if (!g.parent) continue;
          job = decorate(g);
        }
        if (job.next().done) job = null;
      }
    },
    tick(t, animated) { screens.tick(t, animated); },
    dispose() {
      for (const list of [fixed, made.bins, made.benches, made.posters, ...made.fronts.values()]) list.flat().forEach(remove);
      for (const m of fixed) m.post?.removeFromParent();
      roofProps.forEach((p) => remove(p.m));
      roofProps = [];
      if (poles) poles.visible = true;
      screens.dispose();
    },
  };
}

const POST_MAT = new THREE.MeshStandardMaterial({ color: 0xff4fb8, emissive: 0x5a0f40, metalness: 0.4, roughness: 0.4 });
// Footprint radius of the rooftop pieces (board units, from prop-rooftops.glb).
const ROOF_SIZE = {
  Roof_ANT_1_1: 0.028, Roof_ANT_1_5: 0.028, Roof_ANT_1_10: 0.028, Roof_ANT_2_13: 0.046, Roof_ANT_3_8: 0.028,
  Roof_WT_1: 0.041, Roof_WT_2: 0.048, Roof_WT_3: 0.03, Roof_Vents_1: 0.046, Roof_ST_1: 0.065, Roof_STC_2: 0.052, Roof_STC_3: 0.037,
};
