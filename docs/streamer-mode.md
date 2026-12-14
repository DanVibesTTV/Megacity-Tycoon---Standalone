# Streamer Mode

Optional, off by default: **Settings → Streamer Mode**. With it off the game never connects to
Twitch or Lumia Stream and plays exactly as before. Desktop app only (a browser tab shows a note).

## What it does

- **Alerts in Lumia Stream.** Game moments become Lumia alerts through the **Stream Board Games**
  Lumia plugin, the same plugin the stream version (Twitch-Board-Games) uses: same alert keys and
  variables, so nothing in the plugin changes. Keys: `game_started`, `game_ended`, `game_stopped`,
  `megacity_takeover`, `megacity_bankrupt`, `megacity_wheel`, `megacity_council`,
  `megacity_jackpot`, `megacity_trade`, `megacity_stake` (variables: see Twitch-Board-Games
  `docs/ALERTS.md`). The plugin listens on `127.0.0.1:39250`; the game POSTs `/alert`.
- **"Who wins?" prediction.** When a game starts (2 to 10 players) a Twitch prediction opens with
  the players' names as outcomes. It is paid out to the winner when the game ends and refunded
  when the streamer leaves the game early. Bots count as players.
- **Without Lumia** (the companion app's features, built in): log in with Twitch as the streamer
  (and optionally a bot account); the game then runs the prediction itself and posts short game
  moments in chat (from the bot if connected, else the streamer).

Routing, decided in `desktop/streamer/service.js`:

| What | First choice | Fallback |
|---|---|---|
| alert | Lumia plugin | a chat line (when Chat messages is on) |
| chat line | Lumia API (`chatbot-message`) | Twitch Helix `POST /chat/messages` |
| prediction | Lumia API (`create-prediction` / `end-prediction`) | Twitch Helix `/predictions` |

Only games running on this PC send anything (hot-seat, or hosting online). While the rest of a
bots-only match is simulated, per-move alerts are skipped and only the result goes out.

## Secrets

- The **Lumia API key** (Lumia → Settings → API) is typed into a password field with an eye icon.
  It is never put into the page's HTML; the saved key only comes back to the page when the eye is
  clicked.
- The key and the Twitch logins are encrypted with Electron `safeStorage` (Windows DPAPI, macOS
  Keychain, Linux keyring) in `streamer-secrets.json` in the app-data folder. Where the system has
  no real encryption (Linux without a keyring) they are kept in memory for the run only.
- Nothing logs a secret. `streamer.json` (same folder) holds only non-secret settings.
- Twitch login uses the device code flow with a **public** client ID
  (`desktop/streamer/twitch-app.json`, currently the companion app's Twitch app). Client IDs are
  not secret and there is no client secret. Override it under Advanced to log in through another
  Twitch app.

## Files

| Path | What it is |
|---|---|
| `src/streamer/alerts.js` | match events → alerts, chat lines, prediction outcomes (pure, tested) |
| `src/streamer/config.js` | `streamer.json` settings and their defaults (pure, tested) |
| `src/streamer/streamer-mode.js` | page side: hooks the match, sends to the desktop app |
| `src/streamer/streamer-tab.js` | the settings tab |
| `desktop/streamer/service.js` | routing, IPC (`streamer:*`) |
| `desktop/streamer/lumia.js` | Lumia plugin (HTTP) and Lumia API (WebSocket) |
| `desktop/streamer/twitch.js` | Twitch login, chat, predictions (from the companion app's `app/twitch.mjs`, without chat reading) |
| `desktop/streamer/secrets.js` | encrypted secret store |

## Later: Godot, Steam

The settings file, alert keys and HTTP/WebSocket calls are engine-neutral: a Godot port can send
the same JSON to the same plugin port and Lumia API, and read `streamer.json`. Secrets would move to
the engine's own OS keystore. A Steam build can keep Streamer Mode as is; it uses no Steam API.
