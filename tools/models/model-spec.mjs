// What the original models (models-src/: plaza, commercial, monorail, street, megastructure, streets,
// characters, life, apartments-new) must meet to work in the game: names, sizes, budgets, materials. The build (build-models.mjs) refuses a model that
// doesn't, and it can be run on its own:
//
//   npm run models:check
//
// Sizes are board units, [x, y, z] in the file. CityTower's lot is turned 90° by the game.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../models-src');
const MAX_MATERIALS = 5;
const MAX_MESH = 600; // triangles per material: from here on the game simplifies it (src/local/lod.js)

const LANDMARKS = {
  CityTower: { size: [0.66, 1.62, 0.95], tris: 2500 },
  CitySlim: { size: [0.18, 0.98, 0.34], tris: 1200 },
  CitySmall: { size: [0.58, 1.07, 0.59], tris: 2500 },
  CityStation: { size: [1.49, 0.66, 0.36], tris: 2500 },
  CityPump: { size: [0.73, 0.36, 0.85], tris: 2500 },
  HK1: { size: [0.73, 0.55, 0.8], tris: 2500 },
  HK4: { size: [0.66, 0.94, 0.64], tris: 2500 },
  HK5: { size: [0.59, 0.95, 0.71], tris: 2500 },
  HK6: { size: [0.63, 0.55, 0.72], tris: 2500 },
  CityCyberpunk: { size: [1.7, 1.17, 0.9], tris: 6000, big: true },
  CityDystopia: { size: [1.45, 1.18, 2.2], tris: 6000, big: true },
};
// The monorail pieces share a frame of their own: y = 0 is the top of the beam, x = 0 its centre
// line; the curve is a 45° arc of radius 1.3 round the origin with its middle on +X. box: [min, max].
const ARC = { r: 1.3, half: Math.PI / 8, w: 0.067 };
const MONORAIL = {
  Train: { box: [[-0.065, -0.042, -0.512], [0.065, 0.126, 0.512]], tris: 1500, glow: 'PLAYER_GLOW' },
  TrackBeam: { box: [[-0.067, -0.081, -0.6275], [0.067, 0, 0.6275]], full: [2], tris: 100, materials: 3 },
  TrackCurve: { box: [[(ARC.r - ARC.w) * Math.cos(ARC.half), -0.081, -(ARC.r + ARC.w) * Math.sin(ARC.half)],
    [ARC.r + ARC.w, 0, (ARC.r + ARC.w) * Math.sin(ARC.half)]], full: [2], tris: 300, materials: 3 },
  TrackPillar: { box: [[-0.046, -0.822, -0.2], [0.046, -0.07, 0.2]], full: [1], tris: 60, materials: 3 },
};
const STREET = {
  StreetLight: { size: [0.03, 0.19, 0.072], tris: 40, materials: 2 },
  PathLight: { size: [0.006, 0.03, 0.006], tris: 12, materials: 2 },
  Truck: { size: [0.25, 0.271, 0.62], tris: 800, glow: 'PLAYER_GLOW' },
  Walker: { size: [0.61, 0.32, 0.24], tris: 600, materials: 4 },
};
// What moves: one skeleton per model (skin) and looping clips, all under the top node.
const CHARACTERS = {
  Pawn: { size: [0.9, 1.3, 0.5], tall: 1.25, tris: 2000, materials: 4, glow: 'PLAYER_GLOW', clips: ['idle', 'walk'], joints: 24 },
  Drone: { size: [0.4, 0.14, 0.34], tris: 700, materials: 3, glow: 'PLAYER_GLOW', clips: ['hover'], joints: 8 },
};
// Street life: the hover cars, the set pieces, traffic lights, billboards and posters.
const CAR = { size: [0.08, 0.055, 0.14], tris: 120, materials: 2 };
const BILLBOARD = { size: [0.161, 0.171, 0.03], tris: 60, materials: 3, screen: true };
const POSTER = { size: [0.074, 0.073, 0.008], tris: 24, materials: 2, screen: true };
const LIFE = {
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`Car${n}`, CAR])),
  ...Object.fromEntries([1, 2, 3].flatMap((n) => [[`Billboard${n}`, BILLBOARD], [`Poster${n}`, POSTER]])),
  Turret: { size: [0.32, 0.3, 0.32], tris: 500, materials: 4, clips: ['idle'], joints: 6 },
  Lift: { size: [0.36, 0.34, 0.36], tris: 600, materials: 4, clips: ['idle'], joints: 6 },
  HoloBot: { size: [0.36, 0.24, 0.36], tris: 700, materials: 4, clips: ['idle'], joints: 16 },
  // the foot of its pole is at 0, 0; the arm reaches towards +X, the signals face +Z
  TrafficLight: { box: [[-0.01, 0, -0.016], [0.125, 0.135, 0.016]], tris: 80, materials: 3 },
};
// Reworked apartments: as tall as DanVibesTTV's originals (models-src/apartments), because they are stacked.
const APARTMENTS = {
  AptStage1: { size: [0.43, 0.267, 0.482], tris: 1000 }, AptStage2: { size: [0.458, 0.534, 0.482], tris: 1500 },
  AptStage3: { size: [0.486, 0.8, 0.512], tris: 2000 }, AptStage4: { size: [0.492, 1.096, 0.512], tris: 2500 },
  AptFloor1: { size: [0.458, 0.088, 0.43], tris: 250 }, AptFloor2: { size: [0.458, 0.088, 0.43], tris: 250 },
  AptFloor3: { size: [0.43, 0.088, 0.43], tris: 250 }, AptRoof: { size: [0.49, 0.118, 0.49], tris: 250 },
};
// The megastructure (Mega_0, the core, and Mega_1 … Mega_8, added one by one) and the streets are laid
// out in board coordinates: X to the right, Z towards the camera, Y = 0 on the board's top face.
// Ground for streets and lots: inside the row of commercial buildings, above the round counter.
export const AREA = { x: 4.6, zMin: -4.6, zMax: 1.65, corner: 6.5 }; // corner: |x| + |z|
export const DICE = { x: 1.4, zMin: -0.05, zMax: 1.25 };  // where the dice come to rest, at any turn
export const COIN = { x: 0, z: -0.85, r: 1 };             // where the coin lands
export const MEGA = { x: 1.6, zMin: -4.6, zMax: -1.95, height: 2 }; // the megastructure's ground
export const FLAT = 0.005;                                // highest paving where dice and coin land
// Nothing may hide the lanes and squares behind the city: seen from the game camera, every point has to
// fall on the board in front of z = BACK.
const CAMERA = { y: 29.174, z: 20.849 }; // over the board's top face
const BACK = -5.45;
export const behind = (y, z) => z - y * (CAMERA.z - z) / (CAMERA.y - y);
const MEGA_MODULE = /^Mega_([0-8])$/;
const KIT_TRIS = { ground: 150, wall: 120, corner: 60, roof: 20, trim: 40, top: 200 };
const COMMERCIAL = /^Com(Food|Cyber|Data|Transit)([12])$/;

