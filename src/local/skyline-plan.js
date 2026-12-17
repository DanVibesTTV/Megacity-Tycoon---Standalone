// How the plaza skyline (src/local/city-skyline.js) should look for a game state: which plots
// have towers, whose they are and how many floors they have. No three.js here, so it is testable
// under node and reusable by another engine.

// The plaza's lots, in the order they are built. kind 'snap': a BuildSnap tower of w × d cells
// that grows up to `max` floors; any other kind is a landmark (models.landmark), turned by `rot`.
// A lot with `replaces` takes over those lots' ground when it is built (the small buildings make
// way for a city block). The back of the plaza takes the tall ones; the front stays low (the
// camera looks over it). The big blocks come last.
export const PLOTS = [
  { x: 0, z: -1.62, kind: 'snap', w: 2, d: 2, max: 3 }, // low: the megastructure stands behind it
  { x: -2.4, z: -1.6, kind: 'snap', w: 2, d: 2, max: 6 },
  { x: 2.4, z: -1.6, kind: 'snap', w: 2, d: 1, max: 6 },
  { x: -2.4, z: -2.85, kind: 'CityTower', rot: Math.PI / 2 },
  { x: 2.4, z: -2.8, kind: 'CitySmall', rot: 0 },
  { x: -4.25, z: -2.1, kind: 'CitySlim', rot: 0, clear: [16] },
  { x: 4.25, z: -2.1, kind: 'snap', w: 1, d: 1, max: 5, clear: [29] },
  { x: -3.1, z: -0.15, kind: 'snap', w: 2, d: 1, max: 3 },
  { x: 3.1, z: -0.05, kind: 'CityStation', rot: 0 },
  { x: -3.1, z: 0.8, kind: 'snap', w: 1, d: 1, max: 2 },
  { x: 4.15, z: -1.45, kind: 'HK1', rot: 0 },          // Hong Kong blocks fill the edges
  { x: 3.1, z: 0.78, kind: 'CityPump', rot: 0 },       // the filling station by the dice
  { x: -4.15, z: -1.45, kind: 'HK6', rot: 0 },
  { x: -2.45, z: -4.2, kind: 'HK5', rot: 0, clear: [18, 19] },
  { x: 2.45, z: -4.2, kind: 'HK4', rot: 0, clear: [26, 27] },
  { x: 0, z: -3.5, kind: 'CityMega', rot: 0 },
  { x: 2.4, z: -2.25, kind: 'CityCyberpunk', rot: 0, replaces: [2, 4] },
  { x: -2.4, z: -2.25, kind: 'CityDystopia', rot: 0, replaces: [1, 3] },
].map((p) => ({ max: 1, replaces: [], clear: [], ...p }));

// Commercial buildings (commercial-view.js) stand in the inner ring, straight in from their squares.
// A lot or set piece with `clear: [squares]` reaches into that ring: it makes way (isn't built)
// while one of those squares has a commercial building.
export const cleared = (game, squares = []) => squares.some((i) => (game.state.com?.[i] ?? 0) > 0);

// How many lots are built for a number of owned properties: one to start, then one more every
// ~1.85 properties, so the last block arrives with the board's last property (32).
export const lotsFor = (owned) => Math.min(PLOTS.length, 1 + Math.floor(owned / 1.85));

// How built-up the city is (0 … PLOTS.length): what the street life (city-life.js) grows with.
export function cityLevel(game) {
  const s = game.state;
  let owned = 0;
  s.owner.forEach((g) => { if (g >= 0 && !s.players[g]?.out) owned++; });
  return owned ? lotsFor(owned) : 0;
}

// Streets, laid with the road kit's tiles: straight runs between junctions, [x1, z1, x2, z2]
// along X or Z. Junction tiles (crossing, T, curve) are chosen where runs meet.
export const ROAD_W = 0.34;
export const ROADS = [
  [-4.3, -0.85, 4.3, -0.85],                                  // the avenue across the plaza
  [-1.42, -0.85, -1.42, -4.95], [1.42, -0.85, 1.42, -4.95], [-1.42, -4.95, 1.42, -4.95],
  [-3.42, -0.85, -3.42, -3.55], [3.42, -0.85, 3.42, -3.55],
  [-3.42, -3.55, -1.42, -3.55], [3.42, -3.55, 1.42, -3.55],
  [-1.9, -0.85, -1.9, 1.38], [1.9, -0.85, 1.9, 1.38],         // the front loops beside the dice
  [-1.9, 1.38, -4.3, 1.38], [1.9, 1.38, 4.3, 1.38],
  [-4.3, 1.38, -4.3, -0.85], [4.3, 1.38, 4.3, -0.85],
];

