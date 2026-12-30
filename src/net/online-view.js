// The online screens on the main menu: Host a game (invite code, who joined, Kick, bots, mode,
// Start) and Join with a code (then the same lobby, waiting for the host to start).
// The game itself is played on the normal game screen (src/local/app.js).

import { OnlineHost } from './host.js';
import { OnlineClient, clientIdFor } from './client.js';
import { RelayHost, RelayClient, DEFAULT_RELAY } from './relay-transport.js';
import { cleanCode, formatCode } from './transport.js';
import { DirectHost, DirectClient } from './direct.js';
import { MODES, MIN_PLAYERS, MAX_PLAYERS } from '../local/match.js';
import { PERSONAS, LEVELS } from '../bots/personas.js';

// A lobby bot's personality and difficulty (the host changes them before the start).
function botSelects(s) {
  const e = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<span class="bot-opts o-bot-opts">
    <select class="persona" aria-label="Bot personality">${PERSONAS.map((p) => `<option value="${p.id}" ${p.id === s.persona ? 'selected' : ''} title="${e(p.blurb)}">${e(p.name)} · ${e(p.style.charAt(0).toUpperCase() + p.style.slice(1))}</option>`).join('')}</select>
    <select class="level" aria-label="Bot difficulty">${LEVELS.map((l) => `<option value="${l.id}" ${l.id === s.level ? 'selected' : ''}>${e(l.name)}</option>`).join('')}</select>
  </span>`;
}

const PREFS_KEY = 'megacity.online.v1';
const LINK_TEXT = { direct: 'direct link', trying: 'connecting directly…', relay: 'via the server' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function onlinePrefs() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)); } catch { /* none yet */ }
  return { name: String(p?.name ?? '').slice(0, 20), server: String(p?.server ?? '').trim() };
}
function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* blocked */ } }
const serverOf = (p) => p.server || DEFAULT_RELAY;

// el: the menu element. version: this game's version (must fit the host's: src/net/version.js).
// onHostStart(host, match) / onClientStart(client): the game screen takes over.
// onExit(): back to the main menu. toast(text): a short message.
export function createOnlineScreens({ el, version, toast, onHostStart, onClientStart, onExit }) {
  let host = null;
  let client = null;
  let offs = [];
  const unlisten = () => { offs.forEach((off) => off()); offs = []; };

  function card(inner) {
    el.innerHTML = `<div class="menu-card online">${inner}</div>`;
    el.hidden = false;
  }

  function nameAndServer(p) {
    return `
      <label class="field"><span>Your name</span><input class="o-name" maxlength="20" value="${esc(p.name)}" placeholder="Player"></label>
      <details class="o-adv" ${p.server ? 'open' : ''}><summary>Server</summary>
        <label class="field"><span>Server address</span><input class="o-server" value="${esc(p.server)}" placeholder="${esc(DEFAULT_RELAY)}" spellcheck="false"></label>
        <p class="note">Leave empty for the usual server. For games on your home network, one PC can run its own (npm run relay) and everyone enters ws://that-PC's-address:8791.</p>
      </details>`;
  }
  function readPrefs() {
    const p = { name: el.querySelector('.o-name')?.value.trim().slice(0, 20) ?? '', server: el.querySelector('.o-server')?.value.trim() ?? '' };
    savePrefs(p);
    return p;
  }

  // ── Host ──

  function hostSetup() {
    unlisten();
    const p = onlinePrefs();
    card(`
      <h2>Host an online game</h2>
      <p class="tag">Your PC runs the game. You get a 6-digit code to send to your friends; they type it in under Join with a code.</p>
      ${nameAndServer(p)}
      <p class="o-error" hidden></p>
      <div class="row-actions"><button class="o-back">Back</button><span class="grow"></span><button class="o-open primary">Get an invite code</button></div>`);
    el.querySelector('.o-back').onclick = () => onExit();
    el.querySelector('.o-open').onclick = async (e) => {
      const prefs = readPrefs();
      e.target.disabled = true;
      e.target.textContent = 'Connecting…';
      const h = new OnlineHost({ transport: new DirectHost(new RelayHost({ server: serverOf(prefs) })), hostName: prefs.name || 'Host', version });
      try {
        await h.open();
      } catch (err) {
        showError(`Couldn't open a game: ${err.message}.`);
        e.target.disabled = false;
        e.target.textContent = 'Get an invite code';
        return;
      }
      host = h;
      hostLobby();
    };
  }

  function hostLobby() {
    unlisten();
    const h = host;
    offs.push(h.on('change', () => { if (!h.playing) renderHostLobby(); }));
    offs.push(h.on('closed', ({ reason }) => {
      if (h.playing) return; // the game screen handles it
      toast(`The connection to the server was lost (${reason}).`);
      leaveHost();
    }));
    renderHostLobby();
  }

  function renderHostLobby() {
    const h = host;
    const lobby = h.lobby();
    const joined = lobby.seats.filter((s) => s.kind === 'player').length;
    card(`
      <h2>Online game · invite code</h2>
      <div class="o-code"><b>${esc(formatCode(h.code))}</b><button class="o-copy" title="Copy the code">Copy</button></div>
      <p class="tag">Send this code to your friends. They choose Join with a code and type it in. ${joined ? '' : 'Nobody has joined yet.'}</p>
      <div class="modes">${MODES.map((m) => `
        <button class="mode ${m.id === lobby.modeId ? 'on' : ''}" data-mode="${m.id}"><b>${esc(m.name)}</b><small>${esc(m.description)}</small></button>`).join('')}
      </div>
      <div class="players">${lobby.seats.map((s) => `
        <div class="player-row o-seat" data-id="${s.id}">
          <button class="swatch" title="Change colour" style="--c:${esc(s.color)}"></button>
          <div class="o-who"><b>${esc(s.name)}</b>${s.kind === 'bot' && s.persona ? botSelects(s) : ''}<small>${s.kind === 'host' ? 'you (host)' : s.kind === 'bot' ? 'bot' : s.connected ? `joined · ${LINK_TEXT[h.linkOf(s.id)] ?? 'connected'}` : 'connecting…'}</small></div>
          ${s.kind === 'player' ? '<button class="o-kick" title="Remove this player from the game">Kick</button>' : s.kind === 'bot' ? '<button class="o-unbot" title="Remove this bot">Remove</button>' : '<span></span>'}
        </div>`).join('')}
      </div>
      <div class="row-actions">
        <button class="o-leave">Close game</button>
        <button class="o-bot" ${lobby.seats.length >= MAX_PLAYERS ? 'disabled' : ''}>+ Add bot</button>
        <span class="grow"></span>
        <button class="o-start primary" ${lobby.seats.length < MIN_PLAYERS ? 'disabled' : ''}>Start game</button>
      </div>
      <p class="note">Players who join take a free seat (or a bot's, when all ${MAX_PLAYERS} are taken). If someone drops out during the game, a bot plays for them until they rejoin with the same code.</p>`);
    el.querySelector('.o-copy').onclick = () => {
      navigator.clipboard?.writeText(h.code).then(() => toast('Code copied.'), () => toast(`The code is ${formatCode(h.code)}.`));
    };
    el.querySelector('.o-leave').onclick = () => leaveHost();
    el.querySelector('.o-bot').onclick = () => h.addBot();
    el.querySelector('.o-start').onclick = () => {
      unlisten();
      const match = h.start();
      onHostStart(h, match);
    };
    el.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => h.setMode(b.dataset.mode); });
    el.querySelectorAll('.o-seat').forEach((row) => {
      const id = Number(row.dataset.id);
      row.querySelector('.swatch').onclick = () => h.cycleColour(id);
      const kick = row.querySelector('.o-kick');
      if (kick) kick.onclick = () => h.kick(id);
      const unbot = row.querySelector('.o-unbot');
      if (unbot) unbot.onclick = () => h.removeBot(id);
      row.querySelector('select.persona')?.addEventListener('change', (e) => h.setBot(id, { persona: e.target.value }));
      row.querySelector('select.level')?.addEventListener('change', (e) => h.setBot(id, { level: e.target.value }));
    });
  }

  function leaveHost() {
    unlisten();
    host?.close();
    host = null;
    onExit();
  }

  // ── Join ──

  function joinSetup(prefill = '') {
    unlisten();
    const p = onlinePrefs();
    card(`
      <h2>Join with a code</h2>
      <p class="tag">Type in the 6-digit code from the friend who hosts the game.</p>
      <label class="field"><span>Invite code</span><input class="o-code-in" inputmode="numeric" maxlength="7" placeholder="123 456" value="${esc(prefill)}" autocomplete="off"></label>
      ${nameAndServer(p)}
      <p class="o-error" hidden></p>
      <div class="row-actions"><button class="o-back">Back</button><span class="grow"></span><button class="o-join primary">Join</button></div>`);
    const input = el.querySelector('.o-code-in');
    input.focus();
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('.o-join').click(); });
    el.querySelector('.o-back').onclick = () => onExit();
    el.querySelector('.o-join').onclick = async (e) => {
      const code = cleanCode(input.value);
      if (!code) return showError('An invite code has 6 digits.');
      const prefs = readPrefs();
      e.target.disabled = true;
      e.target.textContent = 'Joining…';
      const c = new OnlineClient({ transport: new DirectClient(new RelayClient({ server: serverOf(prefs) })), name: prefs.name || 'Player', clientId: clientIdFor(), version });
      try {
        await c.join(code);
      } catch (err) {
        c.leave();
        showError(friendly(err.message));
        e.target.disabled = false;
        e.target.textContent = 'Join';
        return;
      }
      client = c;
      clientLobby();
    };
  }

  function clientLobby() {
    unlisten();
    const c = client;
    offs.push(c.on('lobby', () => { if (!c.playing) renderClientLobby(); }));
    offs.push(c.on('starting', () => { unlisten(); onClientStart(c); }));
    offs.push(c.on('closed', ({ reason }) => {
      unlisten();
      client = null;
      if (reason !== 'left') toast(reason === 'kicked' ? 'The host removed you from the game.' : reason === 'host left' ? 'The host closed the game.' : `Disconnected: ${reason}.`);
      onExit();
    }));
    if (c.queue.some((m) => m.t === 'start')) { unlisten(); onClientStart(c); return; } // rejoined a running game
    renderClientLobby();
  }

  function renderClientLobby() {
    const c = client;
    const lobby = c.lobby;
    const mode = MODES.find((m) => m.id === lobby?.modeId);
    card(`
      <h2>Online game</h2>
      <p class="tag">${lobby ? `Mode: <b>${esc(mode?.name ?? lobby.modeId)}</b>. ` : ''}Waiting for the host to start the game…</p>
      <div class="players">${(lobby?.seats ?? []).map((s) => `
        <div class="player-row o-seat ${s.id === c.you ? 'me' : ''}">
          <span class="swatch" style="--c:${esc(s.color)}"></span>
          <div class="o-who"><b>${esc(s.name)}</b><small>${s.id === c.you ? 'you' : s.kind === 'host' ? 'host' : s.kind === 'bot' ? 'bot' : 'joined'}</small></div>
          <span></span>
        </div>`).join('')}
      </div>
      <div class="row-actions"><button class="o-leave">Leave</button><span class="grow"></span></div>`);
    el.querySelector('.o-leave').onclick = () => { const x = client; client = null; unlisten(); x.leave(); onExit(); };
  }

  function showError(text) {
    const e = el.querySelector('.o-error');
    if (!e) return toast(text);
    e.textContent = text;
    e.hidden = false;
  }

  return {
    hostSetup,
    joinSetup,
    // Back to the lobby after a game.
    hostLobby(h) { host = h; hostLobby(); },
    clientLobby(c) { client = c; clientLobby(); },
    get busy() { return !!(host || client); },
    // The game screen ended the online game (Main menu).
    forget() { unlisten(); host = null; client = null; },
  };
}

function friendly(reason) {
  const r = String(reason ?? '');
  if (/no game with that code/.test(r)) return 'No game with that code. Check the digits, or ask the host for a new code.';
  if (/kicked|removed/.test(r)) return 'The host removed you from this game.';
  if (/could not reach/.test(r)) return "Couldn't reach the server. Check your internet connection (or the server address).";
  return r.endsWith('.') ? r : `${r}.`;
}
