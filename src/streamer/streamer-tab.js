// The "Streamer Mode" tab of the settings window (src/settings/settings.js): turn it on, connect
// Lumia Stream (API key in a password-style field with a show/hide eye), log in with Twitch as the
// streamer and optionally a bot account. Changes are saved at once (no Apply), in the desktop app.
//
// The Lumia key is never put into the page's HTML: the field is filled with .value after
// rendering, and the saved key only comes back from the desktop app when the eye is clicked.

import { streamerAvailable, streamerState, streamerCall } from './streamer-mode.js';
import { PREDICTION_SECONDS } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let keyDraft = '';      // what is in the key field (typed, pasted or revealed)
let keyShown = false;   // eye open: the field shows plain text
let message = null;     // { ok, text } after a button
let rerender = () => {};

const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 3l18 18M10.6 5.1A11 11 0 0 1 12 5c7 0 11 7 11 7a18 18 0 0 1-3.2 4.1M6.6 6.6A18 18 0 0 0 1 12s4 7 11 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

export function setStreamerRerender(fn) { rerender = fn; }

// Forget what was typed when the settings window closes.
export function resetStreamerTab() { keyDraft = ''; keyShown = false; message = null; }

const dot = (kind) => `<i class="streamer-dot ${kind}"></i>`;

function lumiaApiLine(s) {
  const api = s.lumia.api;
  if (!s.lumia.hasKey) return `${dot('off')}No API key yet`;
  if (api.state === 'connected') return `${dot('ok')}Connected to Lumia Stream`;
  if (api.state === 'connecting') return `${dot('wait')}Connecting…`;
  if (api.state === 'error') return `${dot('bad')}${esc(api.detail || 'Not connected')}`;
  return `${dot('off')}Not connected (Streamer Mode is off)`;
}

function pluginLine(s) {
  const p = s.lumia.plugin;
  if (p.state === 'found') return `${dot('ok')}Stream Board Games plugin found${p.version ? ` (v${esc(p.version)})` : ''}`;
  if (p.state === 'missing') return `${dot('bad')}Plugin not found${p.detail ? ` (${esc(p.detail)})` : ''}. In Lumia, install <b>Stream Board Games</b> and turn it on; its port must match the Plugin port under Advanced. Checked again every 10 seconds.`;
  return `${dot('wait')}Looking for the plugin…`;
}

function accountHtml(s, which) {
  const a = s.twitch[which];
  const bot = which === 'bot';
  const label = bot ? 'Bot account' : 'Streamer account';
  if (a.state === 'logging-in' && a.code) {
    return `
      <div class="settings-row streamer-account"><span>${label}</span>
        <span class="streamer-code">
          <span>Go to <b>${esc(a.code.verification_uri.replace(/^https:\/\/(www\.)?/, '').split('?')[0])}</b> and enter</span>
          <b class="streamer-code-value" aria-label="Login code">${esc(a.code.user_code)}</b>
          <span class="streamer-buttons">
            ${bot ? `<button data-streamer="copy-link" data-which="bot">Copy link</button>` : `<button class="primary" data-streamer="open-link" data-which="main">Open page</button>`}
            <button data-streamer="copy-code" data-which="${which}">Copy code</button>
            <button data-streamer="cancel" data-which="${which}">Cancel</button>
          </span>
        </span>
      </div>
      ${bot ? '<p class="settings-hint">Open the link in a <b>private window</b> and log in there as the bot, so the login is not your streaming account.</p>' : '<p class="settings-hint">Waiting for Twitch… the page shows what Megacity Tycoon may do (chat messages and predictions).</p>'}`;
  }
  const connected = a.state === 'connected' && a.login;
  const disabled = (!s.config.enabled || !s.hasClientId || (bot && s.twitch.main.state !== 'connected')) ? 'disabled' : '';
  return `
      <div class="settings-row streamer-account"><span>${label}${bot ? ' <small>(optional)</small>' : ''}</span>
        <span class="streamer-buttons">
          ${connected ? `<span class="streamer-login">${dot('ok')}${esc(a.login)}</span><button data-streamer="logout" data-which="${which}">Log out</button>`
            : `<button class="streamer-twitch" data-streamer="login" data-which="${which}" ${disabled}>${bot ? 'Connect bot account' : 'Log in with Twitch'}</button>`}
        </span>
      </div>
      ${a.detail ? `<p class="settings-hint streamer-warn">${esc(a.detail)}</p>` : ''}
      ${!connected && bot ? '<p class="settings-hint">Posts the game\'s chat messages under another name. Without it they come from your account.</p>' : ''}`;
}

