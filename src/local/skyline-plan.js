// How the plaza skyline (src/local/city-skyline.js) should look for a game state: which plots
// have towers, whose they are and how many floors they have. No three.js here, so it is testable
// under node and reusable by another engine.

// The plaza's lots, in the order they are built. kind 'snap': a BuildSnap tower of w × d cells
// that grows up to `max` floors; any other kind is a Futuristic City landmark (models.landmark),
// turned by `rot`. Streets (ROADS) run between them. The back of the plaza takes the tall ones;
// the lots in front stay low (the camera looks over them). The megastructure comes last.
export const PLOTS = [
  { x: 0, z: -1.75, kind: 'snap', w: 2, d: 2, max: 3 }, // low: the megastructure stands behind it
  { x: -2.4, z: -1.8, kind: 'snap', w: 2, d: 2, max: 6 },
  { x: 2.4, z: -1.8, kind: 'snap', w: 2, d: 1, max: 6 },
  { x: -2.4, z: -3.1, kind: 'CityTower', rot: Math.PI / 2 },
  { x: 2.4, z: -3.05, kind: 'CitySmall', rot: 0 },
  { x: -4.15, z: -2.0, kind: 'CitySlim', rot: 0 },
  { x: 4.15, z: -2.0, kind: 'snap', w: 1, d: 1, max: 5 },
  { x: -3.0, z: 0.3, kind: 'snap', w: 2, d: 1, max: 3 },
  { x: 3.0, z: 0.3, kind: 'CityStation', rot: 0 },
  { x: 0, z: -3.65, kind: 'CityMega', rot: 0 },
].map((p) => ({ max: 1, ...p }));

// Streets: [x1, z1, x2, z2] centre lines, all ROAD_W wide.
export const ROAD_W = 0.26;
export const ROADS = [
  [-4.9, -0.85, 4.9, -0.85],                       // the avenue across the plaza
  [-1.32, -0.85, -1.32, -4.75], [1.32, -0.85, 1.32, -4.75],
  [-3.35, -0.85, -3.35, -3.7], [3.35, -0.85, 3.35, -3.7],
  [-3.35, -3.7, -1.32, -3.7], [3.35, -3.7, 1.32, -3.7],
  [-1.9, -0.85, -1.9, 1.2], [1.9, -0.85, 1.9, 1.2],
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
  const count = Math.min(PLOTS.length, 1 + Math.floor(total / 3));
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
  return plan;
}
