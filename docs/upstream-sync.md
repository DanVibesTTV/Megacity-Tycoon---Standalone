# Daily rule sync from the stream version

Once a day a scheduled task compares this repo with the stream version
(`DanVibesTTV/Twitch-Board-Games`, branch `main`) and ports rule changes over.

## State

`upstream-sync.json` holds `lastSyncedCommit`: the upstream commit this repo is in step with.
The sync looks at upstream commits after it that touch:

- `games/megacity/` (logic.js, rules.js, renderer.js, board.js, card.js, manifest)
- `tests/megacity*`, `tools/sim-megacity.mjs`
- `core/rng.js`, `renderer/stage.js`, `renderer/dice.js`, `renderer/audio.js`
- `showcase/` (board-view.js, showcase.js, showcase.css, index.html, games/megacity.js). Keep the
  standalone's embed additions in showcase.js/showcase.css/index.html (`embed=1`: Close button, Esc
  closes, `--ui-scale` zoom) and leave other games out of `showcase/games/index.json`.

## What gets ported

Rule, balance, rulebook, board, card and renderer changes, and their tests.

Skipped as Twitch-only: chat commands, `core/session.js`, `games/megacity/alerts.js`,
`bridges/`, the companion app, overlay and streamer-tool integrations.

## Local rules that win over upstream

The standalone replaces the chat mechanics (see the `local` option in `logic.js`):

- **Glitch**: the last-place rival picks the card; the lander makes the follow-ups.
- **City Council**: the last-place player picks the round's event each round (no side vote).
- **Backer Wheel**: automatic, odds weighted to the underdog (last place gets the most tickets).
- **Bankruptcy**: final. No rejoin.

If an upstream change touches one of these, the sync ports what it can, keeps the local rule,
and lists the conflict under "Needs a decision" in the PR. It never overrides a local rule.

## Output

- Something to port: one PR from a `sync/upstream-<short sha>` branch, with `npm test` passing,
  and `upstream-sync.json` moved to the newest upstream commit reviewed.
- Nothing applies: no PR. `upstream-sync.json` is advanced only together with a real port,
  so skipped Twitch-only commits are simply re-checked and skipped again next time.
