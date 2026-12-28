// Neon City plaza and commercial model source. Run from the repo with Node 22+ after npm install.
// All dimensions are final board units. No imported meshes, textures, or runtime changes.
import { Document, NodeIO } from '@gltf-transform/core';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';

const palette = {
  Obsidian: 0x15142b, Glazing: 0x302d55, Alloy: 0x555a7d, Ceramic: 0xa2abcb, PLAYER_GLOW: 0x0b0c1a,
};
const [ink, glass, steel, rim, glow] = Object.keys(palette);
const linear = (hex) => [16, 8, 0].map(shift => {
  const u = ((hex >> shift) & 255) / 255;
  return u < 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
});

// Emit flat-shaded indexed faces directly into one primitive per material.
function sculpt(turn = false) {
  const parts = new Map();
  function face(material, vertices) {
    if (!parts.has(material)) parts.set(material, { pos: [], normals: [], indices: [] });
    const { pos, normals, indices } = parts.get(material);
    const start = pos.length / 3;
    // The game turns CityTower +90 degrees, so bake -90 here.
    const points = turn ? vertices.map(([x, y, z]) => [-z, y, x]) : vertices;
    const [a, b, c] = points;
    const [u, v, w] = b.map((n, i) => n - a[i]);
    const [x, y, z] = c.map((n, i) => n - a[i]);
    const n = [v*z - w*y, w*x - u*z, u*y - v*x];
    const length = Math.hypot(...n);
    assert.ok(length > 1e-10);
    for (const p of points) {
      pos.push(...p);
      normals.push(...n.map(d => d / length));
    }
    for (let i = 2; i < points.length; i++) indices.push(start, start + i - 1, start + i);
  }

  function solid(m, x, y, z, outline, h, taper = 1) {
    const bottom = outline.map(([u, v]) => [x + u, y, z + v]);
    const top = outline.map(([u, v]) => [x + u*taper, y + h, z + v*taper]);
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length;
      face(m, [bottom[i], bottom[j], top[j], top[i]]);
    }
    face(m, top);
    face(m, bottom.reverse());
  }
  // X and Z locate the centre, Y the base.
  function box(m, x, y, z, width, height, depth, cut = 0, taper = 1) {
    const a = width/2, b = depth/2, k = Math.min(cut, a*0.9, b*0.9);
    const outline = k ? [[-a,k-b],[-a,b-k],[k-a,b],[a-k,b],[a,b-k],[a,k-b],[a-k,-b],[k-a,-b]]
      : [[-a,-b],[-a,b],[a,b],[a,-b]];
    solid(m, x, y, z, outline, height, taper);
  }
  function drum(m, x, y, z, radius, height, taper = 1) {
    const outline = Array.from({ length: 8 }, (_, i) => {
      const a = (i + 0.5) * Math.PI / 4;
      return [Math.sin(a) * radius, Math.cos(a) * radius];
    });
    solid(m, x, y, z, outline, height, taper);
  }
  return { box, drum, face, parts };
}

// The tall and short towers share an illuminated skybridge and staggered crown bands.
// Keep a broad, flat roof on the taller tower for the game's emote billboard.
function cityTower({ box }) {
  box(ink, 0, 0, 0, 0.95, 0.07, 0.66, 0.075);
  box(steel, 0, 0.07, 0, 0.91, 0.092, 0.61, 0.068, 0.91);
  for (const side of [-1, 1]) {
    const x = side*0.255, h = side < 0 ? 1.34 : 1.62;
    box(glass, x, 0.162, 0, 0.364, h-0.284, 0.49, 0.055);
    box(steel, x + side*0.152, 0.162, 0, 0.088, h-0.265, 0.523, 0.03);
    box(glow, x + side*0.152, 0.18, 0.268, 0.052, h-0.291, 0.026);
    const rows = side < 0 ? 6 : 8;
    for (let i = 0; i < rows; i++) {
      const y = 0.245 + 0.147*i;
      box(ink, x, y, 0.244, 0.225, 0.093, 0.024);
      box(i % 3 === 1 ? glow : steel, x - side*0.046, y+0.02, 0.261, 0.093, 0.052, 0.017);
      box(i % 3 === 2 ? rim : steel, x + side*0.055, y+0.02, 0.261, 0.065, 0.052, 0.017);
    }
    box(glow, x, h-0.122, 0, 0.397, 0.051, 0.535, 0.067);
    box(rim, x, h-0.071, 0, 0.414, 0.032, 0.556, 0.068, 0.94);
    box(ink, x, h-0.039, 0, 0.336, 0.039, 0.47, 0.042);
    box(glow, x, h-0.048, 0.245, 0.24, 0.046, 0.052);
  }
  box(steel, 0, 0.905, -0.035, 0.18, 0.13, 0.3);
  box(glow, 0, 1.035, -0.035, 0.18, 0.043, 0.145);
}

