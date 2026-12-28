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
    // The game turns lots 3 and 17 +90 degrees, so bake -90 here.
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
  const model = sculpt(name === 'CityTower' || name === 'CityDystopia');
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

// Commercial roofs carry both the type silhouette and the owner colour.
// The four arms are separate solids so the clinic reads from all four sides.
function cyber({ box }, up) {
  const h = up ? .35 : .235;
  box(ink,0,0,0,.50,.042,.50,.085);
  box(steel,0,.042,0,.438,.049,.438,.062,.92);
  box(glass,0,.091,0,.386,h-.091,.386,.073);
  for (const s of [-1,1]) {
    box(steel,0,.066,s*.196,.12,h-.036,.063);
    box(steel,s*.196,.066,0,.063,h-.036,.12);
    if (up) for (const t of [-1,1]) {
      // Four foundry presses frame the raised implant cross.
      const x=s*.163,z=t*.163;
      box(steel,x,.042,z,.157,.352,.157,.032,.87);
      box(ink,x,.394,z,.149,.061,.149,.032);
      box(rim,x,.455,z,.141,.069,.141,.027,.75);
      box(ink,x,.524,z,.071,.016,.071);
    }
  }
  for (const [m,y,d,w] of [[ink,h,.062,.458],[glow,h+.062,.058,.406]]) {
    box(m,0,y,0,w,d,.124);
    for(const s of [-1,1]) box(m,0,y,s*(w+.124)/4,.124,d,(w-.124)/2);
  }
  box(rim,0,h+.12,0,.151,.028,.151,.014);
  if (up) {
    box(ink,0,h+.148,0,.127,.056,.127,.023);
    box(glow,0,h+.204,0,.087,.04,.087);
  }
}

function data({ box }, up) {
  box(ink,0,0,0,.50,.042,.50,.033);
  box(steel,0,.042,0,.47,.062,.435,.025);
  // Server blades. The upgraded pair of banks steps up to a split spine.
  const n=up ? 4 : 3, pitch=up ? .116 : .15;
  for(let i=0;i<n;i++) {
    const x=(i-(n-1)/2)*pitch, w=pitch-.018;
    const h=up ? (i===1 || i===2 ? .594 : .392) : .324;
    const d=up ? (i===1 || i===2 ? .464 : .34) : .407;
    box(glass,x,.104,0,w,h-.187,d,.018);
    box(steel,x,h-.083,0,w,.05,d,.015);
    box(glow,x,h-.033,0,w*.62,.033,d-.062);
    for (const s of [-1,1]) {
      for (let j=0;j<(h>.5?4:2);j++)
        box(j===1 ? rim : ink,x,.13+j*.08,s*d/2,w*.68,.04,.022);
    }
  }
  for(const s of [-1,1]) box(steel,s*.221,.065,0,.042,.147,.128);
}

function transit({ box, face }, up) {
  // Portal frames surround the open train bays. The two terminal roofs
  // separate at the top so the pair stays legible from the board camera.
  box(ink,0,0,0,.50,.04,.50,.03);
  const w=up ? .199:.338, h=up ? .468:.272;
  for(const x of (up?[-.116,.116]:[0])) {
    box(steel,x,.04,0,w,.036,.486);
    box(ink,x,.076,0,w-.057,.008,.484);
    for(const s of [-1,1]) {
      box(glass,x+s*(w/2-.022),.076,0,.044,h-.076,.35);
      for(const z of [-.181,.181])
        box(steel,x+s*(w/2-.024),.069,z,.048,h-.043,.069);
    }
    box(ink,x,h,0,w+.022,.049,.45,.026);
    box(steel,x,h+.049,0,w,.042,.424,.024,.91);
    for (const z of [-.102,.069]) {
      const row=[[-.077,-.064],[0,.004],[.077,-.064],[.077,.006],[0,.074],[-.077,.006]];
      const p=row.map(([u,v])=>[x+u,h+.094,z+v]);
      for(const [a,b,c,d] of [[0,5,4,1],[1,4,3,2]]) face(glow,[p[a],p[b],p[c],p[d]]);
    }
    for (const s of [-1,1]) box(glow,x,h-.027,s*.209,w-.044,.041,.028);
  }
  if (!up) for(const s of [-1,1]) box(steel,s*.209,.04,0,.067,.135,.275,.018,.8);
}

for (const [kind,fn] of Object.entries({ Cyber:cyber, Data:data, Transit:transit })) {
  for(const up of [false,true]) await save('Com'+kind+(up?2:1), b=>fn(b,up), [.5,up ? .6:.4,.5], up?2000:1500);
}

