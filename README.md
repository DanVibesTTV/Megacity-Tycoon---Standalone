# Megacity Tycoon (standalone)

A standalone PC version of **Megacity Tycoon**, the neon city-building board game from
[Twitch-Board-Games](https://github.com/DanVibesTTV/Twitch-Board-Games), made to be played with the
mouse, without Twitch.

The original game's rules, board, cards and 3D renderer, with Three.js bundled so it runs offline,
driven by a small local game loop: 2 to 6 players on one PC, any of them bots.

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer. The browser version needs no install step; the desktop app needs `npm install` once.

```
npm run serve      # then open http://127.0.0.1:8765/
npm test           # rules tests
npm run sim        # balance simulation: thousands of seeded bot games
```

## How to play

Pick a mode (Quick, Full or Classic), set up 2 to 6 players (each Human or Bot, click the colour
dot to change colour) and press **Start game**. Players take turns at the same screen.

- **Click the board.** Highlighted squares can be clicked: the one you landed on to buy it, your
  own squares in your build phase to build an apartment or sell (a small menu opens when a square
  offers more than one action), and squares in pick steps (where to build, what to sell, trades).
  Hover any square to see its district, type, price and owner.
- **Or click a button** in the side panel. Keys `1`–`9` pick the numbered buttons; `Space` or
  `Enter` rolls the dice.
- **Free camera:** the camera button at the top right of the board switches it on. Hold the left
  or middle mouse button and drag (or hold `Q` / `E`) to go round the board, and use the mouse wheel to zoom;
  clicking squares still works. Press the button again and the camera returns to its normal place.
- **Saving:** the game autosaves every round. **Save** keeps a separate copy; **Menu** returns to
  the main menu and keeps the game, and **Continue** on the main menu picks either one up again.
- **Match history:** the last 10 finished games are kept on this PC. **Match history** on the main
  menu (or **Analyze this game** on the winner screen) shows net worth and cash over the rounds,
  cash flow per round for each player (money in, money out, net), where the money came from and went
  (fees, Payday, purchases, takeovers, apartments, tier upgrades, levy and taxes…), city growth and
  the game's highlights. Untick **Record games** there to stop recording; **Delete** removes one
  game, **Delete all** removes them all.
- **Bots:** the top-right button switches bots between slow (easy to follow) and fast.
- **Rules:** the **?** at the top right of the main menu, the **?** in the game panel, or **F1**
  opens the illustrated rules: a clickable board with every rule chapter, square details, cards
  and events, and **Step through** for a page-by-page tour. The game waits while it is open;
  **Esc**, **F1** or **Close** goes back.

### Desktop app

The PC version runs in [Electron](https://www.electronjs.org/), so it can switch window modes and
window sizes like any PC game.

```
npm install        # once: fetches Electron (dev dependency)
npm run desktop    # opens the game in its own window
```

### Windows installer

```
npm run dist:win   # dist/Megacity-Tycoon-Setup-<version>.exe
npm run dist:dir   # dist/win-unpacked/ (or linux-unpacked/): the app folder alone, no installer
```

Build `dist:win` on Windows (on Linux or macOS it needs Wine). GitHub Actions builds it too:
**Actions → Build Windows installer → Run workflow**, then download it from the run's Artifacts.

The setup wizard installs for all users into `C:\Program Files\Megacity Tycoon` by default (players
can pick another folder; Windows asks for admin permission), adds Start
menu and desktop shortcuts and an entry in Windows **Settings → Apps**. Uninstall from there, or
from `Uninstall Megacity Tycoon.exe` in the install folder; the uninstaller has an unchecked
**Delete my saved games and settings** box. Saves and `settings.json` live in
`%APPDATA%\megacity-tycoon`, outside the install folder, so updates and reinstalls keep them.

The installer is not code-signed yet, so Windows SmartScreen shows "Windows protected your PC" on
first run (**More info → Run anyway**). Packaging lives only in `electron-builder.yml` and `build/`;
a Steam release would ship the `dist:steam` folder (`dist:dir` with the in-game updater off), since Steam installs, updates and uninstalls by itself.

### Android app

A mobile version for phones and tablets: the whole board with its city, but without the street life
(cars, streetlights, billboards), and a tap on any square opens its stat card. Try it on a PC with
`npm run serve` and http://127.0.0.1:8765/?mobile=1. Building, signing and what differs:
[docs/android.md](docs/android.md).

### Updates

**Settings → Updates → Check for updates** (desktop app) looks for a newer release on this
repository's [GitHub Releases](https://github.com/DanVibesTTV/Megacity-Tycoon---Standalone/releases).
If there is one it shows the version you have, the new version and its release notes, with
**Update now** (downloads it, autosaves, then restarts into the new version) or **Keep playing**.
Nothing is checked or downloaded unless the player asks. Offline it says so and offers Try again.
The code is `desktop/updater.js` ([electron-updater](https://www.electron.build/auto-update)) and
`src/settings/updates.js`.

**Version numbers** count up by themselves. After every merge to `main`, the **Next version**
workflow (`tools/next-version.mjs`) keeps one draft on the Releases page with the next number and the
list of merged pull requests:

- **last number** (0.2.0 → 0.2.1): fixes and small changes. This is the default.
- **middle number** (0.2.1 → 0.3.0): a pull request has the label **`feature`**, or it changed the rules
  or online play (`ONLINE_FILES` in `src/net/version.js`). Versions with the same first two numbers can
  play online together.
- **first number** (1.0.0): never automatic. Type the tag `v1.0.0` into the draft.

Pull requests that change nothing in the game (docs, tests, tools) don't count. Adding or removing the
label after the merge updates the draft. A tag or text you type into the draft yourself is kept.

**Releasing a version:** on GitHub, open **Releases**, press the pencil on the draft, check the text
(players see it in the game) and **Publish release**. The
**Release** workflow then builds the installer with that version number and attaches it, with
`latest.yml`, to the release; installed games find it once that finishes (about 5 minutes). Empty
release text is filled from the version's `CHANGELOG.md` section, if there is one. To redo a
release: **Actions → Release → Run workflow** with its tag. The signed Android app is attached the same
way by **Release Android app** ([docs/android.md](docs/android.md)).

**itch.io:** the same workflow also uploads the installer to the itch.io page (channel `windows`,
version from the tag) with [butler](https://itch.io/docs/butler/), once the repository has the
secret `BUTLER_API_KEY` (an itch.io API key) and the variable `ITCH_TARGET` (`user/game`, from the
page's address). Without them that step is skipped.

The repository has to stay public, or players can't download releases. Updates are off when running
from source (`MEGACITY_UPDATE_TEST=1 npm run desktop` checks the real releases anyway), and in
copies not made by the installer. `npm run dist:steam` builds the Steam folder with updates turned
off (`"distribution": "steam"`), because Steam updates the game itself. Installers aren't
code-signed yet; electron-updater installs unsigned updates fine, but SmartScreen may warn.

### Display settings

Open them with **Settings** (main menu or the game panel) or **F10**. The window has tabs: **Display**, **Graphics**, **Audio** and **Game** (updates, feedback, keys); **Ctrl+Tab** switches tabs. **Alt+Enter** or **F11** switches between fullscreen and windowed.

| Setting | Desktop app | Browser tab |
|---|---|---|
| Window mode | Windowed, Borderless, Fullscreen | Windowed or the browser's fullscreen |
| Resolution | Windowed: the window size. Borderless/Fullscreen: the render resolution, scaled to fill the screen | Render resolution only |
| Interface size | Automatic (keeps menus the same share of the screen) or 75–200% | same |
| Frame rate limit | 30–240 FPS or unlimited | same |
| Graphics quality | High, Medium, Low: how much detail far-away models keep and how much traffic and how many people the plaza has; changes at once, mid-game too | same |
| FPS counter | Top-left read-out of FPS, frame time, render time, draw calls and triangles; **F3** toggles it, saved at once | same |
| Effects volume, Mute | 0–100% and a mute box, saved at once (no Apply) | same |

After a window mode or resolution change the game asks to keep it and goes back after 15 seconds
without an answer. Settings are saved in `settings.json` in the app-data folder (desktop) or in
localStorage (browser). The keys are plain (`windowMode`, `resolution`, `uiScale`, `fpsCap`, `showFps`, `graphicsQuality`, `sfxVolume` as 0–1, `muted`) so a
later engine port can read the same file.

On Windows and Linux, switching to or from Borderless reopens the window, because a window's frame
is fixed when it is created. The page gets a `megacity:before-reload` event first, to autosave.

**Quit game** (main menu or the Settings window, desktop app only) autosaves a running game and
closes the app. A browser tab can't close itself, so the button is hidden there.

### Sound

The sound effects are the original game's (`renderer/audio.js`, copied unchanged): dice, steps,
coins, building, cards and a win jingle. They are synthesized with the Web Audio API, so there are no
audio files and they work offline in the packaged app.

### Streamer Mode

Optional and off by default (**Settings → Streamer Mode**, desktop app). Sends game moments to
Lumia Stream as alerts through the Stream Board Games Lumia plugin, and opens a "Who wins?" Twitch
prediction with the players' names. Without Lumia, log in with Twitch (and optionally a bot
account) and the game runs the prediction and posts in chat itself. The Lumia key and Twitch logins
are stored encrypted. Details: [docs/streamer-mode.md](docs/streamer-mode.md).

### 3D models

The pawns (BOT BLAST R-325, walking from square to square), the Food & Supply trucks, the
Cybernetics drones, the monorail on a raised track loop around the outside of the board (curved corner
pieces), the apartment towers (one building floor per apartment), the commercial buildings and the
plaza city are glTF models in `assets/models/`, about 11 MB in all. The city is a street network with
kit towers, landmarks, small blocks and a filling station; late in a game an arcology and an
advertising block take over smaller lots. It is built lot by lot as players buy properties and grows
with apartments and type tiers, beside a megastructure that gains a module for every 4 properties,
all lit in their owners' colours. Every apartment tower gets its own mix of floors.
As the city grows, the streets come alive (`src/local/city-life.js`): low-poly hover cars (68
triangles each, a texture baked from the real model, `tools/models/low-poly-car.mjs`) drive the right-hand lanes without ever touching
(`src/local/traffic.js`: one car per junction, a safe gap on every lane), and set pieces arrive (a
parked walker, a hologram robot, a cargo lift, a turret). Streetlights line the streets, kawaii
traffic lights hang over the junctions, path lights mark the built lots, and the roofs get
billboards (`src/local/city-props.js`, layout in `street-plan.js`). The billboards and posters show
DanVibes emotes and the jumping logo (`assets/emotes/`) through a glitchy neon-screen shader
(`src/local/billboard-screen.js`); the models' original adverts are not used. Those models load
in the background after the board is up.
Their glowing parts take each player's colour. Artists and licences are listed under **Credits** on
the main menu and in `assets/models/CREDITS.md`. The city's own models are built from `models-src/`
(`npm run models:check` tests them against their sizes and triangle budgets), the rest from the
full-size asset pack with `npm run models -- "<unzipped pack folder>"` (textures shrunk to WebP, meshes
simplified, scaled to the board). If the files can't be loaded, the game falls back to its built-in shapes.

Streets and lots follow one plan, `models-src/streets/street-plan.json`. `npm run streets:check`
tests it (room for dice, coin and buildings, smooth bends, no dead ends), and with `-- --write` it
goes into the game as `src/local/street-map.js`.

## Layout

The paths match the original repository, so changes there are easy to compare and bring over.

| Path | What it is |
|---|---|
| `games/megacity/logic.js` | the rules, pure logic (no DOM), runs in Node tests |
| `games/megacity/renderer.js`, `board.js`, `card.js` | Three.js visuals |
| `games/megacity/rules.js` | the rulebook pages (standalone wording when `rules.local` is on) |
| `showcase/` | the Rules showcase from the original repo (board view, Megacity adapter); `src/local/rules.js` opens it from the "?" |
| `games/megacity/manifest.json` | seats, modes (Quick, Full, Classic) and default rules |
| `core/rng.js` | seeded RNG, so games replay from their seed |
| `renderer/stage.js`, `renderer/dice.js`, `renderer/audio.js` | shared Three.js stage, dice and sound effects |
| `desktop/` | Electron app: window, window modes, `settings.json` (`main.js`), page bridge (`preload.cjs`) |
| `src/settings/` | display settings: rules (`display.js`, tested in Node), settings window (`settings.js`, `settings.css`), update texts (`updates.js`) |
| `desktop/updater.js`, `CHANGELOG.md` | Check for updates (GitHub Releases); release notes per version |
| `vendor/three/` | Three.js r170 (MIT), bundled for offline play |
| `src/local/match.js` | local game loop: turns, bots, saves (no DOM, tested in Node) |
| `src/local/saves.js` | autosave and manual save slots (localStorage) |
| `src/local/history.js` | match history: per-round record of a game, last 10 games (localStorage; no DOM, tested in Node) |
| `src/local/history-view.js`, `history.css` | Match history screen and its SVG charts (no chart library) |
| `src/local/app.js`, `app.css`, `index.html` | setup screen, side panel and mouse controls |
| `src/local/models.js`, `assets/models/` | 3D models (pawns, vehicles, monorail track, apartments); built by `tools/models/build-models.mjs` |
| `src/local/city-skyline.js`, `skyline-plan.js` | plaza city: streets, kit towers, landmarks and the megastructure, built and grown from each player's properties, apartments and tiers |
| `src/local/city-life.js`, `traffic.js` | street life in the plaza: traffic and set pieces (nothing smaller than a car) |
| `src/local/city-props.js`, `street-plan.js`, `billboard-screen.js` | street furniture, emote billboards with the glitch shader |
| `src/local/credits.js` | Credits screen (model artists and licences) |
| `src/streamer/`, `desktop/streamer/` | Streamer Mode: Lumia alerts, Twitch predictions and chat ([docs/streamer-mode.md](docs/streamer-mode.md)) |
| `tests/` | Megacity rules tests and the local loop's tests |
| `tools/sim-megacity.mjs` | bot balance simulator |
| `tools/serve.mjs` | tiny static server (ES modules don't load from `file://`) |

Left out on purpose: the Twitch/Lumia/Streamer.bot bridges, the chat-driven session and the
companion app. The game is never played through chat; the optional Streamer Mode only sends alerts,
a prediction and chat lines out.