// A 0.24 cell, origin in the centre. Projecting canopies and sills face local +Z.
function frontage({ box }, ground) {
  box(glass, 0, -0.12, 0.10, 0.24, 0.24, 0.04);
  if (ground) {
    box(ink, 0, -0.12, 0.13, 0.125, 0.168, 0.03);
    for (const x of [-0.081, 0.081]) box(steel, x, -0.12, 0.135, 0.042, 0.18, 0.05);
    box(glow, 0, 0.045, 0.152, 0.20, 0.046, 0.088);
    box(steel, 0, 0.091, 0.141, 0.22, 0.029, 0.076);
  } else {
    box(ink, 0, -0.051, 0.127, 0.20, 0.107, 0.026);
    box(glow, -0.043, -0.023, 0.144, 0.077, 0.052, 0.024);
    box(steel, 0.045, -0.023, 0.144, 0.069, 0.052, 0.024);
    box(steel, 0, -0.096, 0.136, 0.24, 0.045, 0.063);
  }
}

// Alternate frontages use the same +Z wall and sill datum as the first two samples.
// Hide backs against the cell. This saves triangles when many floors are merged.
function facade({ face }) {
  function panel(m, x, y, z, width, height) {
    const l = x - width/2, r = x + width/2;
    face(m, [[l,y,z], [r,y,z], [r,y+height,z], [l,y+height,z]]);
  }
  panel(glass, 0, -0.12, 0.12, 0.24, 0.24);
  return panel;
}

function shop(b, variant) {
  const panel = facade(b);
  const { box } = b;
  // The door is recessed between the original corner sill blocks.
  if (variant === 2) {
    // Broad loading door with a luminous lintel and two dark shutters.
    box(ink, 0, -0.12, 0.134, 0.206, 0.174, 0.028);
    for (const x of [-0.043, 0.043]) panel(steel, x, -0.12, 0.15, 0.07, 0.14);
    box(glow, 0, 0.042, 0.146, 0.134, 0.048, 0.052);
    box(steel, 0, 0.09, 0.143, 0.228, 0.03, 0.046);
  } else if (variant === 3) {
    // Asymmetric lobby with a vertical sign beside a clipped canopy.
    box(ink, -0.034, -0.12, 0.135, 0.132, 0.18, 0.03);
    box(steel, 0.072, -0.12, 0.137, 0.066, 0.20, 0.034);
    box(glow, 0.072, -0.035, 0.159, 0.046, 0.118, 0.022);
    box(rim, -0.033, 0.057, 0.153, 0.164, 0.046, 0.078, 0.026, 0.86);
  } else {
    // Twin display windows and a dark central entrance under one visor.
    box(ink, 0, -0.12, 0.136, 0.217, 0.162, 0.032);
    for (const x of [-0.072, 0.072]) panel(glow, x, -0.047, 0.154, 0.047, 0.069);
    box(steel, 0, 0.042, 0.151, 0.225, 0.066, 0.078, 0.02, 0.86);
  }
}

// Local coordinates for the window panes, from left to right. Walls 3 and 6
// are unlit to break up the repeating window pattern.
const windows = {
  2: [[steel, -0.045, 0.069], [glow, 0.043, 0.077]],
  3: [[steel, -0.043, 0.077], [steel, 0.045, 0.069]],
  4: [[glow, 0, 0.105]],
  5: [[glow, -0.064, 0.045], [steel, 0.031, 0.092]],
  6: [[rim, -0.061, 0.045], [steel, 0.035, 0.088]],
};