// What the board says the skyline should look like: [{ plot, seat (-1: nobody), floors }]
// (floors: for BuildSnap lots; landmarks have 1).
export function skylinePlan(game) {
  const s = game.state;
  const props = s.players.map(() => 0), score = s.players.map(() => 0);
  s.owner.forEach((g, i) => {
    if (g < 0 || s.players[g]?.out) return;
    props[g]++;
    score[g] += 1 + (s.apts?.[i] ?? 0);
  });
  s.players.forEach((p, g) => {
    if (p.out || typeof game.tier !== 'function') return;
    for (const t of ['food', 'cyber', 'data', 'transit']) score[g] += 2 * (game.tier(g, t) || 0);
  });
  const total = props.reduce((a, b) => a + b, 0);
  const count = lotsFor(total);
  if (!total) return [{ plot: 0, seat: -1, floors: 1 }];
  // Towers per player by largest remainder of their share of the properties.
  const share = props.map((n) => (n / total) * count);
  const towers = share.map(Math.floor);
  const order = share.map((v, g) => [v - Math.floor(v), g]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = towers.reduce((a, b) => a + b, 0), n = 0; k < count; k++, n++) towers[order[n % order.length][1]]++;
  // The biggest owner takes the first (tallest) plots, and so on.
  const seats = props.map((n, g) => [n, g]).filter(([, g]) => towers[g]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const plan = [];
  let plot = 0;
  for (const [, g] of seats) {
    const mine = [];
    for (let k = 0; k < towers[g]; k++) mine.push({ plot: plot++, seat: g, floors: 1 });
    // Floors: one per 1.5 points of the owner's score, handed out round the owner's towers.
    let budget = Math.floor(score[g] / 1.5) - mine.length;
    for (let grown = true; budget > 0 && grown;) {
      grown = false;
      for (const t of mine) if (budget > 0 && t.floors < PLOTS[t.plot].max) { t.floors++; budget--; grown = true; }
    }
    plan.push(...mine);
  }
  // A built city block takes over the lots it replaces.
  const gone = new Set(plan.flatMap((t) => PLOTS[t.plot].replaces));
  return plan.filter((t) => !gone.has(t.plot) && !cleared(game, PLOTS[t.plot].clear));
}

// The street network as tiles: junctions where runs meet or end, straight pieces between them.
// → { junctions: [{ x, z, dirs: ['+x' | '-x' | '+z' | '-z', …] }], runs: [{ x, z, len, alongX }] }
export function roadTiles(roads = ROADS, width = ROAD_W) {
  const key = (x, z) => `${x.toFixed(3)},${z.toFixed(3)}`;
  const nodes = new Map();
  const node = (x, z) => { const k = key(x, z); if (!nodes.has(k)) nodes.set(k, { x, z, dirs: new Set() }); return nodes.get(k); };
  for (const [x1, z1, x2, z2] of roads) { node(x1, z1); node(x2, z2); }
  const runs = [];
  for (const [x1, z1, x2, z2] of roads) {
    const alongX = Math.abs(z2 - z1) < 1e-6;
    const lo = alongX ? Math.min(x1, x2) : Math.min(z1, z2), hi = alongX ? Math.max(x1, x2) : Math.max(z1, z2);
    // every junction lying on this run splits it
    const on = [...nodes.values()].filter((n) => (alongX ? Math.abs(n.z - z1) < 1e-6 && n.x >= lo - 1e-6 && n.x <= hi + 1e-6
      : Math.abs(n.x - x1) < 1e-6 && n.z >= lo - 1e-6 && n.z <= hi + 1e-6)).sort((a, b) => (alongX ? a.x - b.x : a.z - b.z));
    for (let i = 0; i + 1 < on.length; i++) {
      const a = on[i], b = on[i + 1];
      a.dirs.add(alongX ? '+x' : '+z');
      b.dirs.add(alongX ? '-x' : '-z');
      const len = (alongX ? b.x - a.x : b.z - a.z) - width;
      if (len > 1e-3) runs.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, len, alongX });
    }
  }
  return { junctions: [...nodes.values()].map((n) => ({ x: n.x, z: n.z, dirs: [...n.dirs].sort() })), runs };
}
