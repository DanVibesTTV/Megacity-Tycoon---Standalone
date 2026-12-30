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

Skipped as Twitch-only: chat commands, `core/session.js`, `bridges/`, the companion app, overlay
and streamer-tool integrations.

Streamer Mode is standalone (`src/streamer/`, `desktop/streamer/`, docs/streamer-mode.md). When
upstream adds or changes a Megacity alert in `games/megacity/alerts.js` or `core/alert-list.js`,
bring the change into `src/streamer/alerts.js` (same keys and variables, so the Lumia plugin keeps
working). Changes to the companion app's `app/twitch.mjs` login/prediction code may be worth
porting into `desktop/streamer/twitch.js`; never port chat reading or chat commands.

## Local rules that win over upstream

The standalone replaces the chat mechanics (see the `local` option in `logic.js`):

- **Glitch**: the last-place rival picks the card; the lander makes the follow-ups.
- **City Council**: the last-place player picks the round's event each round (no side vote).
- **Backer Wheel**: automatic, odds weighted to the underdog (last place gets the most tickets).
- **Bankruptcy**: final. No rejoin.

If an upstream change touches one of these, the sync ports what it can, keeps the local rule,
and lists the conflict under "Needs a decision" in the PR. It never overrides a local rule.

## Shared with the stream version (came from here)

Since Twitch-Board-Games PRs #106 and #107 the stream version has these parts too, copied from this repo. They
are not new upstream: when the sync sees the commits that added them, there is nothing to port.

| Here | Stream version |
|---|---|
| rule `commercial`, `COM_NAMES`, the bot personalities in `logic.js`, their text in `rules.js` / `card.js` | the same files |
| `src/local/commercial-view.js` | `games/megacity/commercial.js` |
| lane geometry in `src/local/board-networks.js` | `games/megacity/lanes.js` |
| `src/local/` models, networks, city, traffic, LOD and board-fx modules | `games/megacity/city/`, same file names |
| `assets/models/`, `assets/emotes/` | `games/megacity/models/`, `games/megacity/emotes/` |

Differences that stay on each side, never port them over the local version:

- `local: false` in the stream version's `DEFAULT_RULES`, and its chat wording (Glitch and Council texts, "chat picked").
- `games/megacity/bots.js` (`!bg botlevel`), the `!commercial` branch of `command()`, `looks` in the manifest.
- `games/megacity/city/index.js` and the renderer code that creates the city itself (here `src/local/app.js` does).
- `models.js`: the stream version loads street life only when its City life look is on, and has no `isMobile`.

A later upstream change to one of these shared parts (a new price, a bot fix, a city fix) is ported as usual,
into the file in the left column.

## Rules showcase text keeps the standalone wording

The rule text the showcase shows comes from `games/megacity/rules.js`; the showcase UI text
(buttons, hints, captions) comes from `showcase/`. When upstream changes either:

- Port new rules and numbers, but write them for this version: **mouse play** (click Roll or press
  Space, click the numbered squares, build-phase square menu, buttons in the side panel), the
  **local rules** above, and **no chat**: no `!commands`, viewers, votes by chat, backers,
  predictions, alerts or rejoining.
- Keep standalone wording behind `R.local` in `rules.js` (as the Glitch, City Council, Backer
  Wheel, `controls` and bankruptcy texts are), so upstream text can sit beside it and diffs stay small.
- Keep the "Playing with the mouse" page (`controls`) in step with the real controls in
  `src/local/app.js`.
- `tests/megacity-rules.test.mjs` fails on chat, viewer or `!command` wording in the local rulebook;
  keep it passing rather than loosening it.

## Commercial buildings started here

