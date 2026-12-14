// Builds the game's 3D models (assets/models/*.glb) from the downloaded asset pack.
//
//   npm run models -- "path/to/Megacity Tycoon 3D-assets"
//
// The pack itself (≈ 500 MB of 4K textures) is not in the repo. This script turns each model
// into a small, game-ready glTF binary:
//   - textures resized (512–1024 px) and stored as WebP
//   - meshes simplified and welded; unused data pruned
//   - scaled to board units, standing on y = 0, facing +Z, centred on x/z
//   - parts the game recolours per player merged into one material named PLAYER_GLOW
//     (emissive white; the game sets its emissive colour), emissive masks made greyscale
//   - split into the named parts the game assembles (apartment modules, monorail track pieces)
// Plain glTF 2.0 + EXT_texture_webp only, no Draco/Meshopt, so another engine (Godot) can import
// the same files. Credits and licences: assets/models/CREDITS.md (also shown in game).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { MeshoptSimplifier } from 'meshoptimizer';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, resample, getBounds, join, normals, compactPrimitive, transformMesh, metalRough } from '@gltf-transform/functions';
import * as THREE from '../../vendor/three/three.module.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../assets/models');
const SRC = process.argv[2];
if (!SRC || !fs.existsSync(SRC)) {
  console.error('Usage: npm run models -- "<folder of the unzipped Megacity Tycoon 3D-assets pack>"');
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, 'licenses'), { recursive: true });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// ── helpers ──

const M4 = (arr) => new THREE.Matrix4().fromArray(arr);
const worldOf = (node) => M4(node.getWorldMatrix());

// Every node under the scene, parents first.
function walk(scene) {
  const out = [];
  const visit = (n) => { out.push(n); n.listChildren().forEach(visit); };
  scene.listChildren().forEach(visit);
  return out;
}
const ancestors = (node) => {
  const out = [];
  for (let p = node.getParentNode(); p; p = p.getParentNode()) out.push(p);
  return out;
};

// Puts all of the scene's roots under one new node carrying `matrix`.
function wrap(doc, name, matrix) {
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const root = doc.createNode(name);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  matrix.decompose(p, q, s);
  root.setTranslation(p.toArray()).setRotation(q.toArray()).setScale(s.toArray());
  for (const n of scene.listChildren()) { scene.removeChild(n); root.addChild(n); }
  scene.addChild(root);
  return root;
}

// Bakes every node's world transform into its vertex data (static models only), so nodes can be
// regrouped freely afterwards. Shared meshes are cloned per node first. (clearNodeTransform()
// isn't used: it composes the child's matrix on the wrong side.)
function bakeTransforms(doc) {
  const scene = doc.getRoot().listScenes()[0];
  const seen = new Set();
  const nodes = walk(scene);
  for (const n of nodes) {
    const mesh = n.getMesh();
    if (mesh) {
      if (seen.has(mesh)) n.setMesh(deepCloneMesh(doc, mesh));
      seen.add(n.getMesh());
    }
  }
  const worlds = nodes.map((n) => n.getWorldMatrix());
  nodes.forEach((n, k) => { if (n.getMesh()) transformMesh(n.getMesh(), worlds[k]); });
  for (const n of nodes) n.setMatrix(IDENTITY);
}
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function deepCloneMesh(doc, mesh) {
  const m = doc.createMesh(mesh.getName());
  for (const prim of mesh.listPrimitives()) {
    const p = doc.createPrimitive().setMode(prim.getMode()).setMaterial(prim.getMaterial());
    for (const sem of prim.listSemantics()) p.setAttribute(sem, prim.getAttribute(sem).clone());
    if (prim.getIndices()) p.setIndices(prim.getIndices().clone());
    m.addPrimitive(p);
  }
  return m;
}

// Static model → named groups at the scene root: groups = { name: (meshNode) => boolean }.
// Mesh nodes that match no group are dropped.
function regroup(doc, groups) {
  const scene = doc.getRoot().listScenes()[0];
  const meshNodes = walk(scene).filter((n) => n.getMesh());
  const out = {};
  for (const name of Object.keys(groups)) out[name] = doc.createNode(name);
  for (const n of meshNodes) {
    const name = Object.keys(groups).find((g) => groups[g](n));
    n.getParentNode()?.removeChild(n);
    if (name) out[name].addChild(n);
  }
  for (const n of scene.listChildren()) scene.removeChild(n);
  for (const g of Object.values(out)) scene.addChild(g);
  return out;
}

function boundsOf(nodes) {
  const box = new THREE.Box3();
  for (const n of nodes) {
    const b = getBounds(n);
    if (Number.isFinite(b.min[0])) box.union(new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)));
  }
  return box;
}

// Moves a group's geometry by (dx, dy, dz) (after bakeTransforms).
function shift(node, dx, dy, dz) {
  const m = new THREE.Matrix4().makeTranslation(dx, dy, dz).toArray();
  node.traverse((n) => { if (n.getMesh()) transformMesh(n.getMesh(), m); });
}

// The materials named in `names` become one material PLAYER_GLOW: base colour kept from the
// first one, emissive white (the game tints it), alpha mode kept.
function playerGlow(doc, names, { emissiveTexture = false, strength = 1 } = {}) {
  const mats = doc.getRoot().listMaterials().filter((m) => names.includes(m.getName()));
  if (!mats.length) throw new Error(`no materials ${names}`);
  const glow = mats[0];
  glow.setName('PLAYER_GLOW').setEmissiveFactor([1, 1, 1]);
  if (!emissiveTexture) glow.setEmissiveTexture(null);
  glow.setExtension('KHR_materials_emissive_strength', null);
  glow.setExtras({ playerGlow: true, strength });
  for (const m of mats.slice(1)) {
    for (const prim of doc.getRoot().listMeshes().flatMap((x) => x.listPrimitives())) if (prim.getMaterial() === m) prim.setMaterial(glow);
    m.dispose();
  }
  return glow;
}

// Materials whose base colour the game shifts towards the player colour (no glow).
function playerTint(doc, names) {
  for (const m of doc.getRoot().listMaterials()) if (names.includes(m.getName())) m.setExtras({ ...m.getExtras(), playerTint: true });
}

// Emissive textures as greyscale, so tinting them with a player colour gives that colour.
async function greyEmissive(doc) {
  const done = new Set();
  for (const m of doc.getRoot().listMaterials()) {
    const t = m.getEmissiveTexture();
    if (!t || done.has(t)) continue;
    done.add(t);
    t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).greyscale().normalise().png().toBuffer())).setMimeType('image/png');
  }
}

// An emissive mask from the base colour: light, unsaturated pixels (painted trim) glow.
async function maskFromBase(doc, mat, test) {
  const tex = mat.getBaseColorTexture();
  const { data, info } = await sharp(Buffer.from(tex.getImage())).resize(512, 512).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height);
  for (let i = 0; i < out.length; i++) out[i] = test(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) ? 255 : 0;
  const png = await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } }).blur(0.6).png().toBuffer();
  const mask = doc.createTexture('PLAYER_GLOW_mask').setImage(new Uint8Array(png)).setMimeType('image/png');
  mat.setEmissiveTexture(mask).setEmissiveFactor([1, 1, 1]).setName('PLAYER_GLOW').setExtras({ playerGlow: true, masked: true });
}