// Landmark lots use the same material palette as the modular towers.
// Leave the approved kerb dimensions to the runtime by using a full-size sill.
function slim({ box }) {
  box(ink,0,0,0,.18,.082,.34,.029);
  box(steel,0,.082,0,.17,.082,.328,.026,.87);
  box(glass,0,.164,0,.146,.682,.274,.021);
  for(const s of [-1,1]) {
    box(steel,s*.071,.145,-.057,.031,.732,.12);
    for(let i=0;i<5;i++)
      box(i===3 ? rim : ink,s*.072,.208+i*.124,.063,.016,.051,.097);
  }
  for(let i=0;i<5;i++){
    box(ink,0,.205+i*.119,.134,.1,.066,.027);
    box(i===2 ? glow : steel,0,.214+i*.119,.148,.066,.037,.018);
  }
  box(ink,0,.846,0,.176,.052,.307,.022);
  box(glow,0,.898,0,.17,.043,.295,.021);
  box(steel,0,.941,-.035,.112,.039,.159,.02);
}

function small({ box }) {
  box(ink,0,0,0,.58,.076,.59,.056);
  box(steel,0,.076,0,.532,.101,.529,.042,.92);
  // Shift the lift shaft away from the stepped balconies.
  box(glass,-.133,.173,-.038,.226,.785,.395,.032);
  box(ink,-.133,.958,-.038,.244,.056,.415,.04);
  box(glow,-.133,1.014,-.038,.221,.044,.39,.04);
  box(steel,-.133,1.058,-.068,.124,.012,.188);
  box(glow,-.205,.161,.167,.046,.73,.027);
  for(let i=0;i<4;i++) {
    const y=.177+i*.178,z=.036-i*.026;
    box(glass,.104,y,z,.287,.128,.379,.034);
    box(ink,.104,y+.017,z+.188,.224,.08,.019);
    box(i===1 ? glow : rim,.055,y+.031,z+.199,.095,.043,.014);
    box(i===2 ? glow : steel,.095,y+.128,z,.364,.05,.444,.046);
  }
  box(ink,.095,.889,-.043,.294,.035,.329,.038);
}

function station({ box, drum, face }) {
  box(ink,0,0,0,1.49,.061,.36,.043);
  box(steel,0,.061,0,1.419,.066,.335,.04,.94);
  box(glass,0,.127,0,1.335,.198,.28,.036);
  box(ink,.118,.15,.142,.829,.138,.022);
  // An equalizer on the studio frontage, with restrained lit bars.
  for(let i=0;i<9;i++) {
    const h=[.044,.084,.103,.071,.04,.07,.111,.081,.049][i];
    box(i%3===1 ? glow : steel,-.212+i*.083,.216-h/2,.157,.047,h,.026);
  }
  box(steel,0,.325,0,1.412,.053,.324,.04);
  box(glow,.143,.378,.097,.819,.029,.056);
  box(ink,-.448,.12,.005,.275,.293,.313,.031);
  box(steel,-.448,.413,0,.248,.041,.262,.031);
  drum(steel,-.448,.454,0,.052,.051);
  // Faceted parabolic receiver. Wind the shallow bowl on both sides.
  const at=(i,r,h)=>[-.448+Math.sin(i*Math.PI/6)*r,.505+h,Math.cos(i*Math.PI/6)*r];
  for(let i=0;i<12;i++) {
    const p=[at(i,.032,0),at(i,.167,.081),at(i+1,.167,.081),at(i+1,.032,0)];
    face(rim,p);
    face(steel,p.reverse());
    face(glow,[at(i,.167,.081),at(i,.167,.061),at(i+1,.167,.061),at(i+1,.167,.081)]);
  }
  drum(ink,-.448,.501,0,.034,.101);
  drum(glow,-.448,.602,0,.045,.041);
  for(let i=0;i<3;i++) box(steel,.323+i*.103,.378,-.035,.062,.054,.143);
  box(ink,.627,.378,-.024,.083,.167,.108);
  box(glow,.627,.545,-.024,.062,.068,.071);
}

function pump({ box }) {
  // Side kerbs and rear kiosk only. The game places the two cars at
  // (+/-0.15,0) on its own paving. No deck crosses either parking bay.
  for(const s of [-1,1]) {
    box(ink,s*.311,0,0,.108,.042,.85,.025);
    box(steel,s*.311,.042,.036,.061,.25,.082);
    box(glow,s*.313,.086,.084,.044,.121,.023);
    box(steel,s*.311,.042,.31,.071,.061,.164,.022);
  }
  box(steel,0,0,-.318,.50,.058,.194,.036);
  box(glass,0,.058,-.318,.458,.105,.174);
  box(ink,0,.163,-.318,.499,.033,.206,.025);
  box(glow,0,.196,-.257,.371,.025,.048);
  box(ink,0,0,.01,.092,.259,.201,.022);
  box(steel,0,.088,.106,.066,.078,.024);
  box(glow,0,.178,.105,.061,.039,.023);
  box(steel,0,.259,.014,.716,.044,.469,.056);
  box(glow,0,.303,.014,.698,.03,.454,.058);
  box(ink,0,.333,.014,.586,.027,.338,.046);
}

