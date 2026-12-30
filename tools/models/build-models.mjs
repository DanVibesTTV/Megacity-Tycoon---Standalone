// Builds the game's 3D models (assets/models/*.glb) from their sources in models-src/:
//
//   npm run models                          # all of them
//   npm run models -- plaza,cars            # only these jobs (JOBS below)
//
// Every model is made for this game: one .glb per model in models-src/<folder>/, at board scale (made by
// the generate scripts next to them), checked against model-spec.mjs here. The build puts models that
// are loaded together in one file with one copy of each material, and welds and prunes them. Materials
// named PLAYER_GLOW get their colour from the game, per player.
// Plain glTF 2.0, no Draco/Meshopt, so another engine (Godot) can import the same files.
// Who made what: assets/models/CREDITS.md.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, getBounds, join, transformMesh, mergeDocuments } from '@gltf-transform/functions';
import * as THREE from '../../vendor/three/three.module.js';
import { sourceFiles, checkModel } from './model-spec.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../assets/models');
fs.mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// ── helpers ──

// Every node under the scene, parents first.
function walk(scene) {
  const out = [];
  const visit = (n) => { out.push(n); n.listChildren().forEach(visit); };
  scene.listChildren().forEach(visit);
  return out;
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

async function finish(doc, file, { joinMeshes = false } = {}) {
  const steps = [dedup(), prune({ keepAttributes: true }), resample(), weld()]; // (keepAttributes: the billboards' texture coordinates)
  if (joinMeshes) steps.push(join({ keepNamed: false }), prune({ keepAttributes: true }));
  await doc.transform(...steps);
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(path.join(OUT, file), bytes);
  console.log(`${file}: ${(bytes.length / 1024).toFixed(0)} KB`);
}

// ── the models in models-src/<folder>/ ──
// pick: which of the folder's models go in this file (all of them when left out). The geometry is taken as
// it is.
async function buildSources(folder, out, pick = /./) {
  const doc = new Document();
  doc.createBuffer();
  const target = doc.createScene(folder);
  doc.getRoot().setDefaultScene(target);
  for (const { name, file } of sourceFiles(folder)) {
    if (!pick.test(name)) continue;
    const src = await io.read(file);
    const problems = checkModel(name, src);
    if (problems.length) throw new Error(`${name}: ${problems.join('; ')}`);
    const scenes = new Set(doc.getRoot().listScenes());
    mergeDocuments(doc, src);
    for (const sc of doc.getRoot().listScenes()) {
      if (scenes.has(sc)) continue;
      for (const n of sc.listChildren()) { sc.removeChild(n); target.addChild(n); }
      sc.dispose();
    }
  }
  const [buffer, ...others] = doc.getRoot().listBuffers();
  for (const a of doc.getRoot().listAccessors()) a.setBuffer(buffer);
  for (const b of others) b.dispose();
  for (const m of doc.getRoot().listMaterials()) if (m.getName() === 'PLAYER_GLOW') m.setExtras({ playerGlow: true });
  for (const m of doc.getRoot().listMaterials()) if (m.getName() === 'TRACK_LIGHT') m.setExtras({ trackLight: true });
  // the game stretches the beam from its length to the board's sides (1.255 × 6 per side)
  for (const n of target.listChildren()) if (n.getName() === 'TrackBeam') n.setExtras({ ...n.getExtras(), length: 1.255 });
  await finish(doc, out); // (its dedup step leaves one copy of each material)
}

// ── DanVibesTTV's own apartments ──
// The buildings he made in Blender (models-src/apartments/, at board scale, so nothing is scaled). The
// game shows the reworked ones (models-src/apartments-new/); the job apartments-blender puts his back: four
// whole buildings, one per level (AptStage1–4), and the floors and roof that can be stacked on them
// (AptFloor1–3, AptRoof). Each part stands on y = 0, centred on x/z,
// its door facing +Z; extras.height is how tall it is.
const APT_SRC = path.resolve(here, '../../models-src/apartments');
const APT_PARTS = {
  AptStage1: 'megacity-apt1', AptStage2: 'megacity-apt2', AptStage3: 'megacity-apt3', AptStage4: 'megacity-apt_module_4',
  AptFloor1: 'megacity-apt_module_1', AptFloor2: 'megacity-apt_module_2', AptFloor3: 'megacity-apt_module_3', AptRoof: 'megacity-apt_module_roof',
};
async function buildBlenderApartments() {
  const doc = new Document();
  doc.createBuffer();
  const target = doc.createScene('apartments');
  doc.getRoot().setDefaultScene(target);
  for (const [name, file] of Object.entries(APT_PARTS)) {
    const src = await io.read(path.join(APT_SRC, `${file}.glb`));
    const scenes = new Set(doc.getRoot().listScenes());
    mergeDocuments(doc, src);
    const group = doc.createNode(name);
    for (const sc of doc.getRoot().listScenes()) {
      if (scenes.has(sc)) continue;
      for (const n of sc.listChildren()) { sc.removeChild(n); group.addChild(n); }
      sc.dispose();
    }
    target.addChild(group);
  }
  for (const b of doc.getRoot().listBuffers().slice(1)) b.dispose();
  for (const a of doc.getRoot().listAccessors()) a.setBuffer(doc.getRoot().listBuffers()[0]);
  bakeTransforms(doc);
  for (const group of target.listChildren()) {
    const box = boundsOf([group]);
    const c = box.getCenter(new THREE.Vector3());
    shift(group, -c.x, -box.min.y, -c.z);
    group.setExtras({ height: +(box.max.y - box.min.y).toFixed(4) });
  }
  // One copy of each material (Blender suffixes .001 …); glass without transmission, which costs
  // three.js a second render of the scene every frame.
  const byName = new Map();
  for (const m of doc.getRoot().listMaterials()) {
    const key = m.getName().replace(/\.\d+$/, '');
    const keep = byName.get(key);
    if (keep) {
      for (const prim of doc.getRoot().listMeshes().flatMap((x) => x.listPrimitives())) if (prim.getMaterial() === m) prim.setMaterial(keep);
      m.dispose();
      continue;
    }
    byName.set(key, m.setName(key));
    if (m.getExtension('KHR_materials_transmission')) m.setBaseColorFactor([0.3, 0.4, 0.5, 1]).setRoughnessFactor(0.15).setMetallicFactor(0.4);
    for (const ext of ['KHR_materials_transmission', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_emissive_strength', 'KHR_materials_volume']) m.setExtension(ext, null);
    if (key === 'PLAYER_GLOW') m.setEmissiveFactor([1, 1, 1]).setExtras({ playerGlow: true, strength: 1.4 });
  }
  if (!byName.has('PLAYER_GLOW')) throw new Error('apartments: no PLAYER_GLOW material');
  const dropped = ['KHR_materials_transmission', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_emissive_strength', 'KHR_materials_volume'];
  for (const e of doc.getRoot().listExtensionsUsed()) if (dropped.includes(e.extensionName)) e.dispose();
  await finish(doc, 'apartments.glb', { joinMeshes: true });
}

// job → the files it writes: [folder in models-src, file, which models]
const JOBS = {
  characters: [['characters', 'pawn-bot.glb', /^Pawn$/], ['characters', 'drone.glb', /^Drone$/]],
  apartments: [['apartments-new', 'apartments.glb']],
  plaza: [['plaza', 'city-plaza.glb']],
  megastructure: [['megastructure', 'city-megastructure.glb']],
  streets: [['streets', 'city-streets.glb']],
  commercial: [['commercial', 'commercial.glb']],
  monorail: [['monorail', 'monorail.glb']],
  street: [['street', 'prop-streetlight.glb', /^StreetLight$/], ['street', 'prop-pathlight.glb', /^PathLight$/],
    ['street', 'cargo-truck.glb', /^Truck$/], ['street', 'veh-walker.glb', /^Walker$/]],
  cars: [['life', 'veh-cars.glb', /^Car\d$/]],
  signs: [['life', 'prop-billboards.glb', /^(Billboard|Poster)\d$/], ['life', 'prop-trafficlight.glb', /^TrafficLight$/]],
  sets: [['life', 'set-turret.glb', /^Turret$/], ['life', 'set-lift.glb', /^Lift$/], ['life', 'set-holobot.glb', /^HoloBot$/]],
};

const wanted = process.argv[2]?.split(',') ?? Object.keys(JOBS);
for (const job of wanted) {
  if (job === 'apartments-blender') await buildBlenderApartments();
  else if (JOBS[job]) for (const args of JOBS[job]) await buildSources(...args);
  else { console.error(`No job "${job}". Jobs: ${Object.keys(JOBS).join(', ')}, apartments-blender`); process.exitCode = 1; }
}
