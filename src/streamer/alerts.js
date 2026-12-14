// Streamer Mode alerts: big moments of a Megacity match as { key, vars }, the same keys and
// variables the stream version (Twitch-Board-Games) sends, so the "Stream Board Games" Lumia
// Stream plugin turns them into Lumia alerts without any change (see docs/streamer-mode.md).
//
// Pure (no DOM, no Electron): used by the game page, the tests, and readable by a later port.
// Alerts only carry public information.

import { SQUARES, DISTRICTS, COUNCIL } from '../../games/megacity/logic.js';
import manifest from '../../games/megacity/manifest.json' with { type: 'json' };

// Every alert Streamer Mode can send. message = the default text, also the chat line when the
// game posts to Twitch chat itself (no Lumia). Copied from Twitch-Board-Games core/alert-list.js.
export const ALERTS = [
  { key: 'game_started', title: 'Game Started', chat: true,
    vars: ['players', 'playerCount', 'humanCount', 'botCount'],
    message: '{{gameName}} started: {{players}}' },
  { key: 'game_ended', title: 'Game Ended', chat: true,
    vars: ['result', 'winnerName', 'winnerSeat', 'winnerIsBot', 'ranking', 'playerCount', 'durationSeconds'],
    message: '{{winnerName}} won {{gameName}}!' },
  { key: 'game_stopped', title: 'Game Stopped', chat: false,
    vars: ['durationSeconds'],
    message: '{{gameName}} was stopped' },
  { key: 'megacity_takeover', title: 'Hostile Takeover', chat: true,
    vars: ['playerName', 'fromName', 'property', 'district', 'cost'],
    message: '{{playerName}} takes {{property}} from {{fromName}} for {{cost}} cr!' },
  { key: 'megacity_bankrupt', title: 'Bankruptcy', chat: true,
    vars: ['playerName', 'creditorName', 'amount', 'playersLeft'],
    message: '{{playerName}} is bankrupt!' },
  { key: 'megacity_wheel', title: 'Backer Wheel', chat: true,
    vars: ['playerName', 'tickets', 'totalTickets'],
    message: 'Backer Wheel: {{playerName}} gets double Payday!' },
  { key: 'megacity_council', title: 'City Council Event', chat: true,
    vars: ['event', 'eventText'],
    message: 'City Council: {{eventText}}' },
  { key: 'megacity_jackpot', title: 'Jackpot or Bust', chat: true,
    vars: ['playerName', 'call', 'result', 'win', 'amount'],
    message: '{{result}}! {{playerName}} {{amount}} cr' },
  { key: 'megacity_trade', title: 'Trade Accepted', chat: true,
    vars: ['playerName', 'partnerName', 'got', 'gave', 'cash'],
    message: 'Deal! {{playerName}} gets {{got}}, {{partnerName}} gets {{gave}}' },
  { key: 'megacity_stake', title: 'Stake Bought', chat: false,
    vars: ['playerName', 'targetName', 'cost', 'switched'],
    message: '{{playerName}} buys a stake in {{targetName}}' },
];

const byKey = new Map(ALERTS.map((a) => [a.key, a]));

// Title and message with the variables filled in. The plugin uses them to show an alert it does
// not know yet (as "Other Game Event"); the chat fallback posts the text.
export function alertText(key, vars = {}) {
  const a = byKey.get(key);
  if (!a) return { title: key, text: '' };
  const title = key.startsWith('megacity_') ? `${manifest.name}: ${a.title}` : a.title;
  return { title, text: a.message.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? '')) };
}

// The line the game posts in Twitch chat for an alert (only when no Lumia plugin took it), or null.
export function chatLine(key, vars) {
  if (!byKey.get(key)?.chat) return null;
  const { text } = alertText(key, vars);
  return text ? `🏙️ ${text}` : null;
}

// Variables every alert carries: game, gameName, mode, modeName.
export function commonVars(match) {
  return { game: manifest.id, gameName: manifest.name, mode: match?.mode?.id ?? '', modeName: match?.mode?.name ?? '' };
}

// Flat, plain values only (what Lumia and Streamer.bot accept).
export function withCommon(match, vars) {
  const all = { ...commonVars(match), ...vars };
  for (const [k, v] of Object.entries(all)) {
    if (v == null) all[k] = '';
    else if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') all[k] = String(v);
  }
  return all;
}

