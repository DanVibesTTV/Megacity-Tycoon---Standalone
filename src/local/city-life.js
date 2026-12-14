// Street life in the plaza city: hover cars driving the streets (traffic.js keeps them apart),
// people walking the pavements, crates along the kerbs, and set pieces with their own people:
// a cargo lift with its fixer robot, a hologram robot with an onlooker, a guarded turret and a
// parked walker. Cars stand by the filling station once it is built. It all grows with the city
// (skyline-plan.js cityLevel) and moves while board animations are on.
//
//   const life = createCityLife(stage, { lib });   // lib: await models.life()
//   life.sync(game); life.setAnimated(on); life.setSpeed(mul); life.setDensity(d); life.setDetail(fn); life.dispose();
//
// Kept out of games/megacity/renderer.js (synced from the stream version).

import * as THREE from 'three';
import { roadTiles, ROAD_W, PLOTS, skylinePlan, cityLevel } from './skyline-plan.js';
import { createTraffic } from './traffic.js';
import { createCityProps } from './city-props.js';
import { createInstancer } from './instancer.js';
import { fullDetail } from './lod.js';

const TOP = 0.402;          // the board's top face (as in city-skyline.js)
const HOVER = 0.014;        // hover cars float this high
const WALK_OFF = ROAD_W / 2 - 0.03;  // pavement line from a road's centre
const CRATE_OFF = ROAD_W / 2 + 0.03; // crates stand just off the pavement
const WALK_SPEED = 0.045;   // units/s
const CARS = ['CarHover', 'CarBubble', 'CarViper', 'CarCountach', 'Bike', 'CarViper2'];
const WALKERS = ['PersonF', 'Trooper', 'PersonM', 'PersonF', 'PersonM', 'Trooper'];

