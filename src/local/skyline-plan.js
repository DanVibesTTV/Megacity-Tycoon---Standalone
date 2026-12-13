// How the plaza skyline (src/local/city-skyline.js) should look for a game state: which plots
// have towers, whose they are and how many floors they have. No three.js here, so it is testable
// under node and reusable by another engine.

// [x, z, cells across, cells deep, most floors]: in the order they are built. The back of the
// plaza takes the tall ones; the front ones stay low (the camera looks over them).
export const PLOTS = [
  [0.6, -3.1, 2, 2, 7], [-0.6, -2.4, 2, 2, 6], [1.8, -2.3, 2, 2, 6], [-1.8, -3.1, 2, 2, 6], [-2.9, -2.2, 2, 1, 4],
  [2.9, -2.9, 2, 1, 4], [1.1, -1.45, 1, 1, 3], [-1.2, -1.35, 1, 1, 3], [3.9, -1.3, 1, 1, 3], [-3.9, -1.2, 1, 1, 3],
];

// What the board says the skyline should look like: [{ plot, seat (-1: nobody), floors }].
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
      for (const t of mine) if (budget > 0 && t.floors < PLOTS[t.plot][4]) { t.floors++; budget--; grown = true; }
    }
    plan.push(...mine);
  }
  return plan;
}
