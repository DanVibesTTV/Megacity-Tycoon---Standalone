# Bot personalities

Every bot has a **personality** (what it collects and how much risk it takes) and a
**difficulty** (how well it plays). Both are picked per bot on the setup screen and in the
online lobby (host only). "Random personality" picks one at the start that no other bot has.

![Setup screen with bot personalities and difficulty](screenshots/bots-setup-bot-personalities.jpg)

## Personalities

| Name | Focus | Style | Plays like |
| --- | --- | --- | --- |
| DistrictKingBot | District control | Aggressive | Grabs whole districts, takes over what stands in the way |
| BlockBuilderBot | District control | Steady | Fills a district square by square, then builds towers |
| LandlordBot | District control | Passive | Sits on a safe district and collects rent |
| BusinessTycoonBot | Type control | Aggressive | Corners one trade across the city, buys tiers early |
| TradeBaronBot | Type control | Steady | Builds a network of one type and upgrades it |
| CollectorBot | Type control | Passive | Patiently collects one type, never overspends |
| CorporateRaiderBot | Balanced | Aggressive | Buys anything that pays, raids the leader |
| CityPlannerBot | Balanced | Steady | Weighs districts and types (the classic bot) |
| IndexFundBot | Balanced | Passive | Spreads its money thin and safe |

Two bots with the same personality are numbered (DistrictKingBot 2). A name the player typed is
kept. Bots in old saves, and bots that take over a dropped or kicked online player, have no
personality: they play as the classic bot (balanced, steady, normal), exactly as before.

## Difficulty

- **Easy**: its cash cushion wobbles (±40%), about 1 decision in 5 on buying, building, takeovers,
  trades, rerolls and card picks goes the wrong way, and it never offers trades.
- **Normal**: plays its personality's plan without mistakes.
- **Hard**: keeps enough cash for the worst fee one roll ahead, buys squares a rival badly needs
  (blocking, more so against the leader), hits the leader harder with takeovers and refuses trades
  that help the leader.

Simulated (4 bots, 400 games each, seats rotated): first places per seat in Quick are hard 35%,
normal 26%, easy 14%; in Full hard 36%, normal 28%, easy 7%. The three styles end up within a few
points of each other, so personality changes how a bot plays more than how strong it is.

## Where it lives

- `src/bots/personas.js`: the personalities, names, difficulty labels, `resolveBots()` (random →
  a personality, names) and `botPersonaFor()` (a player → `{ focus, style, level }`). Plain data.
- `games/megacity/logic.js`: the numbers (`BOT_FOCUS`, `BOT_STYLE`, `BOT_LEVEL`) and the bot section.
  `game.botChoice({ personas })` picks; `game.botDecide({ personas })` also returns `{ intent, notes }`;
  `game.botPlan(g, { personas })` sums up what a bot is building toward. A seat with no persona
  uses `rules.botProfiles` as before.
- `src/local/match.js`: players carry `persona` and `level` (saved with the game).
  `match.botMove()` picks for a bot and writes a thought into `match.thoughts` (event `thought`).
- `src/bots/bot-log.js`: the debug panel.

Bots never draw from the game's random numbers for these choices (easy bots' slips come from a
hash of the position), so a replay with the same dice plays the same moves. Online, bots run only
on the host, like every other rule.

## Debug mode

Settings → Game → Debug mode, or **F9** in a game. A panel on the left shows each bot's
personality, difficulty and current plan, then every decision it made, newest first: what it
picked, what it was trying to achieve, and the numbers behind it. Click a bot to see only its
decisions. On a joined player's PC the panel stays empty: the bots think on the host.

![Debug mode: the bot decision log](screenshots/bots-debug-mode-log.jpg)

## Porting (Godot)

The persona table and the three number tables are plain data; the bot logic only reads the game
state. A port can copy them as they are.
