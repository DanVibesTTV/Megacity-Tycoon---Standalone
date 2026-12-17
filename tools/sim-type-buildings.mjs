// Commercial buildings (rules commercial, comPermitCost, comCosts, comMult): win rates, game length,
// takeovers, snowball, with and without. One variant, mode and line-up per run, JSON out.
//   node tools/sim-type-buildings.mjs <variant> <full|classic> <district,type,...> <games>
// variant: off | on | key=value;key=value (e.g. "comMult=1.5,2;comPermitCost=250")
import { createGame } from '../games/megacity/logic.js';
import { createRng } from '../core/rng.js';

const [variant, mode, lu, gamesS] = process.argv.slice(2);
const parse = (v) => (v.includes(',') ? v.split(',').map(Number) : Number.isNaN(Number(v)) ? v : Number(v));
const rules = variant === 'off' ? { commercial: false } : variant === 'on' ? {}
  : Object.fromEntries(variant.split(';').map((kv) => { const [k, v] = kv.split('='); return [k, parse(v)]; }));
const MODES = { full: { maxRounds: 15, trading: 'payday' }, classic: { maxRounds: 0, trading: 'both', rejoin: false } };
const SEATS = ['red', 'blue', 'green', 'yellow', 'violet', 'orange'];
const profiles = lu.split(',');
const out = [];
for (let k = 1; k <= Number(gamesS); k++) {
  const seed = k * 7919; const n = profiles.length; const shift = seed % n;
  const order = profiles.map((_, j) => profiles[(j + shift) % n]);
  const g = createGame({ seats: SEATS.slice(0, n), rng: createRng(seed), rules: { ...MODES[mode], ...rules, botProfiles: order } });
  g.setBackers(order.map((_, j) => (seed * 7 + j * 3) % 5));
  const m = { takeovers: 0, comTakeovers: 0, maxFee: 0, permits: 0, coms: 0, upgrades: 0, leader10: null, decisions: 0 };
  while (g.decision() && m.decisions < 200000) {
    const { events } = g.apply(g.botChoice()); m.decisions++;
    const sv = g.sideVote(); if (sv) events.push(...g.side('vote', { id: sv.id, index: sv.fallback }).events);
    if (m.leader10 == null && g.state.round >= 10) m.leader10 = g.ranking()[0];
    for (const e of events) {
      if (e.type === 'takeover') { m.takeovers++; if (g.state.com?.[e.sq]) m.comTakeovers++; }
      if (e.type === 'pay' && e.why === 'fee') m.maxFee = Math.max(m.maxFee, e.amount);
      if (e.type === 'comPermit') m.permits++;
      if (e.type === 'commercial') { m.coms++; if (e.level === 2) m.upgrades++; }
    }
  }
  const top = g.ranking()[0];
  out.push({ winner: order[top], rounds: g.state.round, finished: !g.decision(), ...m, leader10: m.leader10 == null ? null : (m.leader10 === top ? 1 : 0) });
}
console.log(JSON.stringify({ variant, mode, lu, games: Number(gamesS), out }));
