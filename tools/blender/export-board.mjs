// Exports the 3D board as .glb files for Blender, so new models can be built at game scale:
//   node tools/blender/export-board.mjs [out folder]       (default: dist/blender)
//
// Writes megacity-board.glb (a new game: board, networks, the first city lot, pawns, dice) and
// megacity-board-late-game.glb (every property owned: the whole plaza city), plus camera.json
// with the in-game camera. Each .glb holds that camera as "GameCamera". See docs/blender.md.
//
// Textures are then shrunk for a smaller download: at most 1024 px (the board's own texture keeps
// its full size), JPEG wherever no transparency is needed.
//
// Needs npm install (gltf-transform, sharp) and Playwright with Chromium (npm i -D playwright && npx playwright install chromium). The
// game runs in a hidden browser at 1920×1080; the scene is saved with three.js' GLTFExporter.
// Text labels (sprites) and lights are left out; instanced props become ordinary meshes.

import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, listTextureSlots } from '@gltf-transform/functions';
import sharp from 'sharp';
import { Match, SEATS } from '../../src/local/match.js';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const OUT = resolve(process.argv[2] ?? join(ROOT, 'dist', 'blender'));
const PORT = 8790;
const W = 1920, H = 1080;

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  console.error('Playwright is needed: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

// A saved game with every property owned and the human player to move: the full plaza city.
function lateGameSave() {
  for (let seed = 1; seed < 500; seed++) {
    const players = SEATS.slice(0, 4).map((s, k) => ({ name: k ? `Bot ${k}` : 'You', bot: k > 0, seat: s.id }));
    const m = Match.create({ players, modeId: 'full', seed });
    for (let n = 0; m.decision() && n < 20000 && !m.state.players[0].out; n++) {
      const owned = m.state.owner.filter((o) => o >= 0).length;
      if (owned >= 32 && m.controllerOf() === 'human') return { manual: { ...m.save(), savedAt: Date.now() } };
      m.choose(m.autoChoice());
    }
  }
  throw new Error('no late-game save found');
}

// Runs in the page: names the scene's top-level parts, then exports it (with the camera).
async function exportScene() {
  const THREE = await import('three');
  const { GLTFExporter } = await import('/vendor/three/addons/exporters/GLTFExporter.js');
  const st = window.megacity.stage;
  const { scene, camera } = st;
  const undo = [];
  const set = (obj, key, value) => { const old = obj[key]; obj[key] = value; undo.push(() => { obj[key] = old; }); };

  // Names Blender shows in the outliner.
  const has = (o, test) => o.children.some(test);
  let pawn = 0, die = 0;
  const NAMED = { citySkyline: 'CitySkyline', cityLife: 'CityLife', commercial: 'CommercialBuildings', instancedProps: 'StreetProps' };
  for (const o of scene.children) {
    if (NAMED[o.name]) set(o, 'name', NAMED[o.name]);
    else if (o.name) continue;
    else if (has(o, (k) => k.geometry?.type === 'ExtrudeGeometry')) {
      set(o, 'name', 'Board');
      const slab = o.children.find((k) => k.geometry?.type === 'ExtrudeGeometry');
      set(slab, 'name', 'BoardSlab');
      set(slab.material, 'name', 'BoardSlab'); // its texture keeps full size (see shrink)
      const panel = o.children.find((k) => k.geometry?.type === 'PlaneGeometry');
      if (panel) { set(panel, 'name', 'CentrePanel'); set(panel.material, 'name', 'BoardCentrePanel'); }
    } else if (has(o, (k) => k.geometry?.type === 'TubeGeometry')) set(o, 'visible', false); // turn light sweep (an effect)
    else if (has(o, (k) => k.geometry?.type === 'TorusGeometry')) set(o, 'name', `Pawn_${++pawn}`);
    else if (has(o, (k) => k.geometry?.type === 'BoxGeometry')) set(o, 'name', `Die_${++die}`);
    else if (o.isGroup) set(o, 'name', 'Networks');
  }

  // Lights and text labels stay out of Blender.
  scene.traverse((o) => { if ((o.isLight || o.isSprite) && o.visible) set(o, 'visible', false); });

  // Shader materials (billboard screens) can't be saved: a plain one with their picture instead.
  scene.traverse((o) => {
    if (!o.material?.isShaderMaterial) return;
    const u = o.material.uniforms ?? {};
    const img = u.uTex?.value?.image;
    const map = img && !(img instanceof HTMLVideoElement) && img.width ? u.uTex.value : null;
    set(o, 'material', new THREE.MeshBasicMaterial({ map, color: u.uTint?.value ?? '#ffffff', name: 'Screen' }));
  });

  // Instanced props → one plain mesh per copy (shared geometry), which every Blender imports.
  const instanced = [];
  scene.traverse((o) => { if (o.isInstancedMesh && o.visible) instanced.push(o); });
  for (const im of instanced) {
    const g = new THREE.Group();
    g.name = `${im.name || 'Props'}`;
    g.position.copy(im.position); g.quaternion.copy(im.quaternion); g.scale.copy(im.scale);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4);
      if (Math.abs(m4.determinant()) < 1e-12) continue; // an unused slot, scaled to nothing
      let mat = Array.isArray(im.material) ? im.material[0] : im.material;
      if (im.instanceColor) { const c = new THREE.Color(); im.getColorAt(i, c); mat = mat.clone(); mat.color?.multiply(c); }
      const m = new THREE.Mesh(im.geometry, mat);
      m.name = `${g.name}_${i}`;
      m4.decompose(m.position, m.quaternion, m.scale);
      g.add(m);
    }
    im.parent.add(g);
    set(im, 'visible', false);
    undo.push(() => im.parent.remove(g));
  }

  // userData would end up in the file as glTF extras (some of it is large game data).
  const seen = new Set();
  scene.traverse((o) => {
    for (const x of [o, o.geometry, ...[o.material].flat()]) {
      if (x && !seen.has(x) && x.userData && Object.keys(x.userData).length) { seen.add(x); set(x, 'userData', {}); }
    }
  });

  const cam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
  cam.name = 'GameCamera';
  cam.position.copy(camera.position);
  cam.quaternion.copy(camera.quaternion);
  scene.add(cam);
  undo.push(() => scene.remove(cam));
  scene.updateMatrixWorld(true);

  try {
    const glb = new Uint8Array(await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 }));
    let s = '';
    for (let i = 0; i < glb.length; i += 0x8000) s += String.fromCharCode(...glb.subarray(i, i + 0x8000));
    return {
      glb: btoa(s),
      camera: {
        position: camera.position.toArray(), target: st.target.toArray(), verticalFov: camera.fov,
        near: camera.near, far: camera.far, stage: [st.width, st.height],
      },
    };
  } finally {
    undo.reverse().forEach((f) => f());
  }
}

