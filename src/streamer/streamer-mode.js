// Streamer Mode on the game page: tells the desktop app about the match (alerts for Lumia, the
// "Who wins?" prediction, chat lines when there is no Lumia). The desktop app decides where they
// go (desktop/streamer/service.js); this page never holds a Twitch token or the Lumia key.
//
// Used by src/local/app.js for games that run on this PC (hot-seat and hosting online). A joined
// online game runs on the host's PC, so the host's Streamer Mode covers it.
// In a browser tab (no desktop app) every call does nothing.

import { startedAlert, endedAlert, stoppedAlert, moveAlerts, alertText, chatLine, predictionOutcomes, PREDICTION_TITLE } from './alerts.js';

const bridge = typeof window !== 'undefined' ? window.megacityDesktop?.streamer ?? null : null;

let state = null;            // the desktop app's Streamer Mode state (no secrets)
const listeners = new Set();
let active = null;           // { match, startedAt, off, predicted }
let quiet = false;           // true while the rest of a match is simulated: no per-move alerts

export const streamerAvailable = () => !!bridge;
export const streamerState = () => state;
export function onStreamerState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const on = () => !!state?.config?.enabled;

function setState(s) {
  if (!s) return;
  state = s;
  for (const fn of listeners) { try { fn(state); } catch (err) { console.warn('[streamer]', err); } }
}

export async function initStreamerMode() {
  if (!bridge) return;
  bridge.onChange(setState);
  try { setState(await bridge.get()); } catch (err) { console.warn('[streamer] no state', err?.message); }
}

// Calls into the desktop app and keeps the latest state. Used by the settings tab too.
export async function streamerCall(name, ...args) {
  if (!bridge?.[name]) return null;
  const r = await bridge[name](...args);
  if (r && typeof r === 'object' && r.config) setState(r);
  return r;
}

function send({ key, vars }) {
  if (!on()) return;
  const { title, text } = alertText(key, vars);
  bridge.alert({ key, vars, title, text, chat: chatLine(key, vars) }).catch((err) => console.warn('[streamer] alert', err?.message));
}

const seconds = () => (active ? Math.round((Date.now() - active.startedAt) / 1000) : '');

// A match appears on the board (new, continued, or "Play again").
export function streamerMatchStarted(match) {
  if (!bridge) return;
  if (active) streamerMatchLeft();
  active = { match, startedAt: Date.now(), off: null, predicted: false };
  listen(match);
  send(startedAlert(match));
  if (on() && state.config.predictions && match.players.length >= 2 && match.players.length <= 10) {
    active.predicted = true;
    bridge.predict({ action: 'create', title: PREDICTION_TITLE, outcomes: predictionOutcomes(match.players.map((p) => p.name)) })
      .then((r) => { if (active && !r?.ok) active.predicted = false; })
      .catch(() => { if (active) active.predicted = false; });
  }
}

function listen(match) {
  active.off?.();
  active.match = match;
  active.off = match.on('move', (r) => { if (!quiet) for (const a of moveAlerts(match, r.events)) send(a); });
}

// "Watch instead" swaps in a copy of the same match: follow that one.
export function streamerFollow(match) { if (active) listen(match); }

// While the rest is simulated, thousands of moves happen at once: only the result is sent.
export function streamerQuiet(v) { quiet = !!v; }

// The match ended with a winner.
export function streamerMatchEnded(match) {
  if (!active) return;
  const { predicted } = active;
  send(endedAlert(match, seconds()));
  const winner = match.results()[0]?.g;
  if (predicted && Number.isInteger(winner)) bridge.predict({ action: 'resolve', index: winner }).catch(() => {});
  active.off?.();
  active = null;
}

// The game screen was left before the end (main menu, back to the lobby, a new game).
export function streamerMatchLeft() {
  if (!active) return;
  const { match, predicted } = active;
  send(stoppedAlert(match, seconds()));
  if (predicted) bridge.predict({ action: 'cancel' }).catch(() => {});
  active.off?.();
  active = null;
}
