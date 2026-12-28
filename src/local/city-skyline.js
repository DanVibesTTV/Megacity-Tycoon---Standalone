// The plaza city, in place of the renderer's box towers: streets, BuildSnap towers (models.snapKit)
// and Futuristic City landmarks (models.landmark: towers, a TV-station slab, a neon block and, last,
// the megastructure). The lots and streets are in skyline-plan.js. It grows with the city and
// reacts to every player:
//   - how many lots are built: one, plus one for every 3 properties owned on the board (up to 10)
//   - who they belong to: lots are shared out by properties owned (largest remainder); lights,
//     lit windows and the lot's neon kerb take the owner's colour (neutral cyan before anyone owns)
//   - how tall the BuildSnap towers are: each owner's towers share floors from properties +
//     apartments + 2 × type tiers, capped per lot so nothing hides the squares at the top
// New floors and new towers rise in (when board animations are on).
//
//   const sky = createCitySkyline(stage, { kit: models.snapKit, landmark: models.landmark, roadKit: models.roadKit, colors });
//   sky.sync(game); sky.setAnimated(on); sky.dispose();
//
// Kept out of games/megacity/renderer.js (synced from the stream version): the renderer gets
// createRenderer({ skyline: false }) and skips its own towers.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLOTS, ROADS, ROAD_W, skylinePlan, roadTiles } from './skyline-plan.js';

const TOP = 0.402;          // the board's top face (renderer: THICK + BEVEL + 0.002)
const NEUTRAL = '#22d3ee';  // light strips before anybody owns a tower
const GLOW = 1.4;
const TINT = 0.45;

// Small deterministic hash, so a tower keeps its look as it grows.
const pick = (list, ...k) => list[Math.abs(k.reduce((h, v) => Math.imul(h ^ (v + 0x9e37), 0x85ebca6b) >>> 0, 0x2545f491)) % list.length];