const ROUTE = {
  alerts: { lumia: 'Lumia Stream (plugin)', waiting: 'waiting for the Lumia plugin', off: 'off' },
  chat: { lumia: 'through Lumia Stream', twitch: 'from your Twitch login', none: 'nowhere yet (connect Lumia or log in)', off: 'off' },
  predictions: { lumia: 'through Lumia Stream', twitch: 'your Twitch login', none: 'nowhere yet (connect Lumia or log in)', off: 'off' },
};

export function streamerPaneHtml() {
  if (!streamerAvailable()) {
    return `<section><h3>Streamer Mode</h3>
      <p class="settings-hint">Streamer Mode (Lumia Stream alerts, Twitch predictions and chat) is part of the desktop app. Start the game with the Megacity Tycoon app to use it.</p></section>`;
  }
  const s = streamerState();
  if (!s) return '<p class="settings-hint">Loading…</p>';
  const c = s.config;
  const off = c.enabled ? '' : 'disabled';
  return `
    <label class="settings-row settings-check"><span>Streamer Mode</span>
      <span><input type="checkbox" data-streamer-set="enabled" ${c.enabled ? 'checked' : ''}> Send alerts and predictions to my stream</span>
    </label>
    <p class="settings-hint">Game moments (takeovers, bankruptcies, the winner…) become Lumia Stream alerts, and viewers can bet on the winner in a Twitch prediction with the players' names. Off: the game never connects to Twitch or Lumia.</p>
    ${s.secure ? '' : '<p class="settings-hint streamer-warn">This PC offers no secure key storage, so the Lumia key and Twitch logins are kept only until you close the game.</p>'}

    <section class="streamer-section${c.enabled ? '' : ' off'}">
      <h3>Lumia Stream</h3>
      <div class="settings-row"><span>API key</span>
        <span class="streamer-key">
          <span class="streamer-secret">
            <input id="streamer-lumia-key" type="${keyShown ? 'text' : 'password'}" autocomplete="off" spellcheck="false" autocapitalize="off"
              placeholder="${s.lumia.hasKey ? 'Saved. Paste a new key to replace it' : 'Lumia → Settings → API'}" aria-label="Lumia API key" ${off}>
            <button class="streamer-eye" data-streamer="eye" title="${keyShown ? 'Hide key' : 'Show key'}" aria-label="${keyShown ? 'Hide key' : 'Show key'}" aria-pressed="${keyShown}" ${off}>${keyShown ? EYE_OFF : EYE}</button>
          </span>
          <button class="primary" data-streamer="save-key" ${off}>Save</button>
          ${s.lumia.hasKey ? `<button data-streamer="remove-key" ${off}>Remove</button>` : ''}
        </span>
      </div>
      <p class="settings-hint streamer-status">${lumiaApiLine(s)}<br>${c.enabled ? pluginLine(s) : `${dot('off')}Plugin: checked when Streamer Mode is on`}</p>
      <label class="settings-row settings-check"><span>Alerts</span>
        <span><input type="checkbox" data-streamer-set="alerts" ${c.alerts ? 'checked' : ''} ${off}> Send game moments to Lumia as alerts</span>
      </label>
      <div class="settings-row"><span>Check the connection</span><button data-streamer="test" ${off}>Send a test alert</button></div>
    </section>

    <section class="streamer-section${c.enabled ? '' : ' off'}">
      <h3>Twitch</h3>
      <p class="settings-hint">Needed only without Lumia Stream: the game then runs the prediction and posts in chat itself.</p>
      ${s.hasClientId ? '' : '<p class="settings-hint streamer-warn">No Twitch app is set up for this build: add a client ID under Advanced.</p>'}
      ${accountHtml(s, 'main')}
      ${accountHtml(s, 'bot')}
      <label class="settings-row settings-check"><span>Chat messages</span>
        <span><input type="checkbox" data-streamer-set="chat" ${c.chat ? 'checked' : ''} ${off}> Post game moments in chat when the Lumia plugin isn't there</span>
      </label>
    </section>

    <section class="streamer-section${c.enabled ? '' : ' off'}">
      <h3>Predictions</h3>
      <label class="settings-row settings-check"><span>"Who wins?"</span>
        <span><input type="checkbox" data-streamer-set="predictions" ${c.predictions ? 'checked' : ''} ${off}> Start a prediction with the players' names at the start of each game</span>
      </label>
      <label class="settings-row"><span>Voting time</span>
        <select data-streamer-set="predictionSeconds" ${off || (c.predictions ? '' : 'disabled')}>${PREDICTION_SECONDS.map((v) => `<option value="${v}" ${c.predictionSeconds === v ? 'selected' : ''}>${v < 60 ? `${v} seconds` : `${v / 60} minute${v === 60 ? '' : 's'}`}</option>`).join('')}</select>
      </label>
      <p class="settings-hint">Twitch predictions need an Affiliate or Partner channel. Paid out to the winner's name when the game ends, refunded if you leave the game early.</p>
    </section>

    ${c.enabled ? `<p class="settings-hint streamer-routes">Right now: alerts → ${esc(ROUTE.alerts[s.routes.alerts])} · chat → ${esc(ROUTE.chat[s.routes.chat])} · predictions → ${esc(ROUTE.predictions[s.routes.predictions])}</p>` : ''}
    ${message || s.last ? `<p class="settings-hint ${((message ?? s.last).ok ? 'streamer-ok' : 'streamer-warn')}" aria-live="polite">${esc((message ?? s.last).text)}</p>` : ''}

    <details class="streamer-advanced">
      <summary>Advanced</summary>
      <label class="settings-row"><span>Lumia API port</span><input type="number" min="1024" max="65535" data-streamer-set="lumiaApiPort" value="${c.lumiaApiPort}"></label>
      <label class="settings-row"><span>Plugin port</span><input type="number" min="1024" max="65535" data-streamer-set="lumiaPluginPort" value="${c.lumiaPluginPort}"></label>
      <label class="settings-row"><span>Twitch client ID</span><input type="text" spellcheck="false" data-streamer-set="twitchClientId" value="${esc(c.twitchClientId)}" placeholder="${s.clientIdBuiltIn ? 'Built-in' : ''}"></label>
      <p class="settings-hint">Only change these if Lumia or the plugin use other ports, or to log in through your own Twitch app (a Public client from dev.twitch.tv).</p>
    </details>`;
}

