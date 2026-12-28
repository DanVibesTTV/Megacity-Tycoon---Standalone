// The plaza streets drawn from the street plan alone (street-net.js): a dark ribbon along every
// centre line with a light kerb, junctions rounded off, and a dashed centre line. It stands in for
// the street model (models.streets) where there is none.

import * as THREE from 'three';
import { theStreets } from './street-net.js';

const KERB = 0.018, LINE = 0.018;   // widths
const LAYER = 0.003;                // height between the layers: no flicker
const STEP = 0.05;

export function streetMesh() {
  const { nodes, streets } = theStreets();
  // Flat triangles, facing up.
  const layer = (build) => {
    const pos = [];
    const tri = (...pts) => pts.forEach((p) => pos.push(p.x, p.y, p.z));
    build(tri);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => +(i % 3 === 1)), 3));
    return geo;
  };
  const strip = (tri, s, a, b, h, y) => {
    const n = Math.max(1, Math.ceil((b - a) / STEP));
    const edge = (i, side) => { const p = s.on(a + (b - a) * i / n); return { x: p.x - p.dz * side * h, y: p.y + y, z: p.z + p.dx * side * h }; };
    for (let i = 0; i < n; i++) {
      const [l0, r0, l1, r1] = [edge(i, -1), edge(i, 1), edge(i + 1, -1), edge(i + 1, 1)];
      tri(l0, r0, l1);
      tri(r0, r1, l1);
    }
  };
  // Every street from node to node, and a disc on every node that isn't a portal.
  const surface = (inset, y) => layer((tri) => {
    for (const s of streets) strip(tri, s, 0, s.len, s.width / 2 - inset, y);
    for (const n of nodes) {
      if (n.portal) continue;
      const r = Math.min(...n.ends.map((e) => streets[e.street].width)) / 2 - inset, at = (k) => ({ x: n.x + r * Math.cos(k * Math.PI / 12), y: n.y + y, z: n.z - r * Math.sin(k * Math.PI / 12) });
      for (let k = 0; k < 24; k++) tri({ x: n.x, y: n.y + y, z: n.z }, at(k), at(k + 1));
    }
  });
  const dashes = layer((tri) => {
    for (const s of streets) {
      const a = s.cut[0] + 0.05, b = s.len - s.cut[1] - 0.05, n = Math.max(1, Math.round((b - a) / 0.2));
      for (let i = 0; i < n; i++) strip(tri, s, a + (i + 0.25) * (b - a) / n, a + (i + 0.75) * (b - a) / n, LINE / 2, 0);
    }
  });
  const group = new THREE.Group();
  const add = (geo, color) => group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.1 })));
  add(surface(0, -2 * LAYER), '#4d4a66');
  add(surface(KERB, -LAYER), '#1c1a28');
  add(dashes, '#a9a4bd');
  return group;
}