async function finish(doc, file, { size = 512, ratio = 0.5, error = 0.001, joinMeshes = false, heavy = Infinity, skinned = false, keepAttributes = false } = {}) {
  // Very dense parts are often flat-shaded (a vertex per face corner), which the simplifier
  // can't reduce: drop their normals so they weld, and recompute them afterwards.
  const dense = new Set();
  for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const tris = (prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION').getCount()) / 3;
    if (tris > heavy && !prim.getAttribute('JOINTS_0')) { prim.setAttribute('NORMAL', null); dense.add(prim); }
  }
  const steps = [dedup(), prune({ keepAttributes }), resample(), weld()];
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error }));
  if (dense.size) steps.push(normals({ overwrite: false }), weld());
  if (joinMeshes) steps.push(join({ keepNamed: false }));
  // What the simplifier still couldn't reduce (texture seams everywhere): cluster it, after the
  // join so merged parts are counted whole.
  if (Number.isFinite(heavy)) steps.push(() => {
    for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
      const idx = prim.getIndices();
      if (!idx || idx.getCount() / 3 <= heavy || (prim.getAttribute('JOINTS_0') && !skinned)) continue;
      const [out] = MeshoptSimplifier.simplifySloppy(new Uint32Array(idx.getArray()), new Float32Array(prim.getAttribute('POSITION').getArray()), 3, null, Math.floor(heavy / 2) * 3, 0.01);
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(out).setBuffer(idx.getBuffer()));
      compactPrimitive(prim);
    }
  });
  steps.push(prune({ keepAttributes }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }));
  await doc.transform(...steps);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  // Unused texture coordinate sets, and tangents (normal maps work without them in three.js and Godot)
  for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    for (const sem of ['TEXCOORD_1', 'TEXCOORD_2', 'TEXCOORD_3', 'TANGENT']) if (prim.getAttribute(sem)) prim.setAttribute(sem, null);
  }
  await doc.transform(prune({ keepAttributes }));
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(path.join(OUT, file), bytes);
  console.log(`${file}: ${(bytes.length / 1024 / 1024).toFixed(2)} MB`);
}

function copyLicense(folder, as) {
  fs.copyFileSync(path.join(SRC, folder, 'license.txt'), path.join(OUT, 'licenses', `${as}.txt`));
}

// Disposing an Animation leaves its samplers (and their keyframe data) behind: drop them too.
function dropAnimation(a) {
  for (const c of a.listChannels()) c.dispose();
  for (const sm of a.listSamplers()) { sm.getInput()?.dispose(); sm.getOutput()?.dispose(); sm.dispose(); }
  a.dispose();
}

const rotY = (deg) => new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(deg));

// Static model: bake, orient, scale so `dim` of the bounding box is `size`, stand on y = 0.
function normaliseStatic(doc, { turn = 0, dim = 'z', size }) {
  const scene = doc.getRoot().listScenes()[0];
  wrap(doc, 'tmp', rotY(turn));
  bakeTransforms(doc);
  const box = boundsOf(scene.listChildren());
  const s = size / box.getSize(new THREE.Vector3())[dim];
  const c = box.getCenter(new THREE.Vector3());
  const m = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  wrap(doc, 'tmp2', m);
  bakeTransforms(doc);
  return s;
}

// ── 1. Pawn: BOT BLAST R-325 (rigged) ──
// Lights recoloured per player (emissive textures in grey), an idle clip ('idle', from the
// model) and a walk cycle ('walk', generated here on the leg, arm and spine bones).
async function buildPawn() {
  const folder = 'free_character_bot_blast_r-325_by_oscar_creativo';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  await greyEmissive(doc);
  for (const m of doc.getRoot().listMaterials()) {
    m.setExtension('KHR_materials_emissive_strength', null);
    if (m.getEmissiveTexture()) m.setEmissiveFactor([1, 1, 1]).setExtras({ playerGlow: true, masked: true });
  }
  const scene = doc.getRoot().listScenes()[0];
  const byName = (re) => walk(scene).find((n) => re.test(n.getName()));
  const posOf = (n) => new THREE.Vector3().setFromMatrixPosition(worldOf(n));
  // Facing: the character's left is +x when it faces +z.
  const left = posOf(byName(/L_Thigh/)).sub(posOf(byName(/R_Thigh/))).setY(0).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
  const turn = Math.atan2(fwd.x, fwd.z); // angle of fwd from +z
  const idle = doc.getRoot().listAnimations()[0];
  idle?.setName('idle');

  // Walk cycle: rotations about the character's left axis, added to each bone's rest pose.
  const T = 0.8, N = 24;
  const deg = THREE.MathUtils.degToRad;
  const times = Array.from({ length: N + 1 }, (_, k) => (k / N) * T);
  const swing = (ph) => Math.sin(ph);
  const bones = {
    L_Thigh: (ph) => -deg(32) * swing(ph),
    R_Thigh: (ph) => deg(32) * swing(ph),
    L_Calf: (ph) => deg(8 + 55 * Math.max(0, Math.cos(ph)) ** 1.5),
    R_Calf: (ph) => deg(8 + 55 * Math.max(0, Math.cos(ph + Math.PI)) ** 1.5),
    L_Foot: (ph) => -deg(12 * Math.max(0, Math.cos(ph))),
    R_Foot: (ph) => -deg(12 * Math.max(0, Math.cos(ph + Math.PI))),
    L_Upperarm: (ph) => deg(24) * swing(ph),
    R_Upperarm: (ph) => -deg(24) * swing(ph),
    L_Forearm: (ph) => -deg(22 + 10 * Math.max(0, -Math.sin(ph))),
    R_Forearm: (ph) => -deg(22 + 10 * Math.max(0, Math.sin(ph))),
    Spine01: () => deg(6),
  };
  const anim = doc.createAnimation('walk');
  const buffer = doc.getRoot().listBuffers()[0];
  const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer);
  for (const [key, fn] of Object.entries(bones)) {
    const bone = byName(new RegExp(`CC_Base_${key}_`));
    if (!bone) throw new Error(`no bone ${key}`);
    const wq = new THREE.Quaternion();
    worldOf(bone).decompose(new THREE.Vector3(), wq, new THREE.Vector3());
    const axis = left.clone().applyQuaternion(wq.clone().invert()).normalize();
    const rest = new THREE.Quaternion(...bone.getRotation());
    const out = [];
    for (const t of times) {
      const q = rest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, fn((t / T) * Math.PI * 2)));
      out.push(q.x, q.y, q.z, q.w);
    }
    const output = doc.createAccessor().setType('VEC4').setArray(new Float32Array(out)).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(bone).setTargetPath('rotation').setSampler(sampler));
  }

  // Scale: 1.3 board units tall, feet on y = 0, facing +Z.
  const box = boundsOf(scene.listChildren());
  const height = box.max.y - box.min.y;
  const s = 1.3 / height;
  const c = box.getCenter(new THREE.Vector3());
  const m = new THREE.Matrix4().makeRotationY(-turn).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  const root = wrap(doc, 'Pawn', m);
  root.setExtras({ credit: 'bot-blast' });
  await finish(doc, 'pawn-bot.glb', { size: 512, ratio: 0.2, error: 0.004 });
  copyLicense(folder, 'bot-blast-r-325');
}

