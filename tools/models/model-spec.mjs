// What the original city models (models-src/plaza/, models-src/commercial/) must meet to work in
// the game: names, sizes, budgets, materials. The build (build-models.mjs) refuses a model that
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
  HK1: { size: [0.73, 0.96, 0.8], tris: 2500 },
  HK4: { size: [0.66, 0.94, 0.64], tris: 2500 },
  HK5: { size: [0.59, 0.95, 0.71], tris: 2500 },
  HK6: { size: [0.63, 0.96, 0.72], tris: 2500 },
  CityMega: { size: [2.3, 1.14, 2.28], tris: 8000, big: true },
  CityCyberpunk: { size: [1.7, 1.17, 0.9], tris: 6000, big: true },
  CityDystopia: { size: [1.45, 1.18, 2.2], tris: 6000, big: true },
};
const KIT_TRIS = { ground: 150, wall: 120, corner: 60, roof: 20, trim: 40, top: 200 };
const COMMERCIAL = /^Com(Food|Cyber|Data|Transit)([12])$/;

// The rules for a model by its name, or null for a name the game doesn't know.
export function specFor(name) {
  if (LANDMARKS[name]) return { ...LANDMARKS[name], folder: 'plaza', extras: { kind: name } };
  const role = name.match(/^Kit_([a-z]+)_\d+$/)?.[1];
  if (KIT_TRIS[role]) return { tris: KIT_TRIS[role], folder: 'plaza', kit: true, extras: { role, cell: 0.24 } };
  const level = name.match(COMMERCIAL)?.[2];
  if (level) return { size: [0.5, level === '1' ? 0.4 : 0.6, 0.5], tris: level === '1' ? 1500 : 2000, folder: 'commercial', extras: { kind: name } };
  return null;
}

export const sourceFiles = (folder) => fs.readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith('.glb')).sort()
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
  if (root.listAnimations().length) out.push('has animations');
  if (root.listExtensionsUsed().length) out.push(`uses extensions: ${root.listExtensionsUsed().map((e) => e.extensionName).join(', ')}`);
  const perMaterial = new Map();
  let total = 0;
  node.traverse((n) => {
    if (n.getMatrix().some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)) out.push(`transform not applied on ${n.getName()}`);
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      if (!p.getIndices() || !p.getAttribute('NORMAL')) { out.push('every mesh needs indices and normals'); continue; }
      const t = p.getIndices().getCount() / 3;
      const m = p.getMaterial()?.getName() ?? '(none)';
      perMaterial.set(m, (perMaterial.get(m) ?? 0) + t);
      total += t;
    }
  });
  if (total > spec.tris) out.push(`${total} triangles, at most ${spec.tris}`);
  if (perMaterial.size > MAX_MATERIALS) out.push(`${perMaterial.size} materials, at most ${MAX_MATERIALS}`);
  if (!spec.big) for (const [m, t] of perMaterial) if (t >= MAX_MESH) out.push(`${t} triangles in ${m}, keep it under ${MAX_MESH}`);
  const glow = root.listMaterials().find((m) => m.getName() === 'PLAYER_GLOW');
  if (!spec.kit && !glow) out.push('no PLAYER_GLOW material');
  if (glow && glow.getEmissiveFactor().some((v) => v !== 1)) out.push('PLAYER_GLOW needs white emission');
  const { min, max } = getBounds(node);
  const eps = 0.002;
  if (spec.size) {
    max.forEach((v, i) => { if (v - min[i] > spec.size[i] + eps) out.push(`${(v - min[i]).toFixed(3)} along ${'xyz'[i]}, at most ${spec.size[i]}`); });
    if (Math.abs(min[1]) > eps) out.push('must stand on y = 0');
    for (const i of [0, 2]) if (Math.abs(min[i] + max[i]) > 2 * eps) out.push(`not centred on ${'xyz'[i]}`);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  for (const folder of ['plaza', 'commercial']) for (const { name, file } of sourceFiles(folder)) {
    const problems = checkModel(name, await io.read(file));
    if (specFor(name) && specFor(name).folder !== folder) problems.push(`belongs in models-src/${specFor(name).folder}/`);
    console.log(problems.length ? `✗ ${name}: ${problems.join('; ')}` : `✓ ${name}`);
    if (problems.length) process.exitCode = 1;
  }
}