// A frontage is cut into bands of three bays. Projecting canopies and a
// roof edge unite the perimeter blocks without repeating their silhouettes.
function perimeter({ box },w,d,volumes,variant) {
  box(ink,0,0,0,w,.055,d,.046);
  box(steel,0,.055,0,w-.048,.062,d-.05,.037,.94);
  for(const [j,[x,z,a,b,h]] of volumes.entries()) {
    const rows=Math.floor((h-.16)/.126);
    box(glass,x,.117,z,a,h-.19,b,.033);
    for(let i=0;i<rows;i++){
      const y=.141+(h-.20)*i/rows;
      box(ink,x,y,z+b/2,a-.054,.067,.022);
      for(let k=-1;k<=1;k++){
        const key=(variant+i*5+k+2*j)%7;
        box(key===1 ? glow : key===4 ? rim : steel,x+k*a*.25,y+.014,z+b/2+.014,a*.175,.041,.016);
      }
      const s=x<0?-1:1;
      box(i%3===1 ? steel : ink,x+s*a/2,y,z,.026,.062,b*.68);
    }
    box(steel,x,h-.073,z,a+.035,.043,b+.035,.034);
    box(ink,x,h-.03,z,a+.01,.03,b+.01,.028);
    box(glow,x,h-.029,z+b/2+.014,a*.72,.034,.028);
    if(j>0 || a<.29 || b<.29)
      box(steel,x,h,z-.021,a*.56,.037,b*.52,.016);
  }
  const [x,z,a,b,h]=volumes[0];
  box(glow,x-a*.29,h,z,.052,.022,b*.69);
}

// The two front terraces stay below 0.55 so they cannot hide the cross street.
const lots = [
  ['CitySlim',slim,.18,.98,.34], ['CitySmall',small,.58,1.07,.59],
  ['CityStation',station,1.49,.66,.36], ['CityPump',pump,.73,.36,.85],
  ['HK1',b=>perimeter(b,.73,.80,[
    [-.124,-.078,.346,.504,.515],[.174,.115,.213,.445,.393]],1),.73,.55,.80],
  ['HK4',b=>perimeter(b,.66,.64,[
    [.101,-.035,.348,.439,.91],[-.177,.062,.152,.381,.62]],4),.66,.94,.64],
  ['HK5',b=>perimeter(b,.59,.71,[
    [0,-.154,.476,.302,.924],[-.104,.151,.239,.237,.697],[.13,.139,.149,.214,.465]],5),.59,.95,.71],
  ['HK6',b=>perimeter(b,.63,.72,[
    [0,-.126,.508,.334,.487],[.093,.165,.31,.183,.32]],6),.63,.55,.72],
];
for(const [name,fn,w,h,d] of lots)
  await save(name,fn,[w,h,d],name==='CitySlim'?1200:2500);