const sqName = (i) => SQUARES[i]?.name ?? `Square ${i}`;
const councilText = (e) => (COUNCIL[e.kind] ?? e.kind).replace('{district}', e.district != null ? DISTRICTS[e.district]?.name ?? '' : '');

export function startedAlert(match) {
  const ps = match.players;
  return { key: 'game_started', vars: withCommon(match, {
    players: ps.map((p) => p.name).join(', '),
    playerCount: ps.length,
    humanCount: ps.filter((p) => !p.bot).length,
    botCount: ps.filter((p) => p.bot).length,
  }) };
}

export function endedAlert(match, durationSeconds = '') {
  const res = match.results();
  const w = res[0];
  return { key: 'game_ended', vars: withCommon(match, {
    result: 'win',
    winnerName: w?.name ?? '',
    winnerSeat: w ? (manifest.seats.find((s) => s.id === w.seat)?.name ?? w.seat) : '',
    winnerIsBot: !!w?.bot,
    ranking: res.map((r) => r.name).join(', '),
    playerCount: res.length,
    durationSeconds,
  }) };
}

export function stoppedAlert(match, durationSeconds = '') {
  return { key: 'game_stopped', vars: withCommon(match, { durationSeconds }) };
}

// Alerts for the events of one move (Match#choose result.events). Same mapping as the stream
// version's games/megacity/alerts.js, with player names from the match.
export function moveAlerts(match, events) {
  const name = (g) => match.players[g]?.name ?? '';
  const out = [];
  for (const e of events ?? []) {
    let a = null;
    switch (e.type) {
      case 'takeover':
        a = { key: 'megacity_takeover', vars: { playerName: name(e.seat), fromName: name(e.from), property: sqName(e.sq), district: DISTRICTS[SQUARES[e.sq]?.district]?.name ?? '', cost: e.cost } };
        break;
      case 'bankrupt':
        a = { key: 'megacity_bankrupt', vars: { playerName: name(e.seat), creditorName: e.to >= 0 ? name(e.to) : '', amount: e.amount, playersLeft: match.state?.players?.filter((p) => !p.out).length ?? '' } };
        break;
      case 'wheel':
        a = { key: 'megacity_wheel', vars: { playerName: name(e.winner), tickets: e.tickets?.find((t) => t.seat === e.winner)?.n ?? 0, totalTickets: (e.tickets ?? []).reduce((s, t) => s + t.n, 0) } };
        break;
      case 'council':
        if (e.event) a = { key: 'megacity_council', vars: { event: e.event.kind, eventText: councilText(e.event) } };
        break;
      case 'coin':
        a = { key: 'megacity_jackpot', vars: { playerName: name(e.seat), call: e.call ? 'Tails' : 'Heads', result: e.flip ? 'Tails' : 'Heads', win: !!e.win, amount: e.win ? 200 : -100 } };
        break;
      case 'stake':
        a = { key: 'megacity_stake', vars: { playerName: name(e.seat), targetName: name(e.target), cost: e.cost, switched: !!e.switched } };
        break;
      case 'trade':
        a = { key: 'megacity_trade', vars: { playerName: name(e.seat), partnerName: name(e.rival), got: sqName(e.want), gave: sqName(e.give), cash: e.cash } };
        break;
    }
    if (a) out.push({ key: a.key, vars: withCommon(match, a.vars) });
  }
  return out;
}

// Twitch prediction outcomes: the players' names, at most 25 characters each and distinct
// (Twitch allows 2–10 outcomes). Same rule as the companion app's uniqueTitles().
export function predictionOutcomes(names) {
  const seen = new Set();
  return names.map((raw, i) => {
    // Lumia splits outcomes on commas, so names never carry one.
    const clean = String(raw).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    let t = clean.slice(0, 25) || `Player ${i + 1}`;
    for (let n = 2; seen.has(t.toLowerCase()); n++) t = `${clean.slice(0, 21)} (${n})`;
    seen.add(t.toLowerCase());
    return t;
  });
}

export const PREDICTION_TITLE = `Who wins ${manifest.name}?`.slice(0, 45);
