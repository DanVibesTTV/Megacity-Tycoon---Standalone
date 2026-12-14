// Streamer Mode settings (not secret): what is on and where Lumia Stream listens. Pure, shared by
// the desktop app (stored in streamer.json in the app-data folder), the game page and the tests.
// Plain, engine-neutral keys so a later port (Godot, a Steam build) can read the same file.
//
// Secrets never live here: the Lumia API key and the Twitch logins are kept encrypted by the
// desktop app (desktop/streamer/secrets.js) and never written to this file.

export const STREAMER_VERSION = 1;

export const DEFAULT_LUMIA_API_PORT = 39231;     // Lumia Stream's own API (Settings → API)
export const DEFAULT_LUMIA_PLUGIN_PORT = 39250;  // the Stream Board Games plugin's alert server
export const PREDICTION_SECONDS = [30, 60, 120, 300, 600];

export const DEFAULT_STREAMER = Object.freeze({
  version: STREAMER_VERSION,
  enabled: false,          // Streamer Mode itself: off = the game never talks to Twitch or Lumia
  alerts: true,            // game moments → Lumia alerts (via the plugin)
  predictions: true,       // "Who wins?" Twitch prediction with the players' names
  predictionSeconds: 120,  // how long viewers can vote
  chat: true,              // without Lumia: post game moments in Twitch chat
  lumiaApiPort: DEFAULT_LUMIA_API_PORT,
  lumiaPluginPort: DEFAULT_LUMIA_PLUGIN_PORT,
  twitchClientId: '',      // empty = the built-in public client ID (desktop/streamer/twitch-app.json)
});

const port = (v, d) => (Number.isInteger(v) && v > 1023 && v < 65536 ? v : d);

export function sanitizeStreamer(raw) {
  const s = { ...DEFAULT_STREAMER };
  if (!raw || typeof raw !== 'object') return s;
  for (const k of ['enabled', 'alerts', 'predictions', 'chat']) if (typeof raw[k] === 'boolean') s[k] = raw[k];
  if (PREDICTION_SECONDS.includes(raw.predictionSeconds)) s.predictionSeconds = raw.predictionSeconds;
  s.lumiaApiPort = port(raw.lumiaApiPort, s.lumiaApiPort);
  s.lumiaPluginPort = port(raw.lumiaPluginPort, s.lumiaPluginPort);
  // Twitch client IDs are 30 lowercase letters/digits; anything else falls back to the built-in one.
  if (typeof raw.twitchClientId === 'string' && /^[a-z0-9]{20,40}$/.test(raw.twitchClientId.trim())) s.twitchClientId = raw.twitchClientId.trim();
  return s;
}

// Lumia API keys are long tokens; accept what Lumia shows, trimmed, without spaces.
export function cleanLumiaToken(raw) {
  const t = String(raw ?? '').trim();
  if (!t || t.length > 200 || /\s/.test(t)) return null;
  return t;
}
