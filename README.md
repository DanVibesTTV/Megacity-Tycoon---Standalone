# Megacity Tycoon (standalone)

A standalone PC version of **Megacity Tycoon**, the neon city-building board game from
[Twitch-Board-Games](https://github.com/DanVibesTTV/Twitch-Board-Games), made to be played with the
mouse, without Twitch.

This first version is the seed: the original game's rules, board, cards and 3D renderer, copied
unchanged, with Three.js bundled so it runs offline. The local game loop and mouse controls come next.

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer. No install step, no dependencies.

```
npm run serve      # then open http://127.0.0.1:8765/
npm test           # rules tests
npm run sim        # balance simulation: thousands of seeded bot games
```

For now the page shows four bots playing a Quick game.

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
| `vendor/three/` | Three.js r170 (MIT), bundled for offline play |
| `tests/` | Megacity rules tests |
| `tools/sim-megacity.mjs` | bot balance simulator |
| `tools/serve.mjs` | tiny static server (ES modules don't load from `file://`) |

Left out on purpose: the Twitch/Lumia/Streamer.bot bridges, the chat-driven session, alerts and the
companion app.
