# Megacity Tycoon (standalone)

A standalone PC version of **Megacity Tycoon**, the neon city-building board game from
[Twitch-Board-Games](https://github.com/DanVibesTTV/Twitch-Board-Games), made to be played with the
mouse, without Twitch.

This first version is the seed: the original game's rules, board, cards and 3D renderer, copied
unchanged, with Three.js bundled so it runs offline. The local game loop and mouse controls come next.

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer. The browser version needs no install step; the desktop app needs `npm install` once.

```
npm run serve      # then open http://127.0.0.1:8765/
npm test           # rules tests
npm run sim        # balance simulation: thousands of seeded bot games
```

For now the page shows four bots playing a Quick game.

### Desktop app

The PC version runs in [Electron](https://www.electronjs.org/), so it can switch window modes and
window sizes like any PC game.

```
npm install        # once: fetches Electron (dev dependency)
npm run desktop    # opens the game in its own window
```

### Display settings

Open them with the ⚙ button or **F10**. **Alt+Enter** or **F11** switches between fullscreen and windowed.

| Setting | Desktop app | Browser tab |
|---|---|---|
| Window mode | Windowed, Borderless, Fullscreen | Windowed or the browser's fullscreen |
| Resolution | Windowed: the window size. Borderless/Fullscreen: the render resolution, scaled to fill the screen | Render resolution only |
| Interface size | Automatic (keeps menus the same share of the screen) or 75–200% | same |
| Frame rate limit | 30–240 FPS or unlimited | same |

After a window mode or resolution change the game asks to keep it and goes back after 15 seconds
without an answer. Settings are saved in `settings.json` in the app-data folder (desktop) or in
localStorage (browser). The keys are plain (`windowMode`, `resolution`, `uiScale`, `fpsCap`) so a
later engine port can read the same file.

On Windows and Linux, switching to or from Borderless reopens the window, because a window's frame
is fixed when it is created. The page gets a `megacity:before-reload` event first, to autosave.

## Layout

The paths match the original repository, so changes there are easy to compare and bring over.

| Path | What it is |
|---|---|
| `games/megacity/logic.js` | the rules, pure logic (no DOM), runs in Node tests |
| `games/megacity/renderer.js`, `board.js`, `card.js` | Three.js visuals |
| `games/megacity/rules.js` | the rulebook pages |
| `games/megacity/manifest.json` | seats, modes (Quick, Full, Classic) and default rules |
| `core/rng.js` | seeded RNG, so games replay from their seed |
| `renderer/stage.js`, `renderer/dice.js` | shared Three.js stage and dice |
| `desktop/` | Electron app: window, window modes, `settings.json` (`main.js`), page bridge (`preload.cjs`) |
| `src/settings/` | display settings: rules (`display.js`, tested in Node), settings window (`settings.js`, `settings.css`) |
| `vendor/three/` | Three.js r170 (MIT), bundled for offline play |
| `tests/` | Megacity rules tests |
| `tools/sim-megacity.mjs` | bot balance simulator |
| `tools/serve.mjs` | tiny static server (ES modules don't load from `file://`) |

Left out on purpose: the Twitch/Lumia/Streamer.bot bridges, the chat-driven session, alerts and the
companion app.