// Shared copies merged, model textures at most 1024 px and JPEG where alpha isn't used.
async function shrink(glb) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.readBinary(glb);
  await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }));
  for (const tex of doc.getRoot().listTextures()) {
    const mats = tex.listParents().filter((p) => p.propertyType === 'Material');
    if (mats.some((m) => m.getName().startsWith('Board'))) continue;
    const slots = listTextureSlots(tex);
    const alpha = slots.some((s) => !/^(baseColor|emissive|normal|occlusion|metallicRoughness)Texture$/.test(s))
      || (slots.includes('baseColorTexture') && mats.some((m) => m.getAlphaMode() !== 'OPAQUE'));
    let img = sharp(tex.getImage()).resize(1024, 1024, { fit: 'inside', withoutEnlargement: true });
    img = alpha ? img.png() : img.flatten().jpeg({ quality: 85 });
    tex.setImage(new Uint8Array(await img.toBuffer())).setMimeType(alpha ? 'image/png' : 'image/jpeg');
    tex.setURI('');
  }
  return io.writeBinary(doc);
}

async function capture(browser, phase) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  if (phase === 'late') {
    await page.addInitScript((s) => localStorage.setItem('megacity.saves.v1', s), JSON.stringify(lateGameSave()));
  }
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForSelector('#menu .start');
  await page.click(phase === 'late' ? '#menu .save-row[data-slot="manual"]' : '#menu .start');
  await page.waitForFunction(() => window.megacity?.match && window.megacity.waiting, null, { timeout: 180000 });
  await page.waitForTimeout(6000); // let the pawns and the city settle
  const res = await page.evaluate(exportScene);
  await page.close();
  return res;
}

const server = spawn(process.execPath, [join(ROOT, 'tools', 'serve.mjs'), String(PORT)], { stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 800));
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  let camera;
  for (const [phase, file] of [['start', 'megacity-board.glb'], ['late', 'megacity-board-late-game.glb']]) {
    const res = await capture(browser, phase);
    const glb = await shrink(new Uint8Array(Buffer.from(res.glb, 'base64')));
    writeFileSync(join(OUT, file), glb);
    camera = res.camera;
    console.log(`${file}: ${(glb.length / 1e6).toFixed(1)} MB`);
  }
  await browser.close();
  writeFileSync(join(OUT, 'camera.json'), `${JSON.stringify(camera, null, 2)}\n`);
  console.log(`Written to ${OUT}`);
} finally {
  server.kill();
}