export function createCitySkyline(stage, { kit, landmark = null, roadKit = null, colors }) {
  const root = new THREE.Group();
  root.name = 'citySkyline';
  stage.scene.add(root);
  const c = kit.cell;
  const towers = new Map(); // plot → { group, seat, floors }
  const glowMats = new Map(); // colour → material
  const tintMats = new Map();
  let animated = true;
  let disposed = false;

  const colorOf = (seat) => (seat >= 0 ? colors[seat] : NEUTRAL);
  // The kit's materials, with player-coloured copies of the glow and tint ones.
  function material(m, color) {
    if (m.userData.playerGlow || m.name === 'PLAYER_GLOW') {
      if (!glowMats.has(color)) {
        const g = m.clone();
        g.emissive = new THREE.Color(color);
        // The original kit's lights stay as dark as the landmarks' (models.js GLOW.city): brighter ones
        // clip, and a lime owner's windows would look yellow.
        g.emissiveIntensity = kit.original ? 1.2 : GLOW;
        if (!kit.original) g.color.lerp(new THREE.Color(color), 0.7);
        glowMats.set(color, g);
      }
      return glowMats.get(color);
    }
    if (m.userData.playerTint) {
      if (!tintMats.has(color)) {
        const t = m.clone();
        t.color.lerp(new THREE.Color(color), TINT);
        tintMats.set(color, t);
      }
      return tintMats.get(color);
    }
    return m;
  }

  // One tower as a few merged meshes (one per material).
  function buildTower(plot, seat, floors) {
    const { x, z, w, d } = PLOTS[plot];
    const color = colorOf(seat);
    const byMat = new Map();
    const add = (parts, px, py, pz, rot) => {
      if (!parts) return;
      const m = new THREE.Matrix4().makeTranslation(px, py, pz).multiply(new THREE.Matrix4().makeRotationY(rot));
      for (const p of parts) {
        const mat = material(p.material, color);
        if (!byMat.has(mat)) byMat.set(mat, []);
        byMat.get(mat).push(p.geometry.clone().applyMatrix4(m));
      }
    };
    const P = kit.pieces;
    const cx = (i) => (i - (w - 1) / 2) * c, cz = (j) => (j - (d - 1) / 2) * c;
    for (let f = 0; f < floors; f++) {
      const y = c / 2 + f * c;
      // Ground floor: doors and shop fronts facing the camera, plain windows elsewhere.
      const front = f === 0 ? P.ground : P.wall;
      const side = P.wall;
      for (let i = 0; i < w; i++) {
        add(pick(front, plot, f, i, 1), cx(i), y, cz(d - 1), 0);
        add(pick(side, plot, f, i, 2), cx(i), y, cz(0), Math.PI);
      }
      for (let j = 0; j < d; j++) {
        add(pick(side, plot, f, j, 3), cx(w - 1), y, cz(j), Math.PI / 2);
        add(pick(side, plot, f, j, 4), cx(0), y, cz(j), -Math.PI / 2);
      }
      const corner = P.corner?.[0];
      add(corner, cx(0), y, cz(d - 1), 0);
      add(corner, cx(w - 1), y, cz(d - 1), Math.PI / 2);
      add(corner, cx(w - 1), y, cz(0), Math.PI);
      add(corner, cx(0), y, cz(0), -Math.PI / 2);
    }
    // Roof: tiles, a trim round the edge, a rooftop unit.
    const y = c / 2 + (floors - 1) * c;
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) add(P.roof?.[0], cx(i), y, cz(j), 0);
    for (let i = 0; i < w; i++) { add(P.trim?.[0], cx(i), y, cz(d - 1), 0); add(P.trim?.[0], cx(i), y, cz(0), Math.PI); }
    for (let j = 0; j < d; j++) { add(P.trim?.[0], cx(w - 1), y, cz(j), Math.PI / 2); add(P.trim?.[0], cx(0), y, cz(j), -Math.PI / 2); }
    if (P.top?.length) add(pick(P.top, plot, floors), w > 1 ? -c * 0.3 : 0, y, 0, pick([0, Math.PI / 2, Math.PI], plot));

    const group = new THREE.Group();
    group.position.set(x, TOP, z);
    for (const [mat, geos] of byMat) {
      const merged = mergeGeometries(geos.map(keepBasic), false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.userData.lod = true; // simplified far away (lod.js)
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = mesh.receiveShadow = false;
      group.add(mesh);
    }
    group.userData.height = floors * c;
    return group;
  }

  // mergeGeometries needs the same attributes everywhere: position and normal only (no textures).
  function keepBasic(g) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  }

  // A Futuristic City landmark on its lot, with a neon kerb round the lot in the owner's colour.
  function buildLandmark(plot, seat) {
    const { x, z, kind, rot } = PLOTS[plot];
    const color = colorOf(seat);
    const group = new THREE.Group();
    group.position.set(x, TOP, z);
    const b = landmark?.(kind, color);
    if (b) { b.rotation.y = rot ?? 0; group.add(b); }
    const [sx, sy, sz] = b?.userData.size ?? [0.5, 0.5, 0.5];
    const turned = Math.abs(Math.sin(rot ?? 0)) > 0.5;
    if (kind !== 'CityMega') group.add(kerb(turned ? sz : sx, turned ? sx : sz, color));
    group.userData.height = sy;
    group.userData.landmark = true;
    return group;
  }
  function kerb(w, d, color) {
    const pad = 0.05;
    const shape = new THREE.Shape().moveTo(-w / 2 - pad, -d / 2 - pad).lineTo(w / 2 + pad, -d / 2 - pad)
      .lineTo(w / 2 + pad, d / 2 + pad).lineTo(-w / 2 - pad, d / 2 + pad).closePath();
    const inner = 0.022;
    shape.holes.push(new THREE.Path().moveTo(-w / 2 - pad + inner, -d / 2 - pad + inner).lineTo(-w / 2 - pad + inner, d / 2 + pad - inner)
      .lineTo(w / 2 + pad - inner, d / 2 + pad - inner).lineTo(w / 2 + pad - inner, -d / 2 - pad + inner).closePath());
    const geo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, 0.006, 0);
    const mesh = new THREE.Mesh(geo, kerbMat(color));
    mesh.userData.own = true;
    return mesh;
  }
  const kerbMats = new Map();
  const kerbMat = (color) => {
    if (!kerbMats.has(color)) kerbMats.set(color, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    return kerbMats.get(color);
  };

  // Streets, always there: tiles from the road kit (junction pieces where runs meet, straight
  // pieces stretched between them, light poles along the way), or plain asphalt strips without it.
  const roads = roadKit?.RoadStraight ? kitRoads() : plainRoads();
  function kitRoads() {
    const { junctions, runs } = roadTiles();
    const parts = new Map(); // material → geometries
    const poleParts = new Map(); // the light poles: their own mesh (street life swaps them for streetlights)
    const put = (src, m, into = parts) => {
      src.updateMatrixWorld(true);
      src.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(m, o.matrixWorld));
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
        if (!into.has(o.material)) into.set(o.material, []);
        into.get(o.material).push(geo);
      });
    };
    const at = (x, z, rot, sx = 1, sz = 1, y = 0.004) => new THREE.Matrix4().makeTranslation(x, TOP + y, z)
      .multiply(new THREE.Matrix4().makeRotationY(rot)).multiply(new THREE.Matrix4().makeScale(sx, 1, sz));
    const has = (j, d) => j.dirs.includes(d);
    // Kit orientation: straight along Z; T closed on +X; curve joining +Z and −X.
    const CURVES = [[0, '+z', '-x'], [Math.PI / 2, '+x', '+z'], [Math.PI, '+x', '-z'], [-Math.PI / 2, '-x', '-z']];
    const T_ROT = { '+x': 0, '-x': Math.PI, '+z': -Math.PI / 2, '-z': Math.PI / 2 };
    const straightLen = new THREE.Box3().setFromObject(roadKit.RoadStraight).getSize(new THREE.Vector3()).z;
    const tile = ROAD_W / straightLen;
    for (const j of junctions) {
      const n = j.dirs.length;
      if (n === 4) put(roadKit.RoadCross, at(j.x, j.z, 0));
      else if (n === 3) put(roadKit.RoadT, at(j.x, j.z, T_ROT[['+x', '-x', '+z', '-z'].find((d) => !has(j, d))]));
      else if (n === 2 && (has(j, '+x') && has(j, '-x') || has(j, '+z') && has(j, '-z'))) put(roadKit.RoadStraight, at(j.x, j.z, has(j, '+x') ? Math.PI / 2 : 0, 1, tile));
      else if (n === 2) put(roadKit.RoadCurve, at(j.x, j.z, CURVES.find(([, a, b]) => has(j, a) && has(j, b))[0]));
      else put(roadKit.RoadStraight, at(j.x, j.z, has(j, '+x') || has(j, '-x') ? Math.PI / 2 : 0, 1, tile));
    }
    runs.forEach((r, n) => {
      const piece = r.len > 0.5 && n % 3 === 1 ? roadKit.RoadCrossing ?? roadKit.RoadStraight : roadKit.RoadStraight;
      const len0 = piece === roadKit.RoadStraight ? straightLen : ROAD_W;
      put(piece, at(r.x, r.z, r.alongX ? Math.PI / 2 : 0, 1, r.len / len0));
      // light poles on long runs, alternating sides
      if (roadKit.LightPole && r.len > 0.6) {
        const side = n % 2 ? 1 : -1, off = ROAD_W / 2 - 0.02;
        const px = r.alongX ? r.x : r.x + side * off, pz = r.alongX ? r.z + side * off : r.z;
        put(roadKit.LightPole, at(px, pz, (r.alongX ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0)), 1, 1, 0), poleParts);
      }
    });
    const group = new THREE.Group();
    group.name = 'cityStreets';
    const poles = new THREE.Group();
    poles.name = 'cityLightPoles';
    for (const [into, list] of [[group, parts], [poles, poleParts]]) {
      for (const [mat, geos] of list) {
        const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
        geos.forEach((g) => g.dispose());
        if (merged) into.add(new THREE.Mesh(merged, mat));
      }
    }
    group.add(poles);
    return group;
  }
  function plainRoads() {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = '#17141f'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#5b5577'; g.fillRect(0, 0, 3, 64); g.fillRect(61, 0, 3, 64);   // kerbs
    g.fillStyle = '#e9d8a6'; g.fillRect(30, 6, 4, 26);                          // centre dash
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    const geos = ROADS.map(([x1, z1, x2, z2], n) => {
      const len = Math.hypot(x2 - x1, z2 - z1) + ROAD_W;
      const geo = new THREE.PlaneGeometry(ROAD_W, len).rotateX(-Math.PI / 2);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / ROAD_W);
      geo.rotateY(Math.atan2(x2 - x1, z2 - z1));
      geo.translate((x1 + x2) / 2, TOP + 0.003 + n * 0.0004, (z1 + z2) / 2); // small steps: no flicker where they cross
      return geo;
    });
    const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.1 }));
    mesh.name = 'cityStreets';
    return mesh;
  }
  root.add(roads);

  function drop(t) {
    root.remove(t.group);
    // A landmark shares its model's geometry with the library: only its kerb is its own.
    // Street life's rooftop clutter (userData.borrowed) shares its geometry with the life library.
    t.group.traverse((o) => { if (!o.userData.borrowed && (!t.group.userData.landmark || o.userData.own)) o.geometry?.dispose(); });
  }

  // Rises a tower from `fromH` to its full height (or in from nothing).
  function rise(group, fromH) {
    const h = group.userData.height;
    const k0 = Math.max(0.01, Math.min(1, fromH / h));
    if (!animated || k0 >= 1) { group.scale.y = 1; stage.invalidate?.(); return; }
    group.scale.y = k0;
    stage.animate(650, (k) => { group.scale.y = k0 + (1 - k0) * k; }, (k) => 1 - (1 - k) ** 3);
  }

  return {
    root,
    sync(game) {
      if (disposed) return;
      const plan = skylinePlan(game);
      const want = new Map(plan.map((t) => [t.plot, t]));
      for (const [plot, t] of towers) if (!want.has(plot)) { drop(t); towers.delete(plot); }
      for (const t of plan) {
        const had = towers.get(t.plot);
        if (had && had.seat === t.seat && had.floors === t.floors) continue;
        const fromH = had ? (had.seat === t.seat ? had.group.userData.height * had.group.scale.y : had.group.userData.height) : 0;
        if (had) drop(had);
        const group = PLOTS[t.plot].kind === 'snap' ? buildTower(t.plot, t.seat, t.floors) : buildLandmark(t.plot, t.seat);
        group.userData.plot = t.plot;
        root.add(group);
        towers.set(t.plot, { group, seat: t.seat, floors: t.floors });
        rise(group, Math.min(fromH, group.userData.height));
      }
      stage.invalidate?.();
    },
    setAnimated(on) { animated = !!on; },
    dispose() {
      disposed = true;
      for (const t of towers.values()) drop(t);
      towers.clear();
      for (const m of [...glowMats.values(), ...tintMats.values(), ...kerbMats.values()]) m.dispose();
      roads.traverse((o) => o.geometry?.dispose()); // the kit's material stays (shared)
      if (roads.isMesh) { roads.material.map.dispose(); roads.material.dispose(); }
      stage.scene.remove(root);
    },
  };
}