function wall(b, variant) {
  const panel = facade(b);
  const { face } = b;
  // Raised bay. The sill below closes the bottom of the window recess.
  panel(ink, 0, -0.051, 0.14, 0.20, 0.107);
  face(ink, [[-0.10,0.056,0.12], [-0.10,0.056,0.14], [0.10,0.056,0.14], [0.10,0.056,0.12]]);
  for (const x of [-0.1, 0.1]) {
    const side = [[x,-0.051,0.14], [x,-0.051,0.12], [x,0.056,0.12], [x,0.056,0.14]];
    face(ink, x < 0 ? side.reverse() : side);
  }
  for (const [m, x, width] of windows[variant]) {
    panel(m, x, variant === 5 ? -0.01 : -0.023, 0.143, width, 0.052);
  }
  // The adjacent sill or the corner closes each end.
  panel(steel, 0, -0.096, 0.168, 0.24, 0.045);
  face(steel, [[-0.12,-0.051,0.12], [-0.12,-0.051,0.168], [0.12,-0.051,0.168], [0.12,-0.051,0.12]]);
}

function corner({ face }) {
  // At -X/+Z. The top continues the sill. The dark fascia wraps around the
  // outside and returns along the door opening on the ground floor.
  const a = -0.168, b = -0.12, y = -0.096, h = -0.051;
  face(steel, [[a,h,-b], [a,h,-a], [b,h,-a], [b,h,-b]]);
  face(glass, [[a,y,-a], [b,y,-a], [b,h,-a], [a,h,-a]]);
  face(glass, [[a,y,-b], [a,y,-a], [a,h,-a], [a,h,-b]]);
  face(glass, [[b,y,-a], [b,y,-b], [b,h,-b], [b,h,-a]]);
  face(glass, [[b,y,-b], [a,y,-b], [a,h,-b], [b,h,-b]]);
}

function roof({ box }) {
  // Thin lip above the wall avoids coplanar faces on the original samples.
  box(ink, 0, 0.12, 0, 0.24, 0.001, 0.24);
}

function trim({ face }) {
  // Each parapet has one owner light, flush with the top and the outer face.
  // Leave the bottom open against the tower. Close both ends at the corners.
  const z = 0.168, y = 0.163, e = 0.12;
  for (const [left, right, m] of [[-e, -0.053, glass], [-0.053, 0.053, glow], [0.053, e, glass]]) {
    face(m, [[left,e,z], [right,e,z], [right,y,z], [left,y,z]]);
    face(m, [[left,y,e], [left,y,z], [right,y,z], [right,y,e]]);
  }
  face(glass, [[e,e,e], [-e,e,e], [-e,y,e], [e,y,e]]);
  face(glass, [[-e,e,e], [-e,e,z], [-e,y,z], [-e,y,e]]);
  face(glass, [[e,e,z], [e,e,e], [e,y,e], [e,y,z]]);
}

// Stay inside the smallest roof even after a quarter turn.
function rooftop({ box }, variant) {
  if (variant === 1) {
    // Two offset heat exchangers.
    for (const s of [-1, 1]) {
      const h = s === 1 ? 0.069 : 0.099;
      box(glass, s*0.049, 0.12, 0, 0.079, h, 0.154, 0.014, 0.91);
      box(steel, s*0.049, 0.12+h, 0, 0.054, 0.014, 0.109);
    }
  } else if (variant === 2) {
    // Small service penthouse with a recessed roof.
    box(steel, 0, 0.12, 0, 0.182, 0.074, 0.164, 0.03, 0.85);
    box(rim, 0, 0.194, 0, 0.155, 0.026, 0.14, 0.026);
    box(ink, 0, 0.22, 0, 0.104, 0.009, 0.089);
  } else {
    // A fin on a broad, low equipment deck.
    box(glass, 0, 0.12, 0, 0.178, 0.049, 0.164, 0.026);
    box(steel, 0.028, 0.169, 0, 0.083, 0.087, 0.125, 0, 0.72);
    box(rim, 0.028, 0.256, 0, 0.06, 0.018, 0.09);
  }
}

