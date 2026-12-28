// Checks a street plan for the plaza city before it is modelled (models-src/streets/street-plan.json,
// written by whoever designs the streets; format and limits: checkStreetPlan below).
//
//   npm run streets:check                 the plan in models-src/streets/
//   npm run streets:check -- <file>       another plan
//   npm run streets:check -- --write      also writes it for the game (src/local/street-map.js)
//
// All coordinates are board units: X to the right, Z towards the camera, Y up from the board's top face.

import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { specFor, AREA, DICE, COIN, MEGA, FLAT } from './model-spec.mjs';

export const MAP_FILE = fileURLToPath(new URL('../../src/local/street-map.js', import.meta.url));
export const DEFAULT = fileURLToPath(new URL('../../models-src/streets/street-plan.json', import.meta.url));

const ROAD_W = 0.34;
const cell = (w, d) => [w * 0.24 + 0.1, d * 0.24 + 0.1]; // a kit tower with its balconies
// The city's lots by number: kind, ground size [x, z] before turning, the lots it takes over.
// (0, a tower in front of the old megastructure, and 15, the old megastructure, are gone.)
const LOTS = new Map([
  [1, 'snap', cell(2, 2)], [2, 'snap', cell(2, 1)], [3, 'CityTower'], [4, 'CitySmall'], [5, 'CitySlim'], [6, 'snap', cell(1, 1)],
  [7, 'snap', cell(2, 1)], [8, 'CityStation'], [9, 'snap', cell(1, 1)], [10, 'HK1'], [11, 'CityPump'], [12, 'HK6'], [13, 'HK5'], [14, 'HK4'],
  [16, 'CityCyberpunk', null, [2, 4]], [17, 'CityDystopia', null, [1, 3]],
].map(([id, kind, size, replaces = []]) => [id, { kind, size: size ?? [0, 2].map((i) => specFor(kind).size[i]), replaces }]));
const MIN_RADIUS = 0.25;       // of a street's centre line
const MIN_LENGTH = 0.5;        // from junction to junction, so a car fits between them
const MIN_ANGLE = 35;          // degrees between two streets leaving a junction
const MAX_SLOPE = 0.3;
const CLEARANCE = 0.2;         // height between streets that cross without meeting
const MAX_LEFT_OUT = 4;       // lots a plan may leave out
const LOT_PAD = 0.05;          // the coloured kerb round a lot

const inArea = (x, z, pad = 0) => Math.abs(x) <= AREA.x - pad && z >= AREA.zMin + pad && z <= AREA.zMax - pad
  && Math.abs(x) + Math.abs(z) <= AREA.corner - pad * Math.SQRT2;
const toBox = (x, z, b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
const DICE_BOX = { x0: -DICE.x, x1: DICE.x, z0: DICE.zMin, z1: DICE.zMax };
const MEGA_BOX = { x0: -MEGA.x, x1: MEGA.x, z0: MEGA.zMin, z1: MEGA.zMax };

const lotBox = (lot) => {
  const [w, d] = LOTS.get(lot.plot).size, c = Math.abs(Math.cos(lot.rot ?? 0)), s = Math.abs(Math.sin(lot.rot ?? 0));
  const hx = (w * c + d * s) / 2 + LOT_PAD, hz = (w * s + d * c) / 2 + LOT_PAD;
  return { x0: lot.x - hx, x1: lot.x + hx, z0: lot.z - hz, z1: lot.z + hz };
};
// Points along a street, at most `step` apart: [{ x, y, z, s (distance from the start) }].
function sample(line, step = 0.04) {
  const out = [];
  let s = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(len / step));
    for (let k = i ? 1 : 0; k <= n; k++) out.push({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n, z: a[2] + (b[2] - a[2]) * k / n, s: s + len * k / n });
    s += len;
  }
  return out;
}

