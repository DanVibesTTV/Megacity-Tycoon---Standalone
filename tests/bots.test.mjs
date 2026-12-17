// Bot personalities (src/bots/personas.js + the bot section of games/megacity/logic.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../games/megacity/logic.js';
import { createRng } from '../core/rng.js';
import { Match } from '../src/local/match.js';
import { PERSONAS, resolveBots, botPersonaFor, personaById } from '../src/bots/personas.js';

const QUICK = { maxRounds: 8, trading: 'exchange' };

test('every persona has a unique name ending in Bot, and covers each focus × style once', () => {
  assert.equal(new Set(PERSONAS.map((p) => p.name)).size, PERSONAS.length);
  assert.ok(PERSONAS.every((p) => /Bot$/.test(p.name)));
  assert.equal(new Set(PERSONAS.map((p) => `${p.focus}-${p.style}`)).size, 9);
  assert.equal(personaById('district-aggressive').name, 'DistrictKingBot');
  assert.equal(personaById('type-aggressive').name, 'BusinessTycoonBot');
});

test('a seat without a persona plays exactly like a balanced, steady, normal bot (the classic bot)', () => {
  const classic = { focus: 'balanced', style: 'steady', level: 'normal' };
  for (let seed = 1; seed <= 6; seed++) {
    const g = createGame({ seats: ['a', 'b', 'c', 'd'], rng: createRng(seed), rules: QUICK });
    let n = 0;
    while (g.decision() && n++ < 4000) {
      const a = g.botChoice();
      // (A Glitch coin call is a coin flip from the game's RNG: asking twice gives two flips.)
      if (g.state.phase !== 'glitchCoin') assert.equal(g.botChoice({ personas: [classic, classic, classic, classic] }), a);
      g.apply(a);
    }
  }
});

test('botDecide explains itself without changing the game, and the same seed replays the same game', () => {
  const personas = PERSONAS.slice(0, 4).map((p, k) => ({ focus: p.focus, style: p.style, level: ['easy', 'normal', 'hard', 'easy'][k] }));
  const run = () => {
    const g = createGame({ seats: ['a', 'b', 'c', 'd'], rng: createRng(42), rules: QUICK });
    let explained = 0;
    while (g.decision()) {
      const before = JSON.stringify(g.state);
      const r = g.botDecide({ personas });
      if (g.state.phase === 'glitchCoin') { g.apply(r.index); continue; }
      assert.equal(JSON.stringify(g.state), before, 'botDecide never writes state');
      if (g.state.phase !== 'glitchCoin') assert.equal(g.botChoice({ personas }), r.index);
      if (['buy', 'build', 'takeover'].includes(g.state.phase)) { assert.ok(r.intent, `an intent for ${g.state.phase}`); explained++; }
      g.apply(r.index);
    }
    assert.ok(explained > 10);
    return JSON.stringify(g.state);
  };
  assert.equal(run(), run());
});

test('hard bots finish ahead of easy bots on average', () => {
  const place = { easy: 0, normal: 0, hard: 0 };
  const games = 60;
  for (let k = 0; k < games; k++) {
    const levels = ['hard', 'normal', 'easy', 'normal'];
    // Mixed lobbies, as people set them up. (With four identical balanced/steady bots, hard and normal
    // play almost the same and the order comes down to the seats.)
    const personas = levels.map((_, i) => ({ focus: ['district', 'type', 'balanced'][(i * 7 + k * 3) % 3], style: ['aggressive', 'steady', 'passive'][(i * 5 + k) % 3], level: levels[(i + k) % 4] }));
    const g = createGame({ seats: ['a', 'b', 'c', 'd'], rng: createRng(500 + k), rules: { maxRounds: 15, trading: 'payday', botPersonas: personas } });
    while (g.decision()) g.apply(g.botChoice());
    g.ranking().forEach((seat, pos) => { place[personas[seat].level] += pos / (personas[seat].level === 'normal' ? 2 : 1); });
  }
  assert.ok(place.hard < place.normal && place.normal < place.easy, JSON.stringify(place));
});

test('resolveBots settles random personalities, names bots after them and keeps typed names', () => {
  const out = resolveBots([
    { name: 'Dan', bot: false },
    { name: 'Bot Cyan', bot: true, persona: 'random' },
    { name: '', bot: true, persona: 'district-aggressive', level: 'hard' },
    { name: 'DistrictKingBot', bot: true, persona: 'district-aggressive' },
    { name: 'Bob the Bot', bot: true, persona: 'type-passive', level: 'easy' },
  ], () => 0);
  assert.equal(out[0].name, 'Dan');
  assert.ok(personaById(out[1].persona) && out[1].persona !== 'district-aggressive' && out[1].persona !== 'type-passive');
  assert.equal(out[1].name, personaById(out[1].persona).name);
  assert.deepEqual([out[2].name, out[2].level], ['DistrictKingBot', 'hard']);
  assert.deepEqual([out[3].name, out[3].level], ['DistrictKingBot 2', 'normal']);
  assert.deepEqual([out[4].name, out[4].level], ['Bob the Bot', 'easy']);
  assert.equal(botPersonaFor(out[0]), null);
  assert.deepEqual(botPersonaFor(out[2]), { focus: 'district', style: 'aggressive', level: 'hard' });
});

test('a match keeps bot personalities through save and resume, and logs what bots decide', () => {
  const players = resolveBots([
    { name: 'Dan', bot: true, persona: 'type-aggressive', level: 'hard' },
    { name: '', bot: true, persona: 'district-passive', level: 'easy' },
    { name: '', bot: true },
  ], () => 0);
  const m = Match.create({ players, modeId: 'quick', seed: 7 });
  assert.deepEqual(m.players.map((p) => p.level), ['hard', 'easy', 'normal']);
  let seen = 0;
  m.on('thought', () => seen++);
  for (let k = 0; k < 120 && !m.over; k++) m.choose(m.botMove().index);
  assert.ok(seen > 0 && m.thoughts.length === seen);
  const t = m.thoughts.find((x) => x.intent);
  assert.ok(t.name && t.pick && t.plan, JSON.stringify(t));
  assert.ok(!/\b(Pink|Cyan|Lime)\b/.test(m.thoughts.map((x) => x.intent + x.pick).join(' ')), 'thoughts use player names');
  const again = Match.resume(m.save());
  assert.deepEqual(again.players.map((p) => [p.persona, p.level]), m.players.map((p) => [p.persona, p.level]));
  assert.equal(again.autoChoice(), m.autoChoice());
});
