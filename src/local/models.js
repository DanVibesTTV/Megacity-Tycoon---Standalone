// 3D models from the asset pack (assets/models/*.glb, built by tools/models/build-models.mjs):
// the bot pawns, the food-lane cargo truck, the cybernetics drone, the Aérotrain monorail and its
// track, and the apartment modules. Credits: src/local/credits.js (shown in game).
//
// Every model is already in board units, standing on y = 0 and facing +Z. Parts in the player's
// colour use the glTF material PLAYER_GLOW (or extras.playerGlow): each copy gets its own
// material with that emissive colour.
//
//   const models = await loadModels(stage);   // null if the files can't be loaded (procedural fallback)
//   models.pawn(color)        → { body, main, accent, walking(on), tick(dt) }
//   models.vehicle(type, color) → Object3D (food: truck, cyber: drone, transit: train) | null
//   models.track(points, y)   → Object3D: beam pieces along a closed polyline, on pillars
//   models.aptLevel(k, color) → Object3D for apartment k (0..3), with userData.height / tint(color)
//   models.setAmbient(on)     → idle animations (pawns breathing, drone rotors) while board animations are on
//
// Kept out of games/megacity/renderer.js (synced from the stream version); the renderer only gets
// optional hooks (createRenderer's `models`).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FILES = {
  pawn: 'pawn-bot.glb',
  truck: 'cargo-truck.glb',
  drone: 'drone.glb',
  aerotrain: 'aerotrain.glb',
  apartments: 'apartments.glb',
};
const BASE = new URL('../../assets/models/', import.meta.url);

// How strongly each kind of part glows in the player's colour.
const GLOW = { pawn: 2.2, truck: 1.8, drone: 0.9, train: 2.2, apt: 0.9 };
// How far tinted parts (the truck's cargo bag, the train's body) move to the player colour.
const TINT = 0.5;

let loading = null;

export function loadModels(stage) {
  loading ??= load(stage).catch((err) => {
    console.warn('[models] using the built-in shapes:', err);
    return null;
  });
  return loading;
}

async function load(stage) {
  const loader = new GLTFLoader();
  const entries = await Promise.all(Object.entries(FILES).map(async ([k, f]) => [k, await loader.loadAsync(new URL(f, BASE).href)]));
  const gltf = Object.fromEntries(entries);

  // Image-based light for the models only (PBR metal looks flat black without it). The board
  // and the other procedural pieces keep their look.
  const pmrem = new THREE.PMREMGenerator(stage.renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  for (const g of Object.values(gltf)) {
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [o.material].flat()) {
        m.envMap = env;
        m.envMapIntensity = 0.55;
        if (m.name === 'PLAYER_GLOW' || m.userData.playerGlow) m.userData.playerGlow = true;
      }
    });
  }
  return createLibrary(gltf);
}

// A copy of `src` whose PLAYER_GLOW materials (fresh copies) glow in `color`. Returns the copy and
// those materials.
// baseTint: how far the glowing parts' base colour moves to the player colour (0..1); without
// it a white base (tape text, light strips) washes the colour out.
function tinted(src, color, strength, { skinned = false, baseTint = 0.7 } = {}) {
  const obj = skinned ? cloneSkinned(src) : src.clone(true);
  const glow = [];
  const tintOnly = [];
  const copies = new Map();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  function swap(m) {
    if (m.userData.playerTint && !m.userData.playerGlow) {
      let c = copies.get(m);
      if (!c) {
        c = m.clone();
        c.userData = { ...m.userData, srcColor: m.color.clone(), tintOnly: true };
        c.color.lerp(new THREE.Color(color), TINT);
        copies.set(m, c);
        tintOnly.push(c);
      }
      return c;
    }
    if (!m.userData.playerGlow) return m;
    let c = copies.get(m);
    if (!c) {
      c = m.clone();
      c.userData = { ...m.userData, srcColor: m.color.clone() };
      c.emissive = new THREE.Color(color);
      c.emissiveIntensity = strength;
      if (baseTint) c.color.lerp(new THREE.Color(color), baseTint);
      c.userData.baseTint = baseTint;
      c.userData.baseIntensity = strength;
      copies.set(m, c);
      glow.push(c);
    }
    return c;
  }
  const tint = (col) => {
    for (const m of glow) {
      m.emissive.set(col);
      if (m.userData.baseTint) m.color.copy(m.userData.srcColor).lerp(new THREE.Color(col), m.userData.baseTint);
    }
    for (const m of tintOnly) m.color.copy(m.userData.srcColor).lerp(new THREE.Color(col), TINT);
  };
  return { obj, glow, tint };
}