// ── 2. Cargo truck (food lane) ──
async function buildTruck() {
  const folder = 'cyberpunk_cargo_truck';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  // light strips and yellow trims glow in the player colour; the red tail lights stay red
  playerGlow(doc, ['Revelion-D00-WhiteLight', 'Material.004'], { strength: 1.4 });
  playerTint(doc, ['Material.006']); // the cargo bag
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  normaliseStatic(doc, { turn: 90, dim: 'z', size: 0.62 }); // the cab faces -X in the source
  const scene = doc.getRoot().listScenes()[0];
  regroup(doc, { Truck: () => true }).Truck.setExtras({ credit: 'cargo-truck' });
  void scene;
  await finish(doc, 'cargo-truck.glb', { size: 512, ratio: 0.1, error: 0.02, heavy: 4000, joinMeshes: true });
  copyLicense(folder, 'cyberpunk-cargo-truck');
}

// ── 3. Animated drone (cybernetics lane) ──
async function buildDrone() {
  const folder = 'animated_drone';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) if (a.getName() !== 'hover') dropAnimation(a);
  // one material in the end (dedup); its light grey arms glow in the player colour
  await doc.transform(dedup());
  const mats = doc.getRoot().listMaterials();
  const mat = mats[0];
  for (const m of mats.slice(1)) for (const p of doc.getRoot().listMeshes().flatMap((x) => x.listPrimitives())) if (p.getMaterial() === m) p.setMaterial(mat);
  await maskFromBase(doc, mat, (r, g, b) => Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 25);
  const scene = doc.getRoot().listScenes()[0];
  const box = boundsOf(scene.listChildren());
  const s = 0.4 / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const c = box.getCenter(new THREE.Vector3());
  const root = wrap(doc, 'Drone', new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z)));
  root.setExtras({ credit: 'drone' });
  await finish(doc, 'drone.glb', { size: 512, ratio: 0.2, error: 0.02 });
  copyLicense(folder, 'animated-drone');
}

// ── 4. Aérotrain + its track (transit lane) ──
// One file, three parts sharing one frame: y = 0 is the top of the beam, x = 0 its centre line,
// z = 0 the middle of the beam piece. Train faces +Z. Extras give the beam piece's length.
async function buildAerotrain() {
  const folder = 'aerotrain_jean_bertin_i80_250';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a); // a 4 s wiper wave
  playerGlow(doc, ['material'], { strength: 1.2 }); // the red stripe
  // The body metal is slightly pink in the source; make it plain silver so only the stripe has colour.
  doc.getRoot().listMaterials().find((m) => m.getName() === 'Metal')?.setBaseColorFactor([0.93, 0.94, 0.96, 1]);
  const glowTrack = doc.getRoot().listMaterials().find((m) => m.getName() === 'lIGHT');
  glowTrack.setName('TRACK_LIGHT').setEmissiveFactor([1, 1, 1]).setExtras({ trackLight: true });
  // The skinned wiper arm is left out (static model).
  for (const sk of doc.getRoot().listSkins()) sk.dispose();
  const S = 0.24; // beam 0.56 wide → 0.135
  const scene = doc.getRoot().listScenes()[0];
  const top = walk(scene).find((n) => /^Cube\.002/.test(n.getName()));
  const isIn = (re) => (n) => [n, ...ancestors(n)].some((a) => re.test(a.getName()));
  wrap(doc, 'tmp', new THREE.Matrix4().makeRotationY(Math.PI)); // the nose points -Z in the source
  bakeTransforms(doc);
  const g = regroup(doc, {
    TrackBeam: isIn(/^Cube\.002_/),
    TrackPillar: isIn(/^Support Pilier/),
    Train: (n) => !isIn(/Armature/)(n),
  });
  void top;
  const beam = boundsOf([g.TrackBeam]);
  const dx = -(beam.min.x + beam.max.x) / 2, dy = -beam.max.y, dz = -(beam.min.z + beam.max.z) / 2;
  const m = new THREE.Matrix4().makeScale(S, S, S).multiply(new THREE.Matrix4().makeTranslation(dx, dy, dz));
  for (const n of Object.values(g)) n.traverse((x) => { if (x.getMesh()) transformMesh(x.getMesh(), m.toArray()); });
  // the train: centred on its own length
  const tb = boundsOf([g.Train]);
  shift(g.Train, 0, 0, -(tb.min.z + tb.max.z) / 2);
  const len = beam.max.z - beam.min.z;
  g.TrackBeam.setExtras({ length: +(len * S).toFixed(4), width: +((beam.max.x - beam.min.x) * S).toFixed(4) });
  const pb = boundsOf([g.TrackPillar]);
  g.TrackPillar.setExtras({ depth: +(-pb.min.y).toFixed(4) });
  g.Train.setExtras({ credit: 'aerotrain', length: +((tb.max.z - tb.min.z) * S).toFixed(4) });
  await finish(doc, 'aerotrain.glb', { size: 512, ratio: 0.1, error: 0.02, heavy: 4000, joinMeshes: true });
  copyLicense(folder, 'aerotrain-i80-250');
}

// ── 5. Modular building → apartment modules ──
// AptBase (ground floor with the scaffold and billboard), AptMid (a window floor) and AptTop (the
// roof floor). Each module stands on its own y = 0; extras.stack is the height the next module
// sits at. Tier 1 = base, 2 = base + mid, 3 = base + 2 × mid, 4 = base + 2 × mid + top.
async function buildApartments() {
  const folder = 'cyberpunk_2077_inspired_building_modular_pbr';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  playerGlow(doc, ['Material.012', 'Material.013'], { strength: 1.6 }); // the NO ENTRY tapes
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  const scene = doc.getRoot().listScenes()[0];
  const box0 = boundsOf(scene.listChildren());
  const S = 0.58 / Math.max(box0.max.x - box0.min.x, box0.max.z - box0.min.z);
  const c0 = box0.getCenter(new THREE.Vector3());
  wrap(doc, 'tmp', new THREE.Matrix4().makeScale(S, S, S).multiply(new THREE.Matrix4().makeTranslation(-c0.x, -box0.min.y, -c0.z)));
  bakeTransforms(doc);
  const isIn = (re) => (n) => [n, ...ancestors(n)].some((a) => re.test(a.getName()));
  // Source heights (model units): ground floor to 2.83, tape of the window floor at 2.49, the roof
  // floor's tape at 6.16, roof at 10.11.
  const y = (v) => (v - box0.min.y) * S;
  const g = regroup(doc, {
    AptBase: isIn(/^(Cube\.013|Plane\.00[13679]_|Plane\.003_)/),
    AptMid: isIn(/^(Cube\.00[27]_|Cube\.001_|Cube\.005_|Text_8|Text\.001_)/),
    AptTop: isIn(/^(Cube\.003_|Cube\.004_|Cube\.00[68]_|Cube_11|Text\.002_|Plane_12|Plane\.00[245]_)/),
  });
  // Cube.013 holds the base slab and orange trims up the window floor: split it at the cut.
  splitByHeight(doc, g.AptBase, g.AptMid, y(2.86));
  shift(g.AptMid, 0, -y(2.49), 0);
  shift(g.AptTop, 0, -y(6.16), 0);
  g.AptBase.setExtras({ stack: +y(2.49).toFixed(4), credit: 'building' });
  g.AptMid.setExtras({ stack: +(y(6.16) - y(2.49)).toFixed(4) });
  g.AptTop.setExtras({ stack: +(y(10.11) - y(6.16)).toFixed(4) });
  await finish(doc, 'apartments.glb', { size: 1024, ratio: 0.6, error: 0.002, joinMeshes: true });
  copyLicense(folder, 'cyberpunk-building-modular');
}