// plan: {
//   nodes:   { <id>: [x, y, z] }                       junctions, and bends if you like
//   streets: [{ from, to, points: [[x, y, z], …], width, oneWay }]   points between the two nodes
//   portals: [<id>, …]                                 street ends inside the megastructure
//   lots:    [{ plot, x, z, rot }]                     plot: number in LOTS above
// } → { problems: [sentence], notes: [sentence] }
export function checkStreetPlan(plan) {
  const problems = [], notes = [];
  const { nodes = {}, streets = [], portals = [], lots = [] } = plan;
  const f = (v) => v.toFixed(2);
  const lines = [];
  streets.forEach((st, i) => {
    const name = `street ${i} (${st.from} to ${st.to})`;
    const bad = [st.from, st.to].filter((n) => !nodes[n]);
    if (bad.length) { problems.push(`${name}: no node ${bad.join(', ')}`); return; }
    const line = [nodes[st.from], ...(st.points ?? []), nodes[st.to]];
    if (line.some((p) => !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))) { problems.push(`${name}: every point is [x, y, z]`); return; }
    lines.push({ ...st, name, width: st.width ?? ROAD_W, line, pts: sample(line) });
  });

  const ends = new Map(Object.keys(nodes).map((n) => [n, []])); // node → directions of its streets
  for (const l of lines) {
    const h = l.width / 2, len = l.pts.at(-1).s;
    if (l.width < 0.3 || l.width > 0.5) problems.push(`${l.name}: ${f(l.width)} wide, must be 0.30 to 0.50`);
    if (len < MIN_LENGTH) problems.push(`${l.name}: ${f(len)} long, at least ${f(MIN_LENGTH)}`);
    const out = l.pts.find((p) => !inArea(p.x, p.z, h));
    if (out) problems.push(`${l.name}: leaves the ground for streets near x ${f(out.x)}, z ${f(out.z)}`);
    const die = l.pts.find((p) => toBox(p.x, p.z, DICE_BOX) < h);
    if (die) problems.push(`${l.name}: runs into the dice near x ${f(die.x)}, z ${f(die.z)}`);
    const coin = l.pts.find((p) => p.y > FLAT + 1e-6 && Math.hypot(p.x - COIN.x, p.z - COIN.z) < COIN.r + h);
    if (coin) problems.push(`${l.name}: must lie flat where the coin lands, near x ${f(coin.x)}, z ${f(coin.z)}`);
    for (let i = 0; i + 1 < l.line.length; i++) {
      const [a, b] = [l.line[i], l.line[i + 1]], d = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (d < 1e-3) { problems.push(`${l.name}: two points on the same spot`); break; }
      if (Math.abs(b[1] - a[1]) / d > MAX_SLOPE) { problems.push(`${l.name}: steeper than ${MAX_SLOPE}`); break; }
    }
    // bends: the turn at a point, spread over the half segments next to it
    for (let i = 1; i + 1 < l.line.length; i++) {
      const [a, b, c] = [l.line[i - 1], l.line[i], l.line[i + 1]];
      const u = [b[0] - a[0], b[2] - a[2]], v = [c[0] - b[0], c[2] - b[2]];
      const turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
      const radius = turn < 1e-3 ? Infinity : (Math.hypot(...u) + Math.hypot(...v)) / 2 / turn;
      if (turn > 0.4) { problems.push(`${l.name}: turns ${Math.round(turn * 180 / Math.PI)}° at one point, use more points (at most 23° each)`); break; }
      if (radius < MIN_RADIUS) { problems.push(`${l.name}: bends with a radius of ${f(radius)}, at least ${f(MIN_RADIUS)}`); break; }
    }
    const [p, q] = l.line, [r, s] = [l.line.at(-1), l.line.at(-2)];
    ends.get(l.from).push(Math.atan2(q[2] - p[2], q[0] - p[0]));
    ends.get(l.to).push(Math.atan2(s[2] - r[2], s[0] - r[0]));
  }

  for (const [n, dirs] of ends) {
    if (!dirs.length) problems.push(`node ${n}: no street`);
    if (dirs.length === 1 && !portals.includes(n)) problems.push(`node ${n}: dead end`);
    for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) {
      const d = Math.abs(Math.atan2(Math.sin(dirs[i] - dirs[j]), Math.cos(dirs[i] - dirs[j]))) * 180 / Math.PI;
      if (d < MIN_ANGLE) problems.push(`node ${n}: two streets leave only ${Math.round(d)}° apart, at least ${MIN_ANGLE}°`);
    }
  }
  for (const n of portals) {
    if (!nodes[n]) problems.push(`portal ${n}: no such node`);
    else if (toBox(nodes[n][0], nodes[n][2], MEGA_BOX) > 0) problems.push(`portal ${n}: must be inside the megastructure`);
  }
  if (portals.length === 1) problems.push('one portal: cars that drive in need another one to come out of');

  // every place can be reached from every other one (one-way streets count one way; portals are linked)
  const next = new Map(Object.keys(nodes).map((n) => [n, new Set()]));
  for (const l of lines) { next.get(l.from).add(l.to); if (!l.oneWay) next.get(l.to).add(l.from); }
  for (const a of portals) for (const b of portals) if (a !== b) next.get(a)?.add(b);
  const reach = (from) => { const seen = new Set([from]), todo = [from]; while (todo.length) for (const m of next.get(todo.pop()) ?? []) if (!seen.has(m)) { seen.add(m); todo.push(m); } return seen; };
  const stuck = Object.keys(nodes).filter((n) => reach(n).size < Object.keys(nodes).length);
  if (stuck.length) problems.push(`not every node can be reached from ${stuck.slice(0, 4).join(', ')}`);

  // streets meet at nodes only
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const [a, b] = [lines[i], lines[j]], need = (a.width + b.width) / 2;
    const shared = [a.from, a.to].filter((n) => n === b.from || n === b.to).map((n) => nodes[n]);
    const near = (p) => shared.some((n) => Math.hypot(p.x - n[0], p.z - n[2]) < need / Math.sin(MIN_ANGLE / 2 * Math.PI / 180) / 2 + 0.1);
    const hit = a.pts.find((p) => !near(p) && b.pts.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < need - 1e-6 && Math.abs(p.y - q.y) < CLEARANCE));
    if (hit) problems.push(`${a.name} and ${b.name} overlap near x ${f(hit.x)}, z ${f(hit.z)}`);
  }

  const seen = new Set();
  const boxes = [];
  for (const lot of lots) {
    if (!LOTS.has(lot.plot)) { problems.push(`lot ${lot.plot}: no such lot`); continue; }
    if (seen.has(lot.plot)) problems.push(`lot ${lot.plot}: twice`);
    seen.add(lot.plot);
    const name = `lot ${lot.plot} (${LOTS.get(lot.plot).kind === 'snap' ? 'kit tower' : LOTS.get(lot.plot).kind})`, b = lotBox(lot);
    if ([[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].some(([x, z]) => !inArea(x, z))) notes.push(`${name}: reaches into the row of commercial buildings, so it goes when one stands there`);
    const l = lines.find((s) => s.pts.some((p) => toBox(p.x, p.z, b) < s.width / 2 - 1e-6));
    if (l) problems.push(`${name}: stands on ${l.name}`);
    const over = (q) => b.x0 < q.x1 && b.x1 > q.x0 && b.z0 < q.z1 && b.z1 > q.z0;
    if (over(DICE_BOX)) problems.push(`${name}: stands where the dice land`);
    if (toBox(COIN.x, COIN.z, b) < COIN.r) problems.push(`${name}: stands where the coin lands`);
    if (over(MEGA_BOX)) problems.push(`${name}: stands on the megastructure's ground`);
    // (a big block takes over the lots it replaces, so those may overlap)
    for (const o of boxes) if (over(o.b) && !LOTS.get(lot.plot).replaces.includes(o.plot) && !LOTS.get(o.plot).replaces.includes(lot.plot)) problems.push(`${name} overlaps lot ${o.plot}`);
    boxes.push({ plot: lot.plot, b });
  }
  const missing = [...LOTS.keys()].filter((p) => !seen.has(p));
  if (missing.length) (missing.length > MAX_LEFT_OUT ? problems : notes).push(`left out: lot ${missing.join(', ')} (at most ${MAX_LEFT_OUT})`);
  return { problems, notes };
}

