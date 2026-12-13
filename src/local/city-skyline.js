// The plaza skyline built from the BuildSnap kit (models.snapKit), in place of the renderer's
// box towers. It grows with the city and reacts to every player:
//   - how many towers stand: one, plus one for every 3 properties owned on the board (up to 10)
//   - who they belong to: towers are shared out by properties owned (largest remainder), and a
//     tower's light strips glow in its owner's colour (a neutral cyan while nobody owns anything)
//   - how tall they are: each owner's towers share floors from properties + apartments + 2 × type
//     tiers, capped per plot so nothing hides the squares at the top of the board
// New floors and new towers rise in (when board animations are on).
//
//   const sky = createCitySkyline(stage, { kit: models.snapKit, colors });
//   sky.sync(game); sky.setAnimated(on); sky.dispose();
//
// Kept out of games/megacity/renderer.js (synced from the stream version): the renderer gets
// createRenderer({ skyline: false }) and skips its own towers.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLOTS, skylinePlan } from './skyline-plan.js';

const TOP = 0.402;          // the board's top face (renderer: THICK + BEVEL + 0.002)
const NEUTRAL = '#22d3ee';  // light strips before anybody owns a tower
const GLOW = 1.4;
const TINT = 0.45;

// Small deterministic hash, so a tower keeps its look as it grows.
const pick = (list, ...k) => list[Math.abs(k.reduce((h, v) => Math.imul(h ^ (v + 0x9e37), 0x85ebca6b) >>> 0, 0x2545f491)) % list.length];

export function createCitySkyline(stage, { kit, colors }) {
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
        g.emissiveIntensity = GLOW;
        g.color.lerp(new THREE.Color(color), 0.7);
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
    const [x, z, w, d] = PLOTS[plot];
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

  function drop(t) {
    root.remove(t.group);
    t.group.traverse((o) => o.geometry?.dispose());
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
        const group = buildTower(t.plot, t.seat, t.floors);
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
      for (const m of [...glowMats.values(), ...tintMats.values()]) m.dispose();
      stage.scene.remove(root);
    },
  };
}