// Triangles of `from`'s meshes whose centre is above `cut` move to a new node under `to`.
function splitByHeight(doc, from, to, cut) {
  from.traverse((n) => {
    const mesh = n.getMesh();
    if (!mesh) return;
    const upper = doc.createMesh(`${mesh.getName()}_upper`);
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION').getArray();
      const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
      const lo = [], hi = [];
      for (let t = 0; t < idx.length; t += 3) {
        const cy = (pos[idx[t] * 3 + 1] + pos[idx[t + 1] * 3 + 1] + pos[idx[t + 2] * 3 + 1]) / 3;
        (cy > cut ? hi : lo).push(idx[t], idx[t + 1], idx[t + 2]);
      }
      if (!hi.length) continue;
      const p2 = prim.clone();
      p2.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(hi)).setBuffer(prim.getAttribute('POSITION').getBuffer()));
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(lo)).setBuffer(prim.getAttribute('POSITION').getBuffer()));
      upper.addPrimitive(p2);
    }
    if (upper.listPrimitives().length) to.addChild(doc.createNode(upper.getName()).setMesh(upper));
  });
}

// ── 6. BuildSnap kit → plaza skyline pieces ──
// A modular building kit: each piece is a 2 × 2 × 2 cell (model units) centred on its node, wall
// pieces face +Z with their balcony band between z = 1 and 2.2, Corner fills the band's −X end.
// The assembled examples in the file are empty, so the game stacks the pieces itself
// (src/local/city-skyline.js). Kept: ground-floor fronts, upper-floor fronts, the corner, the
// roof tile, the roof trim and two rooftop units. extras.role says what each piece is for;
// extras.cell is the size of one cell in board units.
const SNAP_PIECES = {
  ground: ['Door 1', 'Door 2', 'Door 3', 'Shop.001'],
  wall: ['Window', 'Window 2', 'Window  3', 'Window 4', 'Open Window', 'Open Window 2', 'Open Window 3', 'Open Window 4',
    'Vertical Window', 'Vertical Window 2', 'Vertical Window 3', 'Ventilation Wall', 'Ventilation Wall 2', 'Vents', 'Stairs Wall', 'Cables'],
  corner: ['Corner'],
  roof: ['Ceiling'],
  trim: ['Top Floor Trim'],
  top: ['Air Conditioner.006', 'Cube.001'],
};
async function buildSnap() {
  const doc = await io.read(path.join(SRC, 'BuildSnap.glb'));
  const scene = doc.getRoot().listScenes()[0];
  const role = {};
  for (const [r, names] of Object.entries(SNAP_PIECES)) for (const n of names) role[n] = r;
  for (const n of scene.listChildren()) {
    if (!role[n.getName()]) { n.dispose(); continue; }
    n.setTranslation([0, 0, 0]); // each piece around its own cell centre
  }
  const S = 0.12; // one 2-unit cell → 0.24 board units
  wrap(doc, 'tmp', new THREE.Matrix4().makeScale(S, S, S));
  bakeTransforms(doc);
  const pieces = regroup(doc, Object.fromEntries(Object.keys(role).map((name) => [`Snap_${name.replace(/\W+/g, '_')}`,
    (n) => [n, ...ancestors(n)].some((a) => a.getName() === name)])));
  for (const [key, node] of Object.entries(pieces)) {
    const name = Object.keys(role).find((r) => `Snap_${r.replace(/\W+/g, '_')}` === key);
    node.setExtras({ role: role[name], cell: 2 * S, credit: 'buildsnap' });
  }
  // Materials: dark walls for the night plaza; the cyan and white strips (Light 1–3) take the player colour;
  // "Rnadom Color" (a per-object random colour in Blender, lost in the export) and the inset panels
  // (Details 2) are tinted towards it.
  const mat = (n) => doc.getRoot().listMaterials().find((m) => m.getName() === n);
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  mat('Walls')?.setBaseColorFactor([0.07, 0.07, 0.1, 1]).setRoughnessFactor(0.8).setMetallicFactor(0.1);
  mat('Walls.001')?.setBaseColorFactor([0.035, 0.035, 0.05, 1]);
  mat('Light OFF')?.setBaseColorFactor([0.05, 0.06, 0.1, 1]).setRoughnessFactor(0.2);
  mat('Rnadom Color')?.setBaseColorFactor([0.55, 0.55, 0.6, 1]);
  playerGlow(doc, ['Light 3', 'Light 1', 'Light 2', 'Gradient'], { strength: 1.4 });
  playerTint(doc, ['Rnadom Color', 'Details 2']); // shop fronts and the inset wall panels
  await finish(doc, 'buildsnap.glb', { ratio: 0.5, error: 0.004, joinMeshes: true });
}

// ── 7. Futuristic City (golukumar) → plaza landmarks ──
// Two scenes by the same artist, given as separate downloads: the "Futuristic City" block (towers,
// a TV-station slab, a small neon building, an elevated road with cable stays) and a megastructure
// complex with its own ring road. The game places them on plaza lots (src/local/city-skyline.js);
// each part is centred on x/z, standing on y = 0, all at one scale so they keep their sizes.
//   folders: <pack>/futuristic_city (scene.gltf) and <pack>/futuristic-city-mega (source/Untitled.glb)
function placePart(node, scale) {
  const box = boundsOf([node]);
  const c = box.getCenter(new THREE.Vector3());
  const m = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z)).toArray();
  node.traverse((n) => { if (n.getMesh()) transformMesh(n.getMesh(), m); });
  const b = boundsOf([node]);
  node.setExtras({ ...node.getExtras(), size: b.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)) });
}

async function buildCity() {
  const folder = 'futuristic_city';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  bakeTransforms(doc);
  const under = (re) => (n) => [n, ...ancestors(n)].some((a) => re.test(a.getName()));
  const g = regroup(doc, {
    CityTower: under(/^C_B_1_11$/),
    CitySlim: under(/^roof_29$/),
    CityStation: under(/^Object_12[34]$/),
    CitySmall: under(/^Cube\.003_2_131$/),
    CityBridge: under(/^Object_1[67]$/),
  });
  const S = 0.052; // the tall tower (31 units) → 1.6 board units
  for (const [name, node] of Object.entries(g)) { placePart(node, S); node.setExtras({ ...node.getExtras(), credit: 'futuristic-city', kind: name }); }
  // Lit windows and signs take the owner's colour where the model has an emissive map.
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  await greyEmissive(doc);
  for (const m of doc.getRoot().listMaterials()) if (m.getEmissiveTexture()) m.setExtras({ ...m.getExtras(), playerGlow: true, strength: 1.2 });
  await finish(doc, 'city.glb', { size: 512, ratio: 0.12, error: 0.01, heavy: 3000, joinMeshes: true });
  copyLicense(folder, 'futuristic-city');
}