// Chillers remain visible when the two flared production stacks go up.
function food({ box, drum }, upgrade) {
  const roof = upgrade ? 0.346 : 0.252;
  box(ink, 0, 0, 0, 0.50, 0.04, 0.50, 0.052);
  box(glow, 0, 0.04, 0, 0.478, 0.042, 0.478, 0.052);
  box(glass, 0, 0.082, 0, 0.45, roof-0.126, 0.45, 0.052);
  if (upgrade) box(glow, 0, 0.192, 0, 0.464, 0.041, 0.464, 0.052);
  for (const s of [-1, 1]) {
    for (const z of [-0.226, 0.226]) box(steel, s*0.083, 0.082, z, 0.125, 0.092, 0.024);
    for (const x of [-0.226, 0.226]) box(steel, x, 0.082, s*0.083, 0.024, 0.092, 0.125);
  }
  box(steel, 0, roof-0.044, 0, 0.494, 0.044, 0.494, 0.058, 0.94);
  for (const x of [-0.112, 0.112]) {
    const z = upgrade ? 0.105 : 0;
    drum(ink, x, roof, z, 0.111, 0.044);
    drum(glow, x, roof+0.044, z, 0.101, 0.04);
    drum(ink, x, roof+0.084, z, 0.055, 0.012);
    if (upgrade) {
      drum(rim, x, roof, -0.109, 0.113, 0.18, 0.66);
      drum(glow, x, roof+0.18, -0.109, 0.088, 0.052);
      drum(ink, x, roof+0.232, -0.109, 0.048, 0.012);
    }
  }
}

async function save(name, sculptor, limits, budget, kit = null) {
  const model = sculpt(name === 'CityTower');
  sculptor(model);
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(name);
  const attr = (type, array) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
  const min = [Infinity, Infinity, Infinity], max = min.map(() => -Infinity);
  let count = 0;
  assert.ok((kit || model.parts.has(glow)) && model.parts.size <= 5);
  for (const [key, { pos, normals, indices }] of model.parts) {
    for (let i = 0; i < pos.length; i++) {
      min[i%3] = Math.min(min[i%3], pos[i]);
      max[i%3] = Math.max(max[i%3], pos[i]);
    }
    const mat = doc.createMaterial(key).setBaseColorFactor([...linear(palette[key]), 1])
      .setMetallicFactor(0.1).setRoughnessFactor(0.67);
    if (key === glow) mat.setEmissiveFactor([1,1,1]);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(mat)
      .setAttribute('POSITION', attr('VEC3', new Float32Array(pos)))
      .setAttribute('NORMAL', attr('VEC3', new Float32Array(normals)))
      .setIndices(attr('SCALAR', new Uint16Array(indices))));
    assert.ok(indices.length / 3 < 600, name + ' exceeds the LOD threshold');
    count += indices.length / 3;
  }
  const size = min.map((v, i) => +(max[i]-v).toFixed(5));
  assert.ok(count <= budget && size.every((v, i) => v <= limits[i]), name);
  if (!kit) assert.ok(min[1] === 0 && Math.abs(min[0]+max[0]) < 1e-6 && Math.abs(min[2]+max[2]) < 1e-6);
  const node = doc.createNode(name).setMesh(mesh);
  node.setExtras(kit ? { role: kit, cell: 0.24 } : { kind: name, size });
  doc.createScene(name).addChild(node);
  const folder = name.startsWith('Com') ? '../commercial/' : './';
  await new NodeIO().write(fileURLToPath(new URL(folder + name + '.glb', import.meta.url)), doc);
  console.log(name, size, count, 'triangles,', model.parts.size, 'materials');
}

await save('CityTower', cityTower, [0.66, 1.62, 0.95], 2500);
await save('Kit_ground_1', b => frontage(b, true), [0.24, 0.24, 0.187], 150, 'ground');
await save('Kit_wall_1', b => frontage(b, false), [0.24, 0.24, 0.187], 120, 'wall');
await save('ComFood1', b => food(b, false), [0.50, 0.40, 0.50], 1500);
await save('ComFood2', b => food(b, true), [0.50, 0.60, 0.50], 2000);

for (const n of [2, 3, 4]) await save('Kit_ground_' + n, b => shop(b, n), [0.24, 0.24, 0.187], 150, 'ground');
for (const n of [2, 3, 4, 5, 6]) await save('Kit_wall_' + n, b => wall(b, n), [0.24, 0.24, 0.187], 120, 'wall');
await save('Kit_corner_1', corner, [0.048, 0.045, 0.048], 60, 'corner');
await save('Kit_roof_1', roof, [0.24, 0.022, 0.24], 20, 'roof');
await save('Kit_trim_1', trim, [0.24, 0.05, 0.055], 40, 'trim');
for (const n of [1, 2, 3]) await save('Kit_top_' + n, b => rooftop(b, n), [0.24, 0.16, 0.24], 200, 'top');