// Advertising block. Offset the screens across three roof levels so the
// camera can see their silhouettes, even if the game adds no posters.
function adBlock({box,face}) {
  box(ink,0,0,0,1.70,.091,.90,.09);
  box(steel,0,.091,0,1.61,.09,.813,.07,.94);
  box(glass,0,.181,-.016,1.453,.202,.701,.065);
  for (const x of [-.56,-.28,0,.28,.56]) {
    box(ink,x,.216,.334,.21,.122,.035);
    box(steel,x,.235,.355,.141,.069,.021);
  }
  box(ink,0,.383,-.016,1.564,.054,.78,.073);
  box(glow,.216,.414,.375,.807,.039,.037);
  const stacks=[[-.525,-.078,.392,.472,.805],[-.008,-.064,.523,.578,1.118],[.516,.035,.426,.541,.678]];
  for(const [j,[x,z,w,d,h]] of stacks.entries()){
    box(glass,x,.437,z,w,h-.51,d,.046);
    for(const s of [-1,1]) {
      box(steel,x+s*(w/2-.045),.432,z-.08,.058,h-.494,d-.09);
      box(ink,x+s*w/2,.521,z+.023,.025,h-.624,.182);
    }
    box(steel,x,h-.073,z,w+.041,.055,d+.037,.044);
    box(ink,x,h-.018,z,w,.018,d,.036);
    box(glow,x,h,z+d*.33,w*.81,.033,.062);
    if(j!==1) box(steel,x,h,z-.049,.209,.071,.168,.026);
    const front=z+d/2;
    box(ink,x,.502,front,w-.043,h-.596,.062);
    // Each face has a different abstract, unbranded display.
    if(j===1) {
      for(let k=0;k<3;k++){
        const a=x-.174+k*.116;
        const p=[[a,.612],[a+.09,.612],[a+.181,.92],[a+.091,.92]];
        face(k===1 ? glow : rim,p.map(([u,v])=>[u,v,front+.034]));
      }
    } else {
      for(let k=0;k<4;k++) {
        const height=(h-.614)*[.34,.83,.62,.47][k];
        box(k===j+1 ? glow : rim,x+(k-1.5)*.069,.518,front+.034,.043,height,.017);
      }
    }
  }
  // Two vertical sign blades project above the lower decks.
  for(const s of [-1,1]) {
    const x=s*.698,z=s<0?.248:.313,h=s<0?.624:.492;
    box(steel,x,.433,z,.119,h+.004,.113,.024);
    box(ink,x,.469,z+.057,.086,h-.082,.027);
    for(let i=0;i<3;i++) box(i===1 ? glow : rim,x,.531+i*(h-.211)/3,z+.071,.056,.073,.018);
    box(glow,x,.437+h,z,.11,.041,.108,.023);
  }
}

// The arcology is designed facing +Z in board space. The exporter applies
// the inverse of lot 17's quarter turn. The four terraces rise around a
// sunken court, with a large opening through the suspended upper deck.
function arcology({box,face,drum}) {
  box(ink,0,0,0,2.2,.085,1.45,.162);
  box(steel,0,.085,0,2.091,.089,1.361,.162,.956);
  box(glass,0,.174,0,1.956,.09,1.238,.143);
  drum(ink,0,.264,0,.363,.041);
  drum(steel,0,.305,0,.262,.064,.7);
  drum(glow,0,.369,0,.125,.024);
  for(const s of [-1,1]) {
    for(const f of [-1,1]){
      const x=s*.725,z=f*.366;
      box(glass,x,.264,z,.48,.455,.493,.081,.84);
      box(steel,x+s*.16,.227,z,.088,.535,.232,.021);
      for(let i=0;i<3;i++){
        const y=.326+i*.123;
        box(ink,x,y,z+f*(.237-i*.011),.345,.065,.028);
        box(i===1 && f>0 ? glow : steel,x+s*.068,y+.01,z+f*(.253-i*.011),.116,.042,.022);
      }
    }
    box(ink,s*.733,.699,0,.504,.088,1.154,.071);
    box(steel,s*.725,.787,0,.543,.089,1.204,.095,.898);
    box(glass,s*.724,.876,-.081,.383,.172,.685,.055);
    box(ink,s*.724,1.048,-.081,.429,.054,.742,.063);
    box(glow,s*.78,1.102,-.081,.067,.033,.604);
    box(steel,s*.66,1.102,-.232,.105,.068,.207);
    box(glass,s*.457,.264,0,.154,.468,.282,.04);
  }
  // Bevelled open rectangle, including the inner faces seen from above.
  function rimDeck(m,y,h,x,z,cut,border){
    const loop=(a,b,k)=>[[-a,k-b],[-a,b-k],[k-a,b],[a-k,b],[a,b-k],[a,k-b],[a-k,-b],[k-a,-b]];
    const outer=loop(x,z,cut),inner=loop(x-border,z-border,cut*.6);
    const row=i=>[outer[i],outer[i],inner[i],inner[i]].map(([u,v],j)=>[u,y+(j===1||j===2?h:0),v]);
    for(let i=0;i<8;i++){
      const a=row(i),b=row((i+1)%8);
      for(let j=0;j<4;j++) {
        const k=(j+1)%4;
        face(m,[a[j],b[j],b[k],a[k]]);
      }
    }
  }
  rimDeck(ink,.583,.08,.725,.557,.135,.223);
  rimDeck(steel,.663,.074,.701,.546,.116,.216);
  rimDeck(glass,.737,.045,.62,.523,.098,.155);
  for(const s of [-1,1]) {
    box(glow,0,.782,s*.46,.734,.033,.056);
    box(steel,0,.264,s*.469,.253,.319,.126);
    for(const x of [-.27,.27]) box(ink,x,.264,s*.463,.068,.319,.098);
  }
}

await save('CityCyberpunk',adBlock,[1.70,1.17,.90],6000);
await save('CityDystopia',arcology,[1.45,1.18,2.20],6000);