The rule `commercial` in `games/megacity/logic.js` (with `COM_NAMES`, `comActive`, `comOptions`,
`doCommercial`, the `pickCom` phase, build-menu option 7, the bot's commercial candidates, and the
`com` / `comPermits` state) started in the standalone; so did its rulebook section in `rules.js`, the
card rows in `card.js` and the inner-ring view `src/local/commercial-view.js`. Upstream changes to
fees, takeovers, selling, trading or net worth must keep the building in them (fee: the tier bonus
× `comMult`; prices: + the building's cost). `showDecision` in `renderer.js` lights the `pickCom` squares, for a permit
all of its option's `squares`: keep that when porting. See docs/commercial-buildings.md.

## The mobile version is standalone

For the Android app (docs/android.md) the synced files have small local hooks to keep: `closable`
and `html` in `games/megacity/card.js`, `closableCards` and `cardHtml` in `renderer.js`, the `touch`
wording in `rules.js` (write new control hints for touch too), and `touch=1` in `showcase/`.

## Player pawns are standalone

The pawn model in `games/megacity/renderer.js` (`makePawn`, and the pawn parts of `glow`) is the
standalone's own: a small armoured figure whose `PLAYER_ACCENT_*` parts share one material in the
player's colour. Do not port upstream changes to the pawn shape, size or glow over it; port other
renderer changes around it. If upstream changes something the pawn relies on (the `userData` keys
`body`, `shadow`, `halo`, `main`, `rim`, `accent`, the jail ring, the tags above pawns, hop or
bankrupt animations), keep the standalone pawn working and list it under "Needs a decision".

## Turn-start board effects are standalone

`src/local/board-fx.js` (the light around the rail and the owned-property blink at each turn start)
is the standalone's own and lives outside the synced files on purpose. It reads the board geometry
from `games/megacity/board.js` (`octagon`, `R_BOARD`, `squarePolygon`, `squareFrame`) and assumes the
renderer's outer rail sits at `R_BOARD - 0.06` and the board top at `0.402`. If upstream changes
those, keep board-fx lined up with them and mention it in the PR.

## Property networks are standalone

`src/local/board-networks.js` draws type networks as infrastructure on the plaza's inner ring
(monorail, highway, conduit, fiber, with vehicles in the owners' colours). It replaces the
renderer's coloured arcs through one local hook in `games/megacity/renderer.js`: the
`networks` option of `createRenderer` (`networks: false` makes `buildNetwork` draw nothing).
Keep that option when porting renderer changes. The module reads `R_IN` and `TYPE_COLORS` from
`board.js`, `TYPES`/`TYPE_SQUARES` and `game.tier()` from `logic.js`, and assumes the centre panel
stays inside z ≈ 5.3 and the board top at `0.402`. If upstream moves the panel, changes the tier
rules or the plaza size, keep the lanes clear of the panel and mention it in the PR.

## Output

- Something to port: one PR from a `sync/upstream-<short sha>` branch, with `npm test` passing,
  and `upstream-sync.json` moved to the newest upstream commit reviewed.
- Nothing applies: no PR. `upstream-sync.json` is advanced only together with a real port,
  so skipped Twitch-only commits are simply re-checked and skipped again next time.

## Match history is standalone

`src/local/history.js` records each local game (per-round cash, net worth, holdings, cash flow by
category, highlights) from the events `game.apply` returns. It reads the event shapes in
`games/megacity/logic.js`: `pay` (with `why`: fee, supply, stake, levy, audit, council, bail, card,
jackpot), `collect` (payday, card, jackpot), `buy`, `takeover`, `build`, `tier`, `permit`, `stake`,
`sell`, `bankrupt`, `round`, `glitch`, `council`, `wheel`, `swap`, `coin`, `trade`, and the exports
`CARDS`, `COUNCIL`, `DISTRICTS`, `TYPES`, `TYPE_NAMES`, `SQUARES`. Cash that no event explains still
lands in "Trades, swaps & other", so totals stay right; but if upstream renames an event or a `why`,
or adds a new way to pay, map it in `history.js` and mention it in the PR.
`tests/history.test.mjs` fails if any cash change goes missing.

## Simulating the rest is standalone

When only bots are left, `src/local/app.js` hands the match to `src/local/simulate-view.js`, which
plays it out with `Match.simulate()` (`src/local/match.js`) and no animations. Both are the
standalone's own. It relies on `game.botChoice()` (and `timeoutChoice()`) answering every decision
a bot or the city can face, and on `seatStatus`/`out` marking bankrupt seats. If upstream adds a
decision kind, make sure bots can answer it (`tests/simulate-rest.test.mjs` plays whole games).

## 3D models are standalone

`games/megacity/renderer.js` takes an optional `models` (from `src/local/models.js`) in
`createRenderer`. With it, pawns come from `modelPawn()` (`pawn-bot.glb`; same `userData` keys
as `makePawn`, plus `model`), `move` events walk the pawn square by square (`walkPath()`) instead of
hopping, five or six pawns on one square stand on six places (`spot()`), and `setTower()` shows one whole apartment building per level (`aptTower(n, color, square)`, swapped as
the tower grows, recoloured through `userData.tint`). `createRenderer({ skyline: false })` skips the plaza's box towers
(`buildSkyline()`); `src/local/city-skyline.js` builds the plaza from the city's own models instead. Keep these hooks when porting renderer changes; without `models` the renderer
behaves exactly like upstream. The models and how they are built:
`assets/models/CREDITS.md`.

## Bot personalities are standalone

The bot section of `games/megacity/logic.js` (between `// ---------- bots ----------` and
`timeoutChoice`) is extended here with personalities and difficulty (`BOT_FOCUS`, `BOT_STYLE`,
`BOT_LEVEL`, `botDecide`, `botPlan`, `rules.botPersonas`; see docs/bots.md). A seat without a
persona must keep playing exactly like upstream's bot. When upstream changes a bot rule, port it
into the matching function and keep the persona hooks (`persona(g)`, `reserve(g)`, `intent`/`note`);
run `node --test tests/bots.test.mjs` and list anything that does not fit under "Needs a decision".