// The rules for a model by its name, or null for a name the game doesn't know.
export function specFor(name) {
  if (MONORAIL[name]) return { ...MONORAIL[name], folder: 'monorail', extras: { kind: name } };
  const module = name.match(MEGA_MODULE)?.[1];
  if (module) {
    return { box: [[-MEGA.x, 0, MEGA.zMin], [MEGA.x, MEGA.height, MEGA.zMax]], tris: module === '0' ? 1500 : 900, sight: true,
      glow: module === '0' ? null : 'PLAYER_GLOW', folder: 'megastructure', extras: { kind: name } };
  }
  if (name === 'Streets') {
    return { box: [[-AREA.x, 0, AREA.zMin], [AREA.x, MEGA.height, AREA.zMax]], tris: 6000, materials: 4, big: true, sight: true, clear: true,
      folder: 'streets', extras: { kind: name } };
  }
  if (STREET[name]) return { ...STREET[name], folder: 'street', extras: { kind: name } };
  if (CHARACTERS[name]) return { ...CHARACTERS[name], folder: 'characters', extras: { kind: name } };
  if (LIFE[name]) return { ...LIFE[name], folder: 'life', extras: { kind: name } };
  if (APARTMENTS[name]) return { glow: 'PLAYER_GLOW', ...APARTMENTS[name], tall: APARTMENTS[name].size[1], folder: 'apartments-new', extras: { kind: name } };
  if (LANDMARKS[name]) return { glow: 'PLAYER_GLOW', ...LANDMARKS[name], folder: 'plaza', extras: { kind: name } };
  const role = name.match(/^Kit_([a-z]+)_\d+$/)?.[1];
  if (KIT_TRIS[role]) return { tris: KIT_TRIS[role], folder: 'plaza', kit: true, extras: { role, cell: 0.24 } };
  const level = name.match(COMMERCIAL)?.[2];
  if (level) return { glow: 'PLAYER_GLOW', size: [0.5, level === '1' ? 0.4 : 0.6, 0.5], tris: level === '1' ? 1500 : 2000, folder: 'commercial', extras: { kind: name } };
  return null;
}