async function buildMega() {
  const folder = 'futuristic-city-mega';
  const doc = await io.read(path.join(SRC, folder, 'source', 'Untitled.glb'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  bakeTransforms(doc);
  const g = regroup(doc, { CityMega: () => true });
  const box = boundsOf([g.CityMega]);
  placePart(g.CityMega, 2.3 / Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
  g.CityMega.setExtras({ ...g.CityMega.getExtras(), credit: 'futuristic-city-mega', kind: 'CityMega' });
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  await greyEmissive(doc);
  const main = doc.getRoot().listMaterials().find((m) => m.getName() === 'Material.001');
  main?.setExtras({ playerGlow: true, strength: 1.1 }); // the lit windows
  await finish(doc, 'city-mega.glb', { size: 1024, ratio: 0.5, error: 0.004, joinMeshes: true });
}

// ── 8. Road kit → plaza street pieces ──
// "Road Modular": one atlas texture; the game lays the plaza's street network from these tiles
// (src/local/city-skyline.js). Pieces are centred, on y = 0, one road width = ROAD_W board units.
//   RoadStraight runs along Z; RoadCross is open on all sides; RoadT is closed on +X;
//   RoadCurve joins the +Z and −X sides; LightPole stands at its own origin.
async function buildRoads() {
  const folder = 'road-modular';
  const doc = await io.read(path.join(SRC, folder, 'source', 'Untitled3.glb'));
  bakeTransforms(doc);
  const under = (name) => (n) => [n, ...ancestors(n)].some((a) => a.getName() === name);
  const g = regroup(doc, {
    RoadStraight: under('Road_33'), RoadCross: under('Crossroad_17'), RoadT: under('Road entrance_22'),
    RoadCurve: under('Short curve_30'), RoadCrossing: under('Pedestrian crossing_25'), LightPole: under('Light pole_24'),
  });
  const S = 0.34 / 11.75; // road width (with pavements) → 0.34 board units
  for (const [name, node] of Object.entries(g)) { placePart(node, S); node.setExtras({ ...node.getExtras(), kind: name, credit: 'road-modular' }); }
  await finish(doc, 'roads.glb', { size: 1024, ratio: 0.9, error: 0.001, joinMeshes: true });
}

// ── 9. Two more city blocks for the plaza (late-game landmarks) ──
// Futuristic Dystopian City (gameready): an arcology of stacked blocks, skybridges and signs.
// Cyberpunk City: a Times Square style block full of advertising screens. Both are whole scenes
// (each building isn't separate), so each becomes one landmark, heavily simplified.
async function buildBlock({ folder, file, out, kind, fit, ratio, heavy, clipBelow = null }) {
  const doc = await io.read(path.join(SRC, folder, 'source', file));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  bakeTransforms(doc);
  const g = regroup(doc, { [kind]: () => true });
  if (clipBelow != null) dropBelow(doc, g[kind], clipBelow);
  const box = boundsOf([g[kind]]);
  const scale = Math.min(fit[0] / (box.max.x - box.min.x), fit[1] / (box.max.z - box.min.z));
  placePart(g[kind], scale);
  g[kind].setExtras({ ...g[kind].getExtras(), kind, credit: folder });
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  await finish(doc, out, { size: 1024, ratio, error: 0.02, heavy, joinMeshes: true });
}
// Drops the triangles lying wholly below y (source units, after bakeTransforms).
function dropBelow(doc, node, y) {
  node.traverse((n) => {
    const mesh = n.getMesh();
    if (!mesh) return;
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION').getArray();
      const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
      const keep = [];
      for (let t = 0; t < idx.length; t += 3) {
        if (Math.max(pos[idx[t] * 3 + 1], pos[idx[t + 1] * 3 + 1], pos[idx[t + 2] * 3 + 1]) >= y) keep.push(idx[t], idx[t + 1], idx[t + 2]);
      }
      if (!keep.length) { mesh.removePrimitive(prim); continue; }
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(prim.getAttribute('POSITION').getBuffer()));
    }
  });
}
// The arcology's support stems reach far below its street level (y ≈ −10): cut there.
const buildDystopia = () => buildBlock({ folder: 'futuristic-dystopian-city-gameready', file: 'Untitled.glb', out: 'city-dystopia.glb', kind: 'CityDystopia', fit: [1.6, 2.2], ratio: 0.12, heavy: 2500, clipBelow: -10 });
const buildCyberBlock = () => buildBlock({ folder: 'cyberpunk-city', file: 'scene.glb', out: 'city-cyberpunk.glb', kind: 'CityCyberpunk', fit: [1.7, 1.2], ratio: 0.05, heavy: 4000 });

// ── 10. Hong Kong buildings → more plaza buildings ──
// "Full Gameready City Buildings IV [HongKong]": a street corner with six different buildings
// (some repeated), loose balconies, air conditioners and signs, plus streets and pavements. The
// six originals become landmarks HK1…HK6 with the bits hanging on them; streets and copies go.
// Relit for the neon city: window glass and signs glow (glass in the owner's colour).
const HK_BUILDINGS = { HK1: 'Cube_80', HK2: 'Cube.001_81', HK3: 'Cube.002_115', HK4: 'Cube.003_116', HK5: 'Cube.009_123', HK6: 'Cube.012_126' };
async function buildHongKong() {
  const folder = 'full_gameready_city_buildings_iv_hongkong';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  const scene = doc.getRoot().listScenes()[0];
  // The building nodes and every loose part, by their top-level node under GLTF_SceneRootNode.
  const top = walk(scene).find((n) => n.getName() === 'GLTF_SceneRootNode').listChildren();
  const boxes = new Map(top.map((n) => [n, boundsOf([n])]));
  bakeTransforms(doc);
  const owner = new Map(); // top-level node → building
  for (const [kind, name] of Object.entries(HK_BUILDINGS)) {
    const b = top.find((n) => n.getName() === name);
    const box = boxes.get(b).clone().expandByVector(new THREE.Vector3(0.35, 0.2, 0.35));
    owner.set(b, kind);
    for (const n of top) {
      if (owner.has(n) || Object.values(HK_BUILDINGS).includes(n.getName()) || /^Cube\.0(0[4-8]|1[13])_/.test(n.getName())) continue;
      const nb = boxes.get(n);
      if (!Number.isFinite(nb.min.x)) continue;
      const c = nb.getCenter(new THREE.Vector3());
      // hanging parts only: not street furniture on the ground, not pavements or roads
      if (box.containsPoint(c) && nb.max.y > 0.45 && nb.getSize(new THREE.Vector3()).x < 2.4) owner.set(n, kind);
    }
  }
  const topOf = (n) => [n, ...ancestors(n)].find((a) => top.includes(a));
  const kindOf = new Map(walk(scene).filter((n) => n.getMesh()).map((n) => [n, owner.get(topOf(n))]));
  const g = regroup(doc, Object.fromEntries(Object.keys(HK_BUILDINGS).map((k) => [k, (n) => kindOf.get(n) === k])));
  const S = 0.24; // 2.5 m wide buildings → 0.6 board units
  for (const [kind, node] of Object.entries(g)) { placePart(node, S); node.setExtras({ ...node.getExtras(), kind, credit: folder }); }
  for (const m of doc.getRoot().listMaterials()) {
    m.setExtension('KHR_materials_emissive_strength', null);
    const name = m.getName();
    if (/glass|win/i.test(name) && m.getBaseColorTexture()) {
      m.setEmissiveTexture(m.getBaseColorTexture()).setEmissiveFactor([1, 1, 1]).setExtras({ playerGlow: true, strength: 1.3 });
    } else if (/billboard|hotel|emmition|oggy/i.test(name)) {
      if (m.getBaseColorTexture()) m.setEmissiveTexture(m.getBaseColorTexture());
      m.setEmissiveFactor([0.9, 0.9, 0.9]).setExtras({ sign: true });
    }
  }
  await greyEmissive(doc);
  await finish(doc, 'city-hk.glb', { size: 256, ratio: 0.1, error: 0.02, heavy: 1500, joinMeshes: true });
  copyLicense(folder, 'hongkong-buildings');
}

// ── 11. Street traffic ──
// Hover cars and a bike for the plaza streets (src/local/city-life.js drives them). Static, each
// facing +Z, centred, standing on y = 0, `length` board units long. Lights glow (own colours).
const VEHICLES = {
  CarBubble: { folder: 'air_bubble_hover_vehicle', drop: /^Plane\.004|^Empty/, turn: 180, length: 0.13, ratio: 0.03, heavy: 800 },
  CarHover: { folder: 'free_cyberpunk_hovercar', drop: /^Plane\.(00[5789]|01\d)_0$/, turn: 0, length: 0.14, ratio: 0.3, heavy: 3000, specGloss: true },
  CarCountach: { folder: 'sci-fi_hover_lamborghini_countach_animated', drop: /^$/, turn: 0, length: 0.13, ratio: 0.012, heavy: 600 },
  CarViper: { folder: 'upgraded_sci_-_fi_viper', keep: /^Viper$/, turn: 0, length: 0.13, ratio: 0.08, heavy: 3000 },
  CarViper2: { folder: 'upgraded_sci_-_fi_viper', keep: /^Viper 2$/, turn: 0, length: 0.13, ratio: 0.08, heavy: 3000 },
  Bike: { folder: 'sci-fi_bike', drop: /^Plane(\.001)?_3[89]$/, turn: 90, length: 0.09, ratio: 0.05 },
};
async function buildVehicle(kind) {
  const v = VEHICLES[kind];
  const doc = await io.read(path.join(SRC, v.folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  if (v.specGloss) await doc.transform(metalRough());
  const scene = doc.getRoot().listScenes()[0];
  // Hierarchy kept (several of these break when baked): drop the unwanted meshes, then one root
  // node turns, scales and centres the whole model.
  const named = (re) => (n) => [n, ...ancestors(n)].some((a) => re.test(a.getName()));
  const test = v.keep ? named(v.keep) : (n) => !(v.drop && named(v.drop)(n));
  for (const n of walk(scene).filter((x) => x.getMesh() && !test(x))) n.setMesh(null);
  const box = boundsOf(scene.listChildren());
  const turned = box.clone().applyMatrix4(rotY(v.turn));
  const s = v.length / (turned.max.z - turned.min.z);
  const c = box.getCenter(new THREE.Vector3());
  const m = new THREE.Matrix4().makeScale(s, s, s).multiply(rotY(v.turn)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  wrap(doc, kind, m).setExtras({ kind, credit: v.folder });
  for (const mat of doc.getRoot().listMaterials()) mat.setExtension('KHR_materials_emissive_strength', null);
  // clustered per part (not after joining: whole cars collapse badly)
  await finish(doc, `veh-${kind.toLowerCase()}.glb`, { size: 256, ratio: v.ratio, error: 0.01, heavy: v.heavy ?? 1500 });
  copyLicense(v.folder, v.folder);
}
const buildVehicles = async () => { for (const k of Object.keys(VEHICLES)) await buildVehicle(k); };

// ── 12. Rigged models: people, the walker vehicle, set pieces ──
// Kept rigged with their own clips (renamed); the game scales them by their posed bounds
// (src/local/models.js), so they are left at source scale here. People without a walk cycle
// get one generated on their leg and arm bones (as for the pawn).
const RIGGED = {
  PersonF: { folder: 'fuse-orion-female-clothes-6', out: 'person-f.glb', walk: 'mixamo', clips: {} }, // faces −Z: turned in the game
  PersonM: { folder: 'fuse_orion_male_clothes_1', out: 'person-m.glb', walk: 'mixamo', clips: {} },
  Trooper: { folder: 'rodin_sci-fi_trooper_jj-01_with_gun_animated', out: 'person-trooper.glb', walk: 'cc', clips: { FBXExportClip_0: 'idle' }, ratio: 0.08, heavy: 1500 },
  Hue: { folder: 'hue_unmasked', out: 'person-hue.glb', clips: { 'Armature|Idle': 'idle' }, ratio: 0.3 },
  Fixer: { folder: 'fixer_robot', out: 'person-fixer.glb', clips: { 'Technician.005|ActionTestestest.003': 'idle' }, ratio: 0.3 },
  Walker: { folder: 'modular_vehicle_set_animation_test_low-poly', out: 'veh-walker.glb', clips: { 'Take 01': 'idle' }, ratio: 0.15, drop: /^Plane/ },
  Turret: { folder: 'sci-fi_turret_animated', out: 'set-turret.glb', clips: {}, ratio: 0.6 }, // its clip takes it apart: kept still
  Lift: { folder: 'rigged_sci-fi_lift_-_mobile_platform_-_elevator', out: 'set-lift.glb', clips: { Demo: 'idle' }, ratio: 0.1, heavy: 3000, dropMat: /mannequin/ },
  HoloBot: { folder: 'robot-playground', file: 'source/robot-playground.glb', out: 'set-holobot.glb', clips: { 'Take 001': 'idle' }, ratio: 0.5 },
  Crate: { folder: 'small_sci-fi_crate_revamped', out: 'prop-crate.glb', clips: {}, ratio: 1 },
};
const WALK_BONES = {
  mixamo: { thighL: 'LeftUpLeg', thighR: 'RightUpLeg', calfL: 'LeftLeg', calfR: 'RightLeg', footL: 'LeftFoot', footR: 'RightFoot',
    armL: 'LeftArm', armR: 'RightArm', foreL: 'LeftForeArm', foreR: 'RightForeArm', spine: 'Spine1', tpose: true, prefix: 'mixamorig:' },
  cc: { thighL: 'L_Thigh', thighR: 'R_Thigh', calfL: 'L_Calf', calfR: 'R_Calf', footL: 'L_Foot', footR: 'R_Foot',
    armL: 'L_Upperarm', armR: 'R_Upperarm', foreL: 'L_Forearm', foreR: 'R_Forearm', spine: 'Spine01', prefix: 'CC_Base_' },
};
// An animation `name` rotating bones over `times` (seconds): moves = [bone, world axis, angle(phase)].
function poseClip(doc, name, bone, moves, times, T) {
  const anim = doc.createAnimation(name);
  const buffer = doc.getRoot().listBuffers()[0];
  const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer);
  const byBone = new Map();
  for (const [k, axis, fn] of moves) { const n = bone(k); if (!byBone.has(n)) byBone.set(n, []); byBone.get(n).push([axis, fn]); }
  for (const [n, list] of byBone) {
    const wq = new THREE.Quaternion();
    worldOf(n).decompose(new THREE.Vector3(), wq, new THREE.Vector3());
    const inv = wq.clone().invert();
    const rest = new THREE.Quaternion(...n.getRotation());
    const out = [];
    for (const t of times) {
      // world-space rotations applied in the bone's local frame: rest · (inv · R_world · w)
      const R = new THREE.Quaternion();
      for (const [axis, fn] of list) R.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, fn((t / T) * Math.PI * 2)));
      const local = inv.clone().multiply(R).multiply(wq);
      const q = rest.clone().multiply(local);
      out.push(q.x, q.y, q.z, q.w);
    }
    const output = doc.createAccessor().setType('VEC4').setArray(new Float32Array(out)).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(n).setTargetPath('rotation').setSampler(sampler));
  }
}
function addWalk(doc, rig) {
  const B = WALK_BONES[rig];
  const scene = doc.getRoot().listScenes()[0];
  const bone = (k) => {
    const re = new RegExp(`^${B.prefix}${B[k]}_\\d+$`);
    const n = walk(scene).find((x) => re.test(x.getName()));
    if (!n) throw new Error(`no bone ${B[k]}`);
    return n;
  };
  const posOf = (n) => new THREE.Vector3().setFromMatrixPosition(worldOf(n));
  const left = posOf(bone('thighL')).sub(posOf(bone('thighR'))).setY(0).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
  const deg = THREE.MathUtils.degToRad;
  const T = 1.0, N = 24;
  const times = Array.from({ length: N + 1 }, (_, k) => (k / N) * T);
  const cos = Math.cos, sin = Math.sin, pos = (v) => Math.max(0, v);
  // [bone, axis, angle(phase)]: swings about the body's left axis; T-posed arms come down about forward.
  const moves = [
    ['thighL', left, (ph) => -deg(28) * sin(ph)], ['thighR', left, (ph) => deg(28) * sin(ph)],
    ['calfL', left, (ph) => deg(6 + 50 * pos(cos(ph)) ** 1.5)], ['calfR', left, (ph) => deg(6 + 50 * pos(cos(ph + Math.PI)) ** 1.5)],
    ['footL', left, (ph) => -deg(10 * pos(cos(ph)))], ['footR', left, (ph) => -deg(10 * pos(cos(ph + Math.PI)))],
    ['armL', left, (ph) => deg(20) * sin(ph)], ['armR', left, (ph) => -deg(20) * sin(ph)],
    ['foreL', left, () => -deg(18)], ['foreR', left, () => -deg(18)],
    ['spine', left, () => deg(4)],
  ];
  if (B.tpose) moves.push(['armL', fwd, () => -deg(72)], ['armR', fwd, () => deg(72)]);
  poseClip(doc, 'walk', bone, moves, times, T);
  // 'sit' (people only): thighs level, shins down, hands in the lap. The game lowers the body
  // onto the bench (the hips don't move here).
  if (B.tpose) {
    poseClip(doc, 'sit', bone, [
      ['thighL', left, () => -deg(86)], ['thighR', left, () => -deg(86)],
      ['calfL', left, () => deg(86)], ['calfR', left, () => deg(86)],
      ['armL', left, () => -deg(14)], ['armR', left, () => -deg(14)],
      ['foreL', left, () => -deg(55)], ['foreR', left, () => -deg(55)],
      ['spine', left, () => -deg(4)],
      ['armL', fwd, () => -deg(76)], ['armR', fwd, () => deg(76)],
    ], [0, 1], 1);
  }
  return Math.atan2(fwd.x, fwd.z);
}
async function buildRigged(kind) {
  const r = RIGGED[kind];
  const doc = await io.read(path.join(SRC, r.folder, r.file ?? 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) {
    const name = r.clips[a.getName()];
    if (name) a.setName(name); else dropAnimation(a);
  }
  if (r.drop) for (const n of walk(doc.getRoot().listScenes()[0])) if (r.drop.test(n.getName()) && n.getMesh() && !n.getSkin()) n.setMesh(null);
  if (r.dropMat) for (const n of walk(doc.getRoot().listScenes()[0])) if (n.getMesh()?.listPrimitives().some((p) => r.dropMat.test(p.getMaterial()?.getName() ?? ''))) { n.setMesh(null); n.setSkin(null); }
  let facing = 0;
  if (r.walk) facing = addWalk(doc, r.walk);
  const scene = doc.getRoot().listScenes()[0];
  // Facing +Z: turn the whole rig under one root.
  const root = wrap(doc, kind, new THREE.Matrix4().makeRotationY(-facing));
  root.setExtras({ kind, credit: r.folder });
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  void scene;
  await finish(doc, r.out, { size: 256, ratio: r.ratio ?? 0.25, error: 0.01, heavy: r.heavy, skinned: true });
  copyLicense(r.folder, r.folder);
}
const buildPeople = async () => { for (const k of Object.keys(RIGGED)) await buildRigged(k); };

// ── 13. The Last Pump: a neon filling station, one plaza lot ──
async function buildPump() {
  const folder = 'the_last_pump_-_highly_detailed';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  bakeTransforms(doc);
  const g = regroup(doc, { CityPump: () => true });
  const box = boundsOf([g.CityPump]);
  placePart(g.CityPump, 0.85 / Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
  g.CityPump.setExtras({ ...g.CityPump.getExtras(), kind: 'CityPump', credit: folder });
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  await finish(doc, 'city-pump.glb', { size: 512, ratio: 0.15, error: 0.01, heavy: 3000, joinMeshes: true });
  copyLicense(folder, folder);
}

// ── 14. Street furniture: bins, benches, path lights, streetlights, traffic lights ──
// Static, centred, standing on y = 0, scaled so `fit` = [axis, board units]; facing +Z.
const PROPS = {
  Bin: { folder: 'sci-fi_trash_bin_dispos_systems', out: 'prop-bin.glb', fit: ['y', 0.045], ratio: 0.3 },
  Bench: { folder: 'future_bench', out: 'prop-bench.glb', fit: ['x', 0.085], ratio: 1 },
  PathLight: { folder: 'sci-fi_path_light_pole_low_poly', out: 'prop-pathlight.glb', fit: ['y', 0.03], ratio: 1 },
  StreetLight: { folder: 'streetlight_sci_fi', out: 'prop-streetlight.glb', fit: ['y', 0.19], ratio: 0.02, heavy: 1500 },
  TrafficLight: { folder: 'kawaii_traffic_light', out: 'prop-trafficlight.glb', fit: ['x', 0.13], drop: /^Wires$/, ratio: 0.1, heavy: 1500 },
};
async function buildProp(kind) {
  const p = PROPS[kind];
  const doc = await io.read(path.join(SRC, p.folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  const scene = doc.getRoot().listScenes()[0];
  if (p.drop) {
    const named = (n) => [n, ...ancestors(n)].some((a) => p.drop.test(a.getName()));
    for (const n of walk(scene).filter((x) => x.getMesh() && named(x))) n.setMesh(null);
  }
  bakeTransforms(doc);
  const g = regroup(doc, { [kind]: () => true });
  const box = boundsOf([g[kind]]);
  const [axis, size] = p.fit;
  placePart(g[kind], size / box.getSize(new THREE.Vector3())[axis]);
  g[kind].setExtras({ ...g[kind].getExtras(), kind, credit: p.folder });
  for (const m of doc.getRoot().listMaterials()) m.setExtension('KHR_materials_emissive_strength', null);
  await finish(doc, p.out, { size: 512, ratio: p.ratio, error: 0.01, heavy: p.heavy ?? Infinity, joinMeshes: true });
  copyLicense(p.folder, p.folder);
}
const buildProps = async () => { for (const k of Object.keys(PROPS)) await buildProp(k); };

// ── 15. Billboards (Talionis): three big boards on stands, three small posters ──
// The shipped ads are not used: each board's display faces become their own primitive with a
// plain material named SCREEN and texture coordinates 0…1 across the display (the game shows
// the streamer's emotes there, with a glitch shader: src/local/billboard-screen.js). The frames
// lose their texture (it holds the ads) and become plain dark metal.
async function buildBillboards() {
  const folder = 'talionis_-_billboards';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  bakeTransforms(doc);
  const scene = doc.getRoot().listScenes()[0];
  const nodes = walk(scene).filter((n) => n.getMesh());
  const boxes = nodes.map((n) => boundsOf([n]));
  const big = nodes.filter((n, i) => boxes[i].getSize(new THREE.Vector3()).y > 0.3).sort((a, b) => boundsOf([a]).min.x - boundsOf([b]).min.x);
  const small = nodes.filter((n) => !big.includes(n)).sort((a, b) => boundsOf([a]).min.x - boundsOf([b]).min.x);
  const names = new Map([...big.map((n, i) => [n, `Billboard${i + 1}`]), ...small.map((n, i) => [n, `Poster${i + 1}`])]);
  const frame = doc.getRoot().listMaterials().find((m) => m.getName() === 'Poster');
  frame.setBaseColorTexture(null).setEmissiveTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null)
    .setBaseColorFactor([0.16, 0.17, 0.2, 1]).setEmissiveFactor([0, 0, 0]).setMetallicFactor(0.7).setRoughnessFactor(0.45);
  const screen = doc.createMaterial('SCREEN').setBaseColorFactor([0, 0, 0, 1]).setEmissiveFactor([1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.6);
  const buffer = doc.getRoot().listBuffers()[0];
  for (const n of nodes) {
    const mesh = n.getMesh();
    const prim = mesh.listPrimitives()[0];
    const pos = prim.getAttribute('POSITION').getArray();
    const idx = Array.from(prim.getIndices()?.getArray() ?? pos.map((_, i) => i).filter((i) => i < pos.length / 3));
    // display faces: flat triangles facing ±Z; per side the plane (z) with the most area
    const groups = new Map();
    const v = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
    for (let t = 0; t < idx.length; t += 3) {
      const a = v(idx[t]), b = v(idx[t + 1]), c = v(idx[t + 2]);
      const nrm = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      const area = nrm.length() / 2;
      nrm.normalize();
      if (Math.abs(nrm.z) < 0.99) continue;
      const key = `${nrm.z > 0 ? '+' : '-'}${a.z.toFixed(3)}`;
      if (Math.abs(a.z - b.z) > 1e-3 || Math.abs(a.z - c.z) > 1e-3) continue;
      const gr = groups.get(key) ?? { side: Math.sign(nrm.z), area: 0, tris: [] };
      gr.area += area; gr.tris.push(t);
      groups.set(key, gr);
    }
    const best = (side) => [...groups.values()].filter((gr) => gr.side === side).sort((a, b) => b.area - a.area)[0];
    const front = best(1), back = best(-1);
    const sides = [front];
    if (back && back.area > front.area * 0.5) sides.push(back);
    const taken = new Set(sides.flatMap((s) => s.tris));
    const out = [], uv = [], nr = [];
    for (const s of sides) {
      const b = new THREE.Box3();
      for (const t of s.tris) for (let k = 0; k < 3; k++) b.expandByPoint(v(idx[t + k]));
      for (const t of s.tris) {
        const order = s.side > 0 ? [0, 1, 2] : [0, 1, 2];
        for (const k of order) {
          const p = v(idx[t + k]);
          out.push(p.x, p.y, p.z + s.side * 0.0005);
          const u = (p.x - b.min.x) / (b.max.x - b.min.x);
          uv.push(s.side > 0 ? u : 1 - u, 1 - (p.y - b.min.y) / (b.max.y - b.min.y));
          nr.push(0, 0, s.side);
        }
      }
    }
    const rest = [];
    for (let t = 0; t < idx.length; t += 3) if (!taken.has(t)) rest.push(idx[t], idx[t + 1], idx[t + 2]);
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(rest)).setBuffer(buffer));
    const sp = doc.createPrimitive().setMaterial(screen)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(out)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(nr)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buffer));
    mesh.addPrimitive(sp);
    console.log(names.get(n), 'screen sides', sides.map((s) => `${s.side > 0 ? '+' : '-'}z ${s.area.toFixed(3)} (${s.tris.length})`).join(', '));
  }
  const g = regroup(doc, Object.fromEntries([...names.values()].map((k) => [k, (n) => names.get(n) === k])));
  // one scale for all: the big boards stand ≈ 0.15 (4 m) tall
  for (const [kind, node] of Object.entries(g)) { placePart(node, 0.38); node.setExtras({ ...node.getExtras(), kind, credit: folder }); }
  await finish(doc, 'prop-billboards.glb', { size: 64, ratio: 1, keepAttributes: true }); // the screens' uv (no texture yet)
  copyLicense(folder, 'talionis-billboards');
}

