import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, MODES } from '../src/local/match.js';
import { HistoryStore, totals, perRound, leadInfo, peak, HISTORY_LIMIT } from '../src/local/history.js';

const bots = (n) => Array.from({ length: n }, (_, k) => ({ name: `B${k}`, bot: true }));
const playOut = (m) => { while (m.decision()) m.step(); return m; };
const memStorage = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }; };

test('every cash change lands in a cash flow category, in every mode', () => {
  for (const mode of MODES) {
    for (const seed of [3, 11]) {
      const m = playOut(Match.create({ players: bots(4), modeId: mode.id, seed }));
      const e = m.history.finish();
      const end = e.points[e.points.length - 1];
      e.players.forEach((_, g) => {
        const sum = Object.values(totals(e, g)).reduce((a, b) => a + b, 0);
        assert.equal(sum, end.cash[g] - e.points[0].cash[g], `${mode.id} seed ${seed} player ${g}`);
        assert.equal(perRound(e, g).length, e.rounds);
      });
      if (mode.rules?.maxRounds) assert.equal(e.rounds, mode.rules.maxRounds);
      assert.deepEqual(e.points.map((p) => p.round), Array.from({ length: e.rounds + 1 }, (_, k) => k));
      assert.equal(e.ranking[0], m.results()[0].g);
      assert.ok(leadInfo(e).led.reduce((a, b) => a + b, 0) === e.rounds);
      assert.ok(peak(e).value >= end.net[e.ranking[0]]);
    }
  }
});

test('the record carries on through save and continue', () => {
  const a = Match.create({ players: bots(3), modeId: 'quick', seed: 42 });
  const b = Match.create({ players: bots(3), modeId: 'quick', seed: 42 });
  for (let k = 0; k < 250; k++) { a.step(); b.step(); }
  const resumed = Match.resume(JSON.parse(JSON.stringify(b.save())));
  b.history.dispose();
  playOut(a);
  playOut(resumed);
  const ea = a.history.finish();
  const eb = resumed.history.finish();
  assert.deepEqual(eb.points, ea.points);
  assert.deepEqual(eb.flows, ea.flows);
  assert.deepEqual(eb.highlights, ea.highlights);
});

test('HistoryStore keeps the last games, newest first, and can be cleared or turned off', () => {
  const store = new HistoryStore(memStorage());
  for (let k = 0; k < HISTORY_LIMIT + 3; k++) store.add({ id: `g${k}`, n: k });
  assert.equal(store.list().length, HISTORY_LIMIT);
  assert.equal(store.list()[0].id, `g${HISTORY_LIMIT + 2}`);
  assert.ok(store.remove('g12'));
  assert.equal(store.get('g12'), null);
  store.setEnabled(false);
  assert.equal(store.add({ id: 'off' }), false);
  assert.equal(store.get('off'), null);
  store.setEnabled(true);
  store.clear();
  assert.deepEqual(store.list(), []);
  assert.equal(store.enabled, true);
});

test('HistoryStore drops the oldest games when storage is full', () => {
  const mem = memStorage();
  const tight = { ...mem, setItem: (k, v) => { if (v.length > 400) throw new Error('quota'); mem.setItem(k, v); } };
  const store = new HistoryStore(tight);
  for (let k = 0; k < 6; k++) assert.ok(store.add({ id: `g${k}`, pad: 'x'.repeat(100) }));
  assert.ok(store.list().length < 6);
  assert.equal(store.list()[0].id, 'g5');
});