// The plan as the game's own module (src/local/street-map.js).
export function mapModule(plan) {
  const row = (o) => `    ${JSON.stringify(o)},`;
  return `// Written by \`npm run streets:check -- --write\` from models-src/streets/street-plan.json: don't edit.
// The plaza city's streets and lots, in board units (street-net.js, skyline-plan.js).
export default {
  nodes: {
${Object.entries(plan.nodes).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}
  },
  streets: [
${plan.streets.map(({ from, to, points = [], width = ROAD_W, oneWay = false }) => row({ from, to, width, oneWay, points })).join('\n')}
  ],
  portals: ${JSON.stringify(plan.portals ?? [])},
  lots: [
${plan.lots.map(({ plot, x, z, rot = 0 }) => row({ id: plot, x, z, rot })).join('\n')}
  ],
};
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), write = args.includes('--write');
  const file = args.find((a) => !a.startsWith('--')) ?? DEFAULT;
  if (!fs.existsSync(file)) { console.error(`No plan at ${file}`); process.exit(1); }
  const plan = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { problems, notes } = checkStreetPlan(plan);
  for (const p of problems) console.log(`✗ ${p}`);
  for (const n of notes) console.log(`· ${n}`);
  if (!problems.length) console.log('✓ the plan fits');
  if (write && !problems.length) { fs.writeFileSync(MAP_FILE, mapModule(plan)); console.log('written: src/local/street-map.js'); }
  process.exitCode = problems.length ? 1 : 0;
}
