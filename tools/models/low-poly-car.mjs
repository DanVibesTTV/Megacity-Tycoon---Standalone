// Low-poly street cars: at the board's zoom a car is a few pixels, so each one is rebuilt as a
// lofted hull of 68 triangles (a six-sided cross-section at six stations along its length) that
// wears a small baked texture of the real model, seen from above, both sides, front and back.
// One mesh, one material, one draw call; the lights stay lit through an emissive map.
//
//   const out = await lowPolyCar(doc, { name, length });   // doc: the posed car (gltf-transform)
//   → a new Document: one node `name` holding the hull (extras.lowPoly = true)
//
// The baking is a small software rasteriser (no GPU needed): every source triangle is drawn
// with its texture into each view, nearest surface wins.

import sharp from 'sharp';
import { Document } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import * as THREE from '../../vendor/three/three.module.js';

const IDENT = new THREE.Matrix4().elements;
const AW = 128, AH = 128, SS = 2; // atlas size, supersampling
const SL = 5;                     // hull sections along the car

export async function lowPolyCar(doc, { name = 'Car', length = 0.13, extras = {} } = {}) {
  // ── every source triangle, posed (skins applied), with its material's colour sources ──
  const texCache = new Map();
  async function pixels(tex) {
    if (!tex) return null;
    if (!texCache.has(tex)) {
      const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      texCache.set(tex, { data, w: info.width, h: info.height });
    }
    return texCache.get(tex);
  }
  const tris = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const M = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    const skin = node.getSkin();
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      if (mat?.getAlphaMode() === 'BLEND' && mat.getAlpha() < 0.5) continue;
      const src = { bc: mat?.getBaseColorFactor() ?? [1, 1, 1, 1], bt: await pixels(mat?.getBaseColorTexture()),
        em: mat?.getEmissiveFactor() ?? [0, 0, 0], et: await pixels(mat?.getEmissiveTexture()) };
      const P = prim.getAttribute('POSITION'), UV = prim.getAttribute('TEXCOORD_0');
      const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
      let jm = null;
      if (skin && J && W) {
        const ibm = skin.getInverseBindMatrices();
        jm = skin.listJoints().map((j, k) => new THREE.Matrix4().fromArray(j.getWorldMatrix()).multiply(new THREE.Matrix4().fromArray(ibm ? ibm.getElement(k, []) : IDENT)));
      }
      const at = (i) => {
        const p = new THREE.Vector3().fromArray(P.getElement(i, []));
        if (!jm) return p.applyMatrix4(M);
        const j = J.getElement(i, []), w = W.getElement(i, []), out = new THREE.Vector3();
        for (let k = 0; k < 4; k++) if (w[k]) out.addScaledVector(p.clone().applyMatrix4(jm[j[k]]), w[k]);
        return out;
      };
      const idx = prim.getIndices()?.getArray() ?? [...Array(P.getCount()).keys()];
      for (let f = 0; f < idx.length; f += 3) {
        const i3 = [idx[f], idx[f + 1], idx[f + 2]];
        tris.push({ v: i3.map(at), uv: i3.map((i) => (UV ? UV.getElement(i, []) : [0, 0])), src });
      }
    }
  }
  // centre on x/z, stand on y = 0, `length` long
  {
    const b = new THREE.Box3(); for (const t of tris) for (const v of t.v) b.expandByPoint(v);
    const c = b.getCenter(new THREE.Vector3()), k = length / (b.max.z - b.min.z);
    for (const t of tris) for (const v of t.v) v.set((v.x - c.x) * k, (v.y - b.min.y) * k, (v.z - c.z) * k);
  }
  const box = new THREE.Box3(); for (const t of tris) for (const v of t.v) box.expandByPoint(v);

  // ── the hull: a hexagonal cross-section at each of SL + 1 stations along the car, lofted ──
  const pts = tris.flatMap((t) => t.v);
  const z0 = box.min.z, len = box.max.z - box.min.z;
  const rings = [];
  for (let s = 0; s <= SL; s++) {
    const z = z0 + len * s / SL;
    const near = pts.filter((p) => Math.abs(p.z - z) <= len / SL * (s === 0 || s === SL ? 0.3 : 0.55));
    const y0 = Math.min(...near.map((p) => p.y)), y1 = Math.max(...near.map((p) => p.y));
    const h = y1 - y0, belt = y0 + h * 0.45;
    const wOf = (f) => near.filter(f).reduce((m, p) => Math.max(m, Math.abs(p.x)), 0);
    const wBelt = wOf((p) => p.y <= belt + h * 0.15) || wOf(() => true);
    const wTop = Math.min(wBelt, wOf((p) => p.y >= y1 - h * 0.25)) || wBelt * 0.6;
    const wBot = Math.min(wBelt, wOf((p) => p.y <= y0 + h * 0.15)) || wBelt * 0.8;
    rings.push([[-wBot, y0, z], [wBot, y0, z], [wBelt, belt, z], [wTop, y1, z], [-wTop, y1, z], [-wBelt, belt, z]]);
  }
  const faces = [];
  for (let s = 0; s < SL; s++) for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6, a = rings[s][i], b = rings[s + 1][i], c = rings[s + 1][j], d = rings[s][j];
    faces.push([a, b, c], [a, c, d]);
  }
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]) {
    faces.push([rings[0][a], rings[0][b], rings[0][c]]);
    faces.push([rings[SL][a], rings[SL][c], rings[SL][b]]);
  }

  // ── baked views: the car seen from above, each side, front and back, into one atlas ──
  const wid = box.max.x - box.min.x, hgt = box.max.y - box.min.y;
  // rect: atlas pixels; uv(p) → [0..1, 0..1] across the rect; depth(p): bigger = nearer the viewer
  const VIEWS = {
    top: { rect: [0, 0, 128, 56], u: (p) => (box.max.z - p.z) / len, v: (p) => (p.x - box.min.x) / wid, d: (p) => p.y },
    right: { rect: [0, 56, 128, 32], u: (p) => (box.max.z - p.z) / len, v: (p) => (box.max.y - p.y) / hgt, d: (p) => p.x },
    left: { rect: [0, 88, 128, 32], u: (p) => (box.max.z - p.z) / len, v: (p) => (box.max.y - p.y) / hgt, d: (p) => -p.x },
    front: { rect: [0, 120, 48, 8], u: (p) => (p.x - box.min.x) / wid, v: (p) => (box.max.y - p.y) / hgt, d: (p) => p.z },
    back: { rect: [48, 120, 48, 8], u: (p) => (p.x - box.min.x) / wid, v: (p) => (box.max.y - p.y) / hgt, d: (p) => -p.z },
  };
  const W2 = AW * SS, H2 = AH * SS;
  const albedo = new Float32Array(W2 * H2 * 3), glow = new Float32Array(W2 * H2 * 3), zbuf = new Float32Array(W2 * H2).fill(-Infinity);
  const lin = (c) => Math.pow(c / 255, 2.2);
  const texel = (p, u, v, out) => {
    if (!p) { out[0] = out[1] = out[2] = 1; return; }
    u -= Math.floor(u); v -= Math.floor(v);
    const i = (Math.min(p.h - 1, (v * p.h) | 0) * p.w + Math.min(p.w - 1, (u * p.w) | 0)) * 4;
    out[0] = lin(p.data[i]); out[1] = lin(p.data[i + 1]); out[2] = lin(p.data[i + 2]);
  };
  const tc = [0, 0, 0];
  for (const view of Object.values(VIEWS)) {
    const [rx, ry, rw, rh] = view.rect.map((x) => x * SS);
    for (const t of tris) {
      const q = t.v.map((p) => [rx + view.u(p) * rw, ry + view.v(p) * rh, view.d(p)]);
      const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(area) < 1e-9) continue;
      const xmin = Math.max(rx, Math.floor(Math.min(q[0][0], q[1][0], q[2][0]))), xmax = Math.min(rx + rw - 1, Math.ceil(Math.max(q[0][0], q[1][0], q[2][0])));
      const ymin = Math.max(ry, Math.floor(Math.min(q[0][1], q[1][1], q[2][1]))), ymax = Math.min(ry + rh - 1, Math.ceil(Math.max(q[0][1], q[1][1], q[2][1])));
      for (let y = ymin; y <= ymax; y++) for (let x = xmin; x <= xmax; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((q[1][0] - px) * (q[2][1] - py) - (q[2][0] - px) * (q[1][1] - py)) / area;
        const w1 = ((q[2][0] - px) * (q[0][1] - py) - (q[0][0] - px) * (q[2][1] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = w0 * q[0][2] + w1 * q[1][2] + w2 * q[2][2], k = y * W2 + x;
        if (d <= zbuf[k]) continue;
        zbuf[k] = d;
        const u = w0 * t.uv[0][0] + w1 * t.uv[1][0] + w2 * t.uv[2][0], v = w0 * t.uv[0][1] + w1 * t.uv[1][1] + w2 * t.uv[2][1];
        const s = t.src;
        texel(s.bt, u, v, tc);
        for (let c = 0; c < 3; c++) albedo[k * 3 + c] = s.bc[c] * tc[c];
        if (s.em[0] + s.em[1] + s.em[2] > 0) { texel(s.et, u, v, tc); for (let c = 0; c < 3; c++) glow[k * 3 + c] = s.em[c] * tc[c]; }
        else for (let c = 0; c < 3; c++) glow[k * 3 + c] = 0;
      }
    }
  }
  // empty texels take their nearest filled neighbour's colour (no dark fringes on the hull)
  {
    let filled = new Uint8Array(W2 * H2); for (let k = 0; k < filled.length; k++) filled[k] = zbuf[k] > -Infinity ? 1 : 0;
    for (let pass = 0; pass < 24; pass++) {
      const next = filled.slice(); let any = false;
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
        const k = y * W2 + x; if (filled[k]) continue;
        let n = 0; const a = [0, 0, 0], g = [0, 0, 0];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W2 || Y >= H2) continue;
          const j = Y * W2 + X; if (!filled[j]) continue;
          n++; for (let c = 0; c < 3; c++) { a[c] += albedo[j * 3 + c]; g[c] += glow[j * 3 + c]; }
        }
        if (!n) continue;
        for (let c = 0; c < 3; c++) { albedo[k * 3 + c] = a[c] / n; glow[k * 3 + c] = g[c] / n; }
        next[k] = 1; any = true;
      }
      filled = next; if (!any) break;
    }
  }
  const toWebp = async (buf) => {
    const out = Buffer.alloc(W2 * H2 * 3);
    for (let k = 0; k < out.length; k++) out[k] = Math.round(255 * Math.pow(Math.min(1, Math.max(0, buf[k])), 1 / 2.2));
    return sharp(out, { raw: { width: W2, height: H2, channels: 3 } }).resize(AW, AH).webp({ quality: 90 }).toBuffer();
  };
  const albedoImg = await toWebp(albedo), glowImg = await toWebp(glow);
  const hasGlow = glow.some((x) => x > 0.02);

  // ── hull faces get the view that looks at them most squarely ──
  const pos = [], uvs = [], nrm = [];
  for (const f of faces) {
    const [a, b, c] = f.map((p) => new THREE.Vector3(...p));
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const view = ay >= ax && ay >= az ? VIEWS.top : ax >= az ? (n.x > 0 ? VIEWS.right : VIEWS.left) : (n.z > 0 ? VIEWS.front : VIEWS.back);
    const [rx, ry, rw, rh] = view.rect;
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z);
      // half a texel in from the rect's edge, so filtering doesn't bleed in the next view
      const u = Math.min(1, Math.max(0, view.u(p))), v = Math.min(1, Math.max(0, view.v(p)));
      uvs.push((rx + 0.5 + u * (rw - 1)) / AW, (ry + 0.5 + v * (rh - 1)) / AH);
    }
  }
  const d = new Document(); const buf = d.createBuffer();
  d.createExtension(EXTTextureWebP).setRequired(true);
  const mat = d.createMaterial(`${name}Body`).setRoughnessFactor(0.5).setMetallicFactor(0.2)
    .setBaseColorTexture(d.createTexture('albedo').setImage(albedoImg).setMimeType('image/webp'));
  if (hasGlow) mat.setEmissiveFactor([1, 1, 1]).setEmissiveTexture(d.createTexture('glow').setImage(glowImg).setMimeType('image/webp'));
  const prim = d.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf))
    .setAttribute('NORMAL', d.createAccessor().setType('VEC3').setArray(new Float32Array(nrm)).setBuffer(buf))
    .setAttribute('TEXCOORD_0', d.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buf));
  d.createScene().addChild(d.createNode(name).setMesh(d.createMesh(name).addPrimitive(prim)).setExtras({ ...extras, kind: name, lowPoly: true }));
  return d;
}