export const FOLDERS = ['plaza', 'commercial', 'monorail', 'street', 'megastructure', 'streets', 'characters', 'life', 'apartments-new'];
export const sourceFiles = (folder) => (fs.existsSync(path.join(ROOT, folder)) ? fs.readdirSync(path.join(ROOT, folder)) : []).filter((f) => f.endsWith('.glb')).sort()
  .map((f) => ({ name: path.basename(f, '.glb'), file: path.join(ROOT, folder, f) }));

// What is wrong with a model: a list of sentences, empty when it is fine.
export function checkModel(name, doc) {
  const spec = specFor(name);
  if (!spec) return ['the game knows no model of this name'];
  const out = [];
  const root = doc.getRoot();
  const nodes = root.listScenes()[0]?.listChildren() ?? [];
  if (nodes.length !== 1 || nodes[0].getName() !== name) return [`needs exactly one top node, named ${name}`];
  const [node] = nodes;
  for (const [k, v] of Object.entries(spec.extras)) if (node.getExtras()[k] !== v) out.push(`extras.${k} must be ${v}`);
  if (root.listTextures().length) out.push('has textures');
  if (spec.clips) out.push(...motionProblems(node, root, spec));
  else if (root.listAnimations().length || root.listSkins().length) out.push('has animations or a skeleton');
  if (root.listExtensionsUsed().length) out.push(`uses extensions: ${root.listExtensionsUsed().map((e) => e.extensionName).join(', ')}`);
  const perMaterial = new Map();
  let total = 0;
  const joints = new Set(root.listSkins().flatMap((s) => s.listJoints()));
  node.traverse((n) => {
    if (!joints.has(n) && n.getMatrix().some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)) out.push(`transform not applied on ${n.getName()}`);
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      if (!p.getIndices() || !p.getAttribute('NORMAL')) { out.push('every mesh needs indices and normals'); continue; }
      const t = p.getIndices().getCount() / 3;
      const m = p.getMaterial()?.getName() ?? '(none)';
      if (m === 'SCREEN' && !screenFits(p)) out.push('SCREEN needs a flat rectangle facing +Z with texture coordinates 0…1, 0,0 at its top left');
      perMaterial.set(m, (perMaterial.get(m) ?? 0) + t);
      total += t;
    }
  });
  if (total > spec.tris) out.push(`${total} triangles, at most ${spec.tris}`);
  const maxMaterials = spec.materials ?? MAX_MATERIALS;
  if (perMaterial.size > maxMaterials) out.push(`${perMaterial.size} materials, at most ${maxMaterials}`);
  if (!spec.big) for (const [m, t] of perMaterial) if (t >= MAX_MESH) out.push(`${t} triangles in ${m}, keep it under ${MAX_MESH}`);
  const glow = root.listMaterials().find((m) => m.getName() === 'PLAYER_GLOW');
  if (spec.glow && !glow) out.push('no PLAYER_GLOW material');
  if (glow && glow.getEmissiveFactor().some((v) => v !== 1)) out.push('PLAYER_GLOW needs white emission');
  const { min, max } = getBounds(node);
  const eps = 0.002;
  if (spec.screen && !perMaterial.has('SCREEN')) out.push('no SCREEN material');
  if (spec.tall && max[1] < spec.tall - eps) out.push(`${max[1].toFixed(3)} tall, at least ${spec.tall}`);
  if (spec.size) {
    max.forEach((v, i) => { if (v - min[i] > spec.size[i] + eps) out.push(`${(v - min[i]).toFixed(3)} along ${'xyz'[i]}, at most ${spec.size[i]}`); });
    if (Math.abs(min[1]) > eps) out.push('must stand on y = 0');
    for (const i of [0, 2]) if (Math.abs(min[i] + max[i]) > 2 * eps) out.push(`not centred on ${'xyz'[i]}`);
  }
  if (spec.box) {
    const [lo, hi] = spec.box;
    for (const i of [0, 1, 2]) {
      if (min[i] < lo[i] - eps || max[i] > hi[i] + eps) out.push(`${'xyz'[i]} from ${min[i].toFixed(3)} to ${max[i].toFixed(3)}, must stay in ${lo[i].toFixed(3)} … ${hi[i].toFixed(3)}`);
      // pieces that join, or stand on the floor, fill their length exactly
      else if (spec.full?.includes(i) && (min[i] > lo[i] + eps || max[i] < hi[i] - eps)) out.push(`${'xyz'[i]} must reach from ${lo[i].toFixed(3)} to ${hi[i].toFixed(3)}`);
    }
  }
  if (spec.sight || spec.clear) out.push(...groundProblems(node, spec));
  return out;
}