// ── 16. Rooftop clutter (SCI-FI Rooftops): antennas, water tanks, vents, little structures ──
// A pick of the smaller pieces, each centred and standing on y = 0, all at one scale. The game
// sets them on the flat roofs of the plaza's buildings (src/local/city-life.js).
const ROOF_PIECES = ['ANT_1_1', 'ANT_1_5', 'ANT_1_10', 'ANT_2_13', 'ANT_3_8', 'WT_1', 'WT_2', 'WT_3', 'Vents_1', 'ST_1', 'STC_2', 'STC_3'];
async function buildRooftops() {
  const folder = 'sci-fi_rooftops';
  const doc = await io.read(path.join(SRC, folder, 'scene.gltf'));
  for (const a of doc.getRoot().listAnimations()) dropAnimation(a);
  const scene = doc.getRoot().listScenes()[0];
  const top = walk(scene).find((n) => n.getName() === 'GLTF_SceneRootNode').listChildren();
  const pieceOf = new Map();
  for (const n of top) {
    const base = n.getName().split(/[./]Control/)[0];
    if (!ROOF_PIECES.includes(base)) continue;
    n.traverse((x) => { if (x.getMesh()) pieceOf.set(x, `Roof_${base}`); });
  }
  bakeTransforms(doc);
  const g = regroup(doc, Object.fromEntries(ROOF_PIECES.map((k) => [`Roof_${k}`, (n) => pieceOf.get(n) === `Roof_${k}`])));
  for (const [kind, node] of Object.entries(g)) { placePart(node, 0.022); node.setExtras({ ...node.getExtras(), kind, credit: folder }); }
  // The pack ships no textures: plain painted metal and darker fittings.
  for (const m of doc.getRoot().listMaterials()) {
    m.setExtension('KHR_materials_emissive_strength', null);
    const dark = m.getName() !== 'material_0';
    m.setBaseColorTexture(null).setBaseColorFactor(dark ? [0.14, 0.15, 0.17, 1] : [0.3, 0.31, 0.34, 1]).setMetallicFactor(0.6).setRoughnessFactor(0.55);
  }
  await finish(doc, 'prop-rooftops.glb', { size: 512, ratio: 0.02, error: 0.02, heavy: 1200, joinMeshes: true });
  copyLicense(folder, 'sci-fi-rooftops');
}

const only = process.argv[3]?.split(',');
const jobs = { pawn: buildPawn, truck: buildTruck, drone: buildDrone, aerotrain: buildAerotrain, apartments: buildApartments, buildsnap: buildSnap, city: buildCity, mega: buildMega, roads: buildRoads, dystopia: buildDystopia, cyberblock: buildCyberBlock,
  hongkong: buildHongKong, vehicles: buildVehicles, people: buildPeople, pump: buildPump,
  props: buildProps, billboards: buildBillboards, rooftops: buildRooftops };
for (const k of Object.keys(PROPS)) jobs[`prop:${k}`] = () => buildProp(k);
for (const k of Object.keys(VEHICLES)) jobs[`veh:${k}`] = () => buildVehicle(k);
for (const k of Object.keys(RIGGED)) jobs[`rig:${k}`] = () => buildRigged(k);
for (const [name, job] of Object.entries(jobs)) if (only ? only.includes(name) : !name.includes(':')) await job();