function createLibrary(gltf) {
  const ambient = new Set();   // { tick(dt), alive() } of pawns and drones on the board
  let ambientOn = false;
  let stageRef = null;
  let looping = false;
  const part = (g, name) => g.scene.getObjectByName(name);

  // ── ambient loop: idle clips while board animations are on ──
  function loop() {
    if (looping || !ambientOn || !stageRef) return;
    looping = true;
    let last = performance.now();
    const run = () => {
      for (const a of [...ambient]) if (!a.alive()) ambient.delete(a);
      if (!ambientOn || !ambient.size) { looping = false; return; }
      stageRef.animate(1000, () => {
        const now = performance.now();
        const dt = Math.min(now - last, 100) / 1000;
        last = now;
        for (const a of ambient) a.tick(dt);
      }, (k) => k).then(run);
    };
    run();
  }

  // ── pawn ──
  const pawnSrc = gltf.pawn.scene;
  const idleClip = gltf.pawn.animations.find((a) => a.name === 'idle');
  const walkClip = gltf.pawn.animations.find((a) => a.name === 'walk');

  function pawn(color) {
    const { obj, glow, tint } = tinted(pawnSrc, color, GLOW.pawn, { skinned: true, baseTint: 0 });
    obj.traverse((o) => { if (o.isMesh) o.frustumCulled = false; }); // skinned bounds don't follow the animation
    const mixer = new THREE.AnimationMixer(obj);
    const idle = idleClip ? mixer.clipAction(idleClip) : null;
    const walk = walkClip ? mixer.clipAction(walkClip) : null;
    idle?.play();
    // A random start, so the bots don't breathe in step.
    if (idle) idle.time = Math.random() * idleClip.duration;
    mixer.update(0);
    let walking = false;
    const body = new THREE.Group();
    body.add(obj);
    // A slim player-coloured ring at the feet keeps the dark bots easy to tell apart.
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    ring.renderOrder = 2;
    body.add(ring);
    // The renderer's glow() sets these two intensities; they drive all the glowing parts.
    const accent = {
      set emissiveIntensity(v) { for (const m of glow) m.emissiveIntensity = (m.userData.baseIntensity ?? 1) * (v / 0.9); ringMat.opacity = Math.min(1, 0.55 + v * 0.18); },
      get emissiveIntensity() { return glow[0]?.emissiveIntensity ?? 0; },
      emissive: { set: tint },
    };
    const main = { emissiveIntensity: 0 };
    const handle = {
      body, main, accent,
      // Walk cycle on/off; while on, the walking code calls tick() itself.
      walking(on) {
        if (!walk || on === walking) return;
        walking = on;
        if (on) { walk.reset().play(); idle?.crossFadeTo(walk, 0.12, false); } else { idle?.reset().play(); walk.crossFadeTo(idle, 0.2, false); }
      },
      tick(dt) { mixer.update(dt); },
    };
    ambient.add({ tick: (dt) => { if (!walking) mixer.update(dt); }, alive: () => !!body.parent?.parent });
    loop();
    return handle;
  }

  // ── network vehicles ──
  const truckSrc = part(gltf.truck, 'Truck') ?? gltf.truck.scene;
  const droneSrc = gltf.drone.scene;
  const hoverClip = gltf.drone.animations.find((a) => a.name === 'hover') ?? gltf.drone.animations[0];
  const trainSrc = part(gltf.aerotrain, 'Train');
  const beamSrc = part(gltf.aerotrain, 'TrackBeam');
  const pillarSrc = part(gltf.aerotrain, 'TrackPillar');

  function vehicle(type, color) {
    if (type === 'food') {
      const { obj } = tinted(truckSrc, color, GLOW.truck);
      obj.position.set(0, 0, 0);
      return wrap(obj);
    }
    if (type === 'transit') {
      const { obj } = tinted(trainSrc, color, GLOW.train);
      obj.position.set(0, 0, 0);
      return wrap(obj);
    }
    if (type === 'cyber') {
      const { obj } = tinted(droneSrc, color, GLOW.drone, { skinned: true, baseTint: 0.55 }); // the whole drone takes the colour
      obj.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      const g = wrap(obj);
      if (hoverClip) {
        const mixer = new THREE.AnimationMixer(obj);
        const a = mixer.clipAction(hoverClip);
        a.play();
        a.time = Math.random() * hoverClip.duration;
        mixer.update(0);
        g.userData.tick = (dt) => mixer.update(dt);
      }
      return g;
    }
    return null;
  }
  const wrap = (obj) => { const g = new THREE.Group(); g.add(obj); return g; };

  // ── monorail track: beam pieces along a closed polyline (world points, y ignored), top at y ──
  const beamLen = beamSrc?.userData.length ?? 1.2;
  const pillarDepth = pillarSrc?.userData.depth ?? 0.36;
  function track(points, y, { lightColor = '#86efac' } = {}) {
    const group = new THREE.Group();
    const pieces = [];
    for (let k = 0; k < points.length; k++) {
      const a = points[k], b = points[(k + 1) % points.length];
      const d = new THREE.Vector3().subVectors(b, a).setY(0);
      const len = d.length();
      const n = Math.max(1, Math.round(len / beamLen));
      // A little longer than the edge, so the pieces meet at the octagon's corners.
      const piece = (len + 0.08) / n;
      for (let i = 0; i < n; i++) {
        const c = new THREE.Vector3().lerpVectors(a, b, (i + 0.5) / n).setY(y);
        const m = new THREE.Matrix4().lookAt(c, c.clone().add(d), new THREE.Vector3(0, 1, 0));
        // lookAt makes -Z point along d for cameras; for objects we want +Z → flip
        const rot = new THREE.Quaternion().setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
        pieces.push({ pos: c, rot, sz: (piece / beamLen) * 1.01 });
      }
    }
    // Pillars reach down to the board, wherever the track's top is.
    const sy = y / pillarDepth;
    const instanced = (src, scaleOf) => {
      src.updateMatrixWorld(true);
      src.traverse((o) => {
        if (!o.isMesh) return;
        let mat = o.material;
        if (mat.name === 'TRACK_LIGHT' || mat.userData.trackLight) {
          mat = mat.clone();
          mat.color.set('#1b2a22');
          mat.emissive = new THREE.Color(lightColor);
          mat.emissiveIntensity = 1.1;
        }
        const im = new THREE.InstancedMesh(o.geometry, mat, pieces.length);
        const local = o.matrixWorld.clone();
        pieces.forEach((p, n) => {
          const m = new THREE.Matrix4().compose(p.pos, p.rot, scaleOf(p)).multiply(local);
          im.setMatrixAt(n, m);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        group.add(im);
      });
    };
    if (beamSrc) instanced(beamSrc, (p) => new THREE.Vector3(1, 1, p.sz));
    if (pillarSrc) instanced(pillarSrc, (p) => new THREE.Vector3(1, sy, p.sz));
    return group;
  }

  // ── apartments: base, two window floors, roof floor ──
  const aptParts = ['AptBase', 'AptMid', 'AptMid', 'AptTop'].map((n) => part(gltf.apartments, n));
  const aptHeights = aptParts.map((p) => p?.userData.stack ?? 0.3);
  function aptLevel(k, color) {
    const src = aptParts[Math.min(k, 3)];
    if (!src) return null;
    const { obj, tint } = tinted(src, color, GLOW.apt);
    obj.position.set(0, 0, 0);
    const g = wrap(obj);
    if (k === 2) obj.rotation.y = Math.PI / 2; // the second window floor turned, so it isn't a copy
    g.userData.tint = tint;
    g.userData.height = aptHeights[Math.min(k, 3)];
    return g;
  }
  // Height of apartment k's floor above the square.
  const aptY = (k) => aptHeights.slice(0, k).reduce((a, b) => a + b, 0);

  return {
    pawn, vehicle, track, aptLevel, aptY,
    beamLength: beamLen,
    setAmbient(on, stage) {
      if (stage) stageRef = stage;
      ambientOn = !!on;
      loop();
    },
    // Drones on the board add their own tick to the ambient loop via the networks' clock.
    ambient,
  };
}