// A display (billboard-screen.js draws the picture): flat, facing +Z, texture coordinates across it.
function screenFits(prim) {
  const pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0'), nor = prim.getAttribute('NORMAL');
  if (!uv) return false;
  const lo = pos.getMin([]), hi = pos.getMax([]);
  if (hi[2] - lo[2] > 1e-4) return false;
  for (let i = 0; i < pos.getCount(); i++) {
    const [x, y] = pos.getElement(i, []), [u, v] = uv.getElement(i, []);
    if (nor.getElement(i, [])[2] < 0.99 || Math.abs(u - (x - lo[0]) / (hi[0] - lo[0])) > 0.01 || Math.abs(v - (hi[1] - y) / (hi[1] - lo[1])) > 0.01) return false;
  }
  return true;
}

// Models that move: one skeleton under the top node, every mesh on it, and exactly the clips the game plays,
// each ending as it starts (they loop).
function motionProblems(node, root, spec) {
  const out = new Set();
  const under = new Set();
  node.traverse((n) => under.add(n));
  const skins = root.listSkins();
  if (skins.length !== 1) out.add(`needs one skeleton (skin), has ${skins.length}`);
  const joints = new Set(skins.flatMap((s) => s.listJoints()));
  if (joints.size > spec.joints) out.add(`${joints.size} joints, at most ${spec.joints}`);
  for (const j of joints) if (!under.has(j)) out.add('the joints must be under the top node');
  for (const n of under) {
    if (!n.getMesh()) continue;
    if (!n.getSkin()) out.add(`${n.getName()} is not on the skeleton`);
    for (const p of n.getMesh().listPrimitives()) if (!p.getAttribute('JOINTS_0') || !p.getAttribute('WEIGHTS_0')) out.add('every mesh needs JOINTS_0 and WEIGHTS_0');
  }
  const names = root.listAnimations().map((a) => a.getName());
  if ([...names].sort().join() !== [...spec.clips].sort().join()) out.add(`needs the clips ${spec.clips.join(' and ')}, has ${names.join(', ') || 'none'}`);
  for (const a of root.listAnimations()) for (const c of a.listChannels()) {
    if (!joints.has(c.getTargetNode())) out.add(`${a.getName()} moves something that is not a joint`);
    const s = c.getSampler(), v = s.getOutput(), last = v.getCount() - 1;
    if (s.getInterpolation() === 'CUBICSPLINE') { out.add(`${a.getName()}: use LINEAR or STEP`); continue; }
    const from = v.getElement(0, []), to = v.getElement(last, []);
    // a turn is the same with all four signs changed
    const apart = (k) => Math.max(...from.map((x, i) => Math.abs(x - k * to[i])));
    if (Math.min(apart(1), c.getTargetPath() === 'rotation' ? apart(-1) : Infinity) > 1e-3) out.add(`${a.getName()} doesn't end as it starts`);
  }
  return [...out];
}

// Models in board coordinates: what they would hide, and what lies where the dice and the coin land.
function groundProblems(node, spec) {
  const out = new Set();
  node.traverse((n) => {
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const pos = p.getAttribute('POSITION'), index = p.getIndices();
      if (!index) continue;
      const v = [[], [], []];
      for (let i = 0; i + 2 < index.getCount(); i += 3) {
        for (let k = 0; k < 3; k++) pos.getElement(index.getScalar(i + k), v[k]);
        if (v.some(([, y, z]) => behind(y, z) < BACK - 0.01)) out.add('too tall for its place: it hides the lanes behind the city');
        if (!spec.clear) continue;
        if (v.some(([x, , z]) => Math.abs(x) + Math.abs(z) > AREA.corner + 0.01)) out.add('reaches into the row of commercial buildings at a corner');
        if (Math.max(...v.map((q) => q[1])) <= FLAT + 1e-4) continue;
        const [x0, x1, z0, z1] = [Math.min(...v.map((q) => q[0])), Math.max(...v.map((q) => q[0])), Math.min(...v.map((q) => q[2])), Math.max(...v.map((q) => q[2]))];
        if (x0 < DICE.x && x1 > -DICE.x && z0 < DICE.zMax && z1 > DICE.zMin) out.add(`higher than ${FLAT} where the dice land`);
        if (Math.hypot(Math.max(x0 - COIN.x, 0, COIN.x - x1), Math.max(z0 - COIN.z, 0, COIN.z - z1)) < COIN.r) out.add(`higher than ${FLAT} where the coin lands`);
      }
    }
  });
  return [...out];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  for (const folder of FOLDERS) for (const { name, file } of sourceFiles(folder)) {
    const problems = checkModel(name, await io.read(file));
    if (specFor(name) && specFor(name).folder !== folder) problems.push(`belongs in models-src/${specFor(name).folder}/`);
    console.log(problems.length ? `✗ ${name}: ${problems.join('; ')}` : `✓ ${name}`);
    if (problems.length) process.exitCode = 1;
  }
}