// Set pieces: from city level `at` on. Spots are clear of the streets and lots.
const PIECES = [
  { kind: 'Walker', at: 4, x: -4.2, z: -2.8, rot: 0.7 },
  { kind: 'HoloBot', at: 6, x: 1.86, z: -4.3, rot: 0, crew: { kind: 'Hue', x: 1.98, z: -3.98, rot: Math.PI + 0.4 } },
  { kind: 'Lift', at: 8, x: -1.86, z: -4.3, rot: Math.PI / 2, crew: { kind: 'Fixer', x: -1.98, z: -3.98, rot: Math.PI - 0.5 } },
  { kind: 'Turret', at: 10, x: 4.28, z: -2.8, rot: -2.4, crew: { kind: 'Trooper', x: 4.02, z: -2.62, rot: -1.2, idle: true } },
];
// Cars waiting at the filling station's pumps (station-relative), once it is built.
const PUMP_CARS = [{ kind: 'CarBubble', x: -0.15, z: 0.0, rot: 0 }, { kind: 'CarCountach', x: 0.15, z: 0.0, rot: Math.PI }];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCityLife(stage, { lib, seed = 7 }) {
  const root = new THREE.Group();
  root.name = 'cityLife';
  stage.scene.add(root);
  let animated = true, speedMul = 1, disposed = false, level = -1;
  let density = 1, lastGame = null; // graphics quality: share of the cars and people (setDensity)
  const mixers = new Set();

  const spawn = (kind, parent = root) => {
    const m = lib.make(kind);
    if (!m) return null;
    parent.add(m.obj);
    if (m.mixer) mixers.add(m.mixer);
    return m;
  };
  // Props that stand still are drawn instanced (one draw call per repeated part).
  const inst = createInstancer(stage.scene);
  const drop = (m) => {
    if (!m) return;
    inst.remove(m.obj);
    m.obj.removeFromParent();
    if (m.mixer) { m.mixer.stopAllAction(); mixers.delete(m.mixer); }
  };

  // ── traffic ──
  const traffic = createTraffic({ count: 0, seed });
  const carModels = new Map(); // car id → model
  function placeCars(t) {
    for (const c of traffic.cars) {
      const m = carModels.get(c.id);
      if (!m) continue;
      const bob = m.kind === 'Bike' ? 0 : Math.sin(t * 2.3 + c.id * 1.7) * 0.004;
      m.obj.position.set(c.x, TOP + (m.kind === 'Bike' ? 0.002 : HOVER) + bob, c.z);
      m.obj.rotation.y = c.heading;
    }
  }
  function setCars(n) {
    while (traffic.cars.length > n) { const c = traffic.remove(); drop(carModels.get(c.id)); carModels.delete(c.id); }
    while (traffic.cars.length < n) {
      const c = traffic.add();
      if (!c) break;
      const kind = CARS[c.id % CARS.length];
      const m = spawn(kind);
      if (m) { m.kind = kind; carModels.set(c.id, m); }
    }
  }

  // ── pavements: one walker per stretch of pavement, so nobody bumps into anybody ──
  const strips = [];
  for (const r of roadTiles().runs) {
    if (r.len < 0.5) continue;
    for (const side of [-1, 1]) {
      const half = r.len / 2 - 0.04;
      const a = r.alongX ? [r.x - half, r.z + side * WALK_OFF] : [r.x + side * WALK_OFF, r.z - half];
      const b = r.alongX ? [r.x + half, r.z + side * WALK_OFF] : [r.x + side * WALK_OFF, r.z + half];
      strips.push({ a, b, len: half * 2 });
    }
  }
  const rand = rng(seed);
  for (let i = strips.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [strips[i], strips[j]] = [strips[j], strips[i]]; }
  const people = []; // { m, strip, s, dir, turning }
  function setPeople(n) {
    n = Math.min(n, strips.length);
    while (people.length > n) drop(people.pop().m);
    while (people.length < n) {
      const i = people.length;
      const kind = WALKERS[i % WALKERS.length];
      const m = spawn(kind);
      if (!m) break;
      m.clips.walk?.play();
      if (m.clips.walk) m.clips.walk.time = rand();
      people.push({ m, strip: strips[i], s: rand() * strips[i].len, dir: rand() < 0.5 ? 1 : -1, turn: 0 });
    }
  }
  function placePeople(dt) {
    for (const p of people) {
      const { a, b, len } = p.strip;
      if (p.turn > 0) p.turn = Math.max(0, p.turn - dt);
      else {
        p.s += p.dir * WALK_SPEED * dt;
        if (p.s > len || p.s < 0) { p.s = Math.min(len, Math.max(0, p.s)); p.dir *= -1; p.turn = 0.5; }
      }
      const k = p.s / len;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      p.m.obj.position.set(a[0] + (b[0] - a[0]) * k, TOP + 0.004, a[1] + (b[1] - a[1]) * k);
      const want = Math.atan2(dx * p.dir, dz * p.dir);
      const cur = p.m.obj.rotation.y;
      const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
      p.m.obj.rotation.y = cur + diff * Math.min(1, dt * 8);
    }
  }

  // ── set pieces, the station's cars, crates ──
  const pieces = new Map(); // index → [models]
  function setPieces(lvl) {
    PIECES.forEach((p, i) => {
      const want = lvl >= p.at;
      if (want === pieces.has(i)) return;
      if (!want) { pieces.get(i).forEach(drop); pieces.delete(i); return; }
      const list = [];
      const m = spawn(p.kind);
      if (m) {
        m.obj.position.set(p.x, TOP + 0.003, p.z);
        m.obj.rotation.y = p.rot;
        const clip = m.clips.idle;
        if (clip) { clip.play(); clip.time = rand() * clip.getClip().duration; }
        list.push(m);
      }
      if (p.crew) {
        const c = spawn(p.crew.kind);
        if (c) {
          c.obj.position.set(p.crew.x, TOP + 0.004, p.crew.z);
          c.obj.rotation.y = p.crew.rot;
          c.clips.idle?.play();
          list.push(c);
        }
      }
      pieces.set(i, list);
    });
  }
  // The top of whatever the skyline has built at (x, z): the station's raised forecourt.
  const ray = new THREE.Raycaster();
  function groundAt(x, z) {
    const sky = stage.scene.getObjectByName('citySkyline');
    if (!sky) return TOP;
    sky.updateMatrixWorld(true);
    fullDetail(sky);
    ray.set(new THREE.Vector3(x, TOP + 0.6, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(sky, true)[0];
    return hit && hit.point.y < TOP + 0.3 ? hit.point.y : TOP;
  }
  let pumpCars = null;
  function setPumpCars(built) {
    const plot = PLOTS.findIndex((p) => p.kind === 'CityPump');
    if (built.has(plot) === !!pumpCars) return;
    if (pumpCars) { pumpCars.forEach(drop); pumpCars = null; return; }
    const { x, z } = PLOTS[plot];
    pumpCars = PUMP_CARS.map((c) => {
      const m = spawn(c.kind);
      if (m) { m.obj.position.set(x + c.x, groundAt(x + c.x, z + c.z) + HOVER, z + c.z); m.obj.rotation.y = c.rot; }
      return m;
    }).filter(Boolean);
  }

  // Crates in little stacks along the kerbs, kept off the lots (built or not) and set pieces.
  const crateSpots = [];
  {
    const r2 = rng(seed + 99);
    const lots = PLOTS.map((p) => ({ x: p.x, z: p.z, r: p.kind === 'snap' ? 0.42 : 0.62 }));
    const busySpots = [...lots, ...PIECES.map((p) => ({ x: p.x, z: p.z, r: 0.3 }))];
    for (const r of roadTiles().runs) {
      if (r.len < 0.7 || r2() < 0.35) continue;
      const side = r2() < 0.5 ? -1 : 1;
      const along = (r2() - 0.5) * (r.len - 0.3);
      const x = r.alongX ? r.x + along : r.x + side * CRATE_OFF;
      const z = r.alongX ? r.z + side * CRATE_OFF : r.z + along;
      if (busySpots.some((b) => Math.hypot(b.x - x, b.z - z) < b.r)) continue;
      crateSpots.push({ x, z, rot: (r.alongX ? 0 : Math.PI / 2) + (r2() - 0.5) * 0.4, n: 1 + Math.floor(r2() * 3) });
    }
  }
  const props = createCityProps(stage, { spawn, drop, instance: inst.add, top: TOP, seed: seed + 4,
    busy: [...PIECES.map((p) => ({ x: p.x, z: p.z, r: 0.3 })), ...crateSpots.map((c) => ({ x: c.x, z: c.z, r: 0.1 }))] });
  let crates = [];
  function setCrates(lvl) {
    const n = Math.min(crateSpots.length, Math.floor(lvl * 0.8));
    while (crates.length > n) crates.pop().forEach(drop);
    while (crates.length < n) {
      const s = crateSpots[crates.length];
      const stack = [];
      for (let k = 0; k < s.n; k++) {
        const m = spawn('Crate');
        if (!m) break;
        const h = m.obj.userData.height ?? 0.02;
        // two side by side, a third on top
        const off = k === 1 ? 0.03 : 0;
        m.obj.position.set(s.x + Math.cos(s.rot) * off, TOP + 0.003 + (k === 2 ? h : 0), s.z - Math.sin(s.rot) * off);
        m.obj.rotation.y = s.rot + (k === 2 ? 0.3 : 0);
        inst.add(m.obj);
        stack.push(m);
      }
      crates.push(stack);
    }
  }

  // ── the clock ──
  let last = performance.now(), clock = 0, looping = false;
  function frame() {
    const now = performance.now();
    const dt = animated ? Math.min(now - last, 250) / 1000 * speedMul : 0;
    last = now;
    clock += dt;
    props.work();
    props.tick(clock, animated);
    if (dt > 0) {
      traffic.step(dt);
      placePeople(dt);
      for (const m of mixers) m.update(dt);
    }
    placeCars(clock);
  }
  function loop() {
    if (looping || disposed || !animated) return;
    looping = true;
    last = performance.now();
    const run = () => {
      if (disposed || !animated) { looping = false; frame(); stage.invalidate?.(); return; }
      stage.animate(1000, frame, (k) => k).then(run);
    };
    run();
  }

  return {
    root,
    sync(game) {
      if (disposed) return;
      lastGame = game;
      const lvl = cityLevel(game);
      const built = new Set(skylinePlan(game).map((t) => t.plot));
      props.sync(lvl, built); // also catches towers rebuilt taller
      if (!animated) { props.work(true); frame(); stage.invalidate?.(); }
      if (lvl === level) return;
      level = lvl;
      setCars(lvl ? Math.round(Math.min(12, 1 + Math.floor(lvl * 0.6)) * density) : 0);
      setPeople(lvl ? Math.round(Math.min(10, 2 + Math.floor(lvl / 2)) * density) : 0);
      setPieces(lvl);
      setPumpCars(built);
      setCrates(lvl);
      for (const m of mixers) m.update(0);
      frame();
      stage.invalidate?.();
      loop();
    },
    setAnimated(on) { animated = !!on; if (animated) loop(); else { frame(); stage.invalidate?.(); } },
    // Moves everything on by `sec` seconds at once (screenshots, tests).
    advance(sec) {
      props.work(true);
      for (let t = 0; t < sec; t += 1 / 30) { traffic.step(1 / 30); placePeople(1 / 30); for (const m of mixers) m.update(1 / 30); clock += 1 / 30; }
      placeCars(clock);
      props.tick(clock, animated);
      stage.invalidate?.();
    },
    // Graphics quality: 1 = every car and walker, less on lower settings.
    setDensity(d) {
      d = Math.max(0.2, Math.min(1, +d || 1));
      if (d === density) return;
      density = d;
      level = -1; // recount on the next sync
      if (lastGame) this.sync(lastGame);
    },
    setDetail(fn) { inst.setDetail(fn); },
    setSpeed(mul) { speedMul = Math.max(0.25, Math.min(4, +mul || 1)); },
    dispose() {
      disposed = true;
      props.dispose();
      inst.dispose();
      for (const o of [...root.children]) root.remove(o);
      for (const m of mixers) m.stopAllAction();
      mixers.clear();
      stage.scene.remove(root);
    },
  };
}
