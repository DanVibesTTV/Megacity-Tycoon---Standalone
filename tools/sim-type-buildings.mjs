// Experiment: commercial type buildings + type permits (rules typeBuildings*). One variant, mode and line-up per run, JSON out.
// node tools/sim-type-buildings.mjs <off|A|Anoimm|B|C|Ccheap> <full|classic> <district,type,...> <games>
import { createGame, SQUARES, DISTRICT_SQUARES } from '../games/megacity/logic.js';
import { createRng } from '../core/rng.js';
const [variant, mode, lu, gamesS] = process.argv.slice(2);
const V = {
  off: {},
  A: { typeBuildings: true },
  Anoimm: { typeBuildings: true, comImmune: false },
  B: { typeBuildings: true, comScope: 'type', comMult: [1.25, 1.5, 2] },
  C: { typeBuildings: true, comPart: 'tier' },
  Ccheap: { typeBuildings: true, comPart: 'tier', comScope: 'type', comMult: [1.5, 2, 3] },
};
const MODES = { full: { maxRounds: 15, trading: 'payday' }, classic: { maxRounds: 0, trading: 'both', rejoin: false } };
const SEATS = ['red', 'blue', 'green', 'yellow', 'violet', 'orange'];
const profiles = lu.split(',');
const games = Number(gamesS);
const out = [];
for (let k = 1; k <= games; k++) {
  const seed = k * 7919; const n = profiles.length; const shift = seed % n;
  const order = profiles.map((_, j) => profiles[(j + shift) % n]);
  const g = createGame({ seats: SEATS.slice(0, n), rng: createRng(seed), rules: { ...MODES[mode], ...V[variant], botProfiles: order } });
  g.setBackers(order.map((_, j) => (seed * 7 + j * 3) % 5));
  const m = { takeovers: 0, maxFee: 0, permits: 0, coms: 0, lvl3: 0, comLost: 0, firstBank: null, leader10: null, blockedRounds: 0, decisions: 0, comBy: {} };
  let lastRound = 0;
  while (g.decision() && m.decisions < 200000) {
    const { events } = g.apply(g.botChoice()); m.decisions++;
    const sv = g.sideVote(); if (sv) events.push(...g.side('vote', { id: sv.id, index: sv.fallback }).events);
    const s = g.state;
    if (m.leader10 == null && s.round >= 10) m.leader10 = g.ranking()[0];
    if (s.round !== lastRound) {
      lastRound = s.round;
      // a level-3 site sitting in a district where one rival holds the other 3 squares
      if (s.com) for (let d = 0; d < 8; d++) {
        const sq = DISTRICT_SQUARES[d];
        for (const i of sq) if (s.com[i] >= 3 && s.owner[i] >= 0) {
          const others = sq.filter((j) => j !== i).map((j) => s.owner[j]);
          if (others[0] >= 0 && others[0] !== s.owner[i] && others.every((o) => o === others[0])) m.blockedRounds++;
        }
      }
    }
    for (const e of events) {
      if (e.type === 'takeover') m.takeovers++;
      if (e.type === 'pay' && e.why === 'fee') m.maxFee = Math.max(m.maxFee, e.amount);
      if (e.type === 'tpermit') m.permits++;
      if (e.type === 'commercial') { m.coms++; if (e.level === 3) m.lvl3++; const p = order[e.seat]; m.comBy[p] = (m.comBy[p] ?? 0) + 1; }
      if (e.type === 'comLost') m.comLost++;
      if (e.type === 'bankrupt' && m.firstBank == null) m.firstBank = g.state.round;
    }
  }
  const top = g.ranking()[0];
  out.push({ winner: order[top], rounds: g.state.round, finished: !g.decision(), ...m, leader10: m.leader10 == null ? null : (m.leader10 === top ? 1 : 0) });
}
console.log(JSON.stringify({ variant, mode, lu, games, out }));