// After the pane's HTML is in place: the key field gets its value without it being in the HTML.
export function afterStreamerRender(root) {
  const input = root.querySelector('#streamer-lumia-key');
  if (input) input.value = keyDraft;
}

export function handleStreamerInput(el) {
  if (el.id === 'streamer-lumia-key') keyDraft = el.value;
}

export async function handleStreamerChange(el) {
  const key = el.dataset.streamerSet;
  if (!key) return;
  let v;
  if (el.type === 'checkbox') v = el.checked;
  else if (el.type === 'number' || key === 'predictionSeconds') v = Number(el.value);
  else v = el.value.trim();
  message = null;
  await streamerCall('set', { [key]: v });
  rerender();
}

export async function handleStreamerClick(btn) {
  const act = btn.dataset.streamer;
  const which = btn.dataset.which === 'bot' ? 'bot' : 'main';
  const s = streamerState();
  message = null;
  switch (act) {
    case 'eye':
      if (!keyShown && !keyDraft && s?.lumia.hasKey) keyDraft = (await streamerCall('revealLumiaKey')) ?? '';
      keyShown = !keyShown;
      break;
    case 'save-key': {
      if (!keyDraft.trim()) { message = { ok: false, text: 'Paste the API key from Lumia Stream (Settings → API) first.' }; break; }
      const r = await streamerCall('setLumiaKey', keyDraft);
      message = r?.error ? { ok: false, text: r.error } : { ok: true, text: 'Lumia key saved.' };
      if (!r?.error) { keyDraft = ''; keyShown = false; }
      break;
    }
    case 'remove-key':
      await streamerCall('setLumiaKey', null);
      keyDraft = ''; keyShown = false;
      message = { ok: true, text: 'Lumia key removed.' };
      break;
    case 'test': await streamerCall('testLumia'); break;
    case 'login': {
      const r = await streamerCall('twitchLogin', which);
      if (r?.error) message = { ok: false, text: r.error };
      // The streamer logs in in their usual browser; the bot needs a private window, so only a link to copy.
      else if (which === 'main' && r?.code?.verification_uri) window.megacityDesktop?.openExternal?.(r.code.verification_uri);
      break;
    }
    case 'open-link': {
      const uri = s?.twitch[which]?.code?.verification_uri;
      if (uri) window.megacityDesktop?.openExternal?.(uri);
      return;
    }
    case 'copy-link': case 'copy-code': {
      const code = s?.twitch[which]?.code;
      const text = act === 'copy-link' ? code?.verification_uri : code?.user_code;
      if (text) { try { await navigator.clipboard.writeText(text); message = { ok: true, text: act === 'copy-link' ? 'Link copied.' : 'Code copied.' }; } catch { message = { ok: false, text: 'Could not copy. Select it instead.' }; } }
      break;
    }
    case 'cancel': await streamerCall('twitchCancel', which); break;
    case 'logout': await streamerCall('twitchLogout', which); break;
  }
  rerender();
}
