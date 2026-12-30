# Changelog

What changed in each version of Megacity Tycoon, newest first, written for players. Players see a
release's text from GitHub in **Settings → Check for updates**; a release published with empty text
gets the version's section from here.

## [Unreleased]

- **Free camera:** a camera button on the board lets you look at the city from every side. On a PC,
  hold the left or middle mouse button and drag, or hold **Q** / **E**, to go round the board, and
  zoom with the mouse wheel. On Android, swipe to go round and pinch to zoom. Press the button again and the
  camera glides back to its normal place. You can keep playing with it on.
- **A new city:** every building in the middle of the board is new, made for this game in one neon
  style. A cyberpunk **megastructure** rises at the top and gains a module for every 4 properties
  the players buy, each lit in its owner's colour, with roads running through it. The streets are
  new too, with smooth bends and round junctions, and keep the middle clear for the dice and the
  coin flip.
- **New commercial buildings, trucks and monorail:** each trade has its own building, with a
  different look once upgraded. The trucks, the trains and their track, the streetlights and the
  parked walker are remade to match.
- **New player robots, drones and apartments:** your figure on the board is a new robot with clear
  patches in your colour on its head, shoulders and back. The drones, the apartment towers, the street
  cars, the traffic lights, the billboards and the plaza's turret, cargo lift and hologram robot are new as
  well. Every 3D model in the game is now made for it.
- **Much lighter on older PCs:** the 3D models take 2 MB instead of 32, and the board is drawn with a
  fraction of the triangles.
- **Android version:** the game now also comes as an app for Android phones and tablets. It has
  the city in the middle of the board without its street life (cars, streetlights, billboards), and
  shows a square's stat card when you tap it. On a slower phone, **Settings → Graphics → City**
  switches the city off, and the **benchmark** shows how well your device runs the game.
- **Choices fit on a phone lying down:** in landscape, a choice's button shows just its name. Tap it
  for the full description in the middle of the screen, then **OK** to choose it or **Close** to go
  back. Text no longer spills out of the buttons, in portrait either.
- **See where a commercial building goes:** in the commercial buildings list, the squares you can
  build on or upgrade light up on the board, and a commercial permit lights up every square it would
  work on, as with apartments. Click or tap a lit square to choose it.
- **Commercial buildings:** type control can now build. From **tier 2** of a type, buy that type's
  commercial permit (200) and put one commercial building on one of your squares of that type
  (150): a Cooling Warehouse for Food, an Implant Clinic, a Server Farm or a Freight Depot. At
  **tier 3** upgrade it once (250). It doubles that square's tier bonus (triples it upgraded). The
  building stays with the square when it's sold, traded or taken over, and the price includes it;
  it only works for an owner with the permit and the tier. Buildings stand in the inner ring, just
  behind the type networks, in the owner's colour (grey while idle).
- **Faster city on older PCs:** the plaza city no longer draws things too small to see at the
  board's zoom (people, bikes, crates, bins, benches and rooftop clutter), and the street cars are
  now simple low-poly shapes that keep each car's look. About a third fewer draw calls and close
  to half the triangles in a late game, and a 12 MB smaller download.
- **Bot personalities and difficulty:** every bot now has a personality and a difficulty, picked
  on the setup screen (and by the host in the online lobby). Nine personalities, from
  **DistrictKingBot** (grabs whole districts, takes over what's in the way) and
  **BusinessTycoonBot** (corners one trade across the city) to the careful **LandlordBot** and
  **IndexFundBot**: district control, type control or balanced, each aggressive, steady or
  passive. **Easy** bots make mistakes and never offer trades, **Hard** bots keep cash for the
  fees ahead, block what you need and gang up on the leader.
- **Debug mode** (**Settings → Game**, or **F9**): a panel shows each bot's plan and every
  decision it makes, with what it is trying to achieve and the numbers behind it.
- **Streamer Mode** (optional, off by default): **Settings → Streamer Mode**. Takeovers,
  bankruptcies, the Backer Wheel, City Council events, trades and the winner become **Lumia Stream
  alerts** through the Stream Board Games plugin, and viewers can bet on the winner in a **"Who
  wins?" Twitch prediction** with the players' names. No Lumia? Log in with Twitch (and an
  optional bot account) and the game runs the prediction and posts in chat itself. The Lumia API
  key is hidden like a password (click the eye to see it) and stored encrypted.
- **Settings in tabs:** the settings window is split into **Display**, **Graphics**, **Audio** and
  **Game** (updates, feedback and the keyboard keys). It opens on the tab you used last;
  **Ctrl+Tab** switches tabs.
- **Graphics quality setting:** **Settings → Graphics quality** (High, Medium, Low). Buildings,
  cars, people and street props far from the camera are drawn with simpler models, and Medium and
  Low also have less traffic and fewer people. High looks the same as before, with about 40% less
  for the graphics card to draw in a big city; Low is for older PCs (about 60% less). It changes
  at once, mid-game too.
- Fixed: the **Building the city…** step could stop part-way, so some models still made the game
  freeze for a moment the first time they appeared.
- **Higher frame rate in a big city:** streetlights, bins, benches, rooftop clutter and crates are
  drawn in batches, and the cars, people, props and bot pawns are made of far fewer pieces. A
  late-game city now takes about 60% fewer draw calls (2,700 → 1,100), with no visible change.
- **Smoother matches on slower PCs:** the city's models are read while you are on the main menu,
  and a short **Building the city…** screen at the start of a match prepares every building,
  vehicle and person on the graphics card. Before, each of them did that the first time it
  appeared, which made the game freeze for a moment mid-match.
- **FPS counter:** press **F3** (or tick **Settings → FPS counter**) for a small read-out in the
  top-left corner: frames per second, average and worst frame time, and how much the board has to
  draw. It shows "idle" while nothing on the board moves. Press **F3** again to hide it.
- **Music by DanVibes:** the Megacity Theme now plays on a loop in the menus, and a match plays
  six more DanVibes tracks as a shuffled playlist. All tracks are at the same loudness, so none is
  suddenly louder than the others. Set it with **Settings → Music volume**; **Mute** silences
  music and effects together. The tracks are listed under **Credits**. Fixed: songs no longer
  stop part-way or jump to another song.
- **Faster network traffic, with a speed slider:** the trucks, monorail cars, drones and fiber
  pulses on the property networks now move twice as fast. Change it any time, mid-game too, with
  **Settings → Traffic speed** (from 0.25× to 4×); the vehicles speed up or slow down as you drag.
- **Only bots left? Skip to the results:** once every human player is bankrupt (or nobody human is
  playing), the rest of the match is simulated in a moment and the results appear. Click **Watch
  instead** to see the bots play it out on the board, and **Skip to the results** to stop watching.
  Simulated games are kept in Match history with every round and its cash flow.
- **Match history:** your last 10 finished games are kept on your PC. Open **Match history** on the
  main menu, or **Analyze this game** when a game ends, to see net worth and cash over the rounds,
  each player's cash flow per round, where the money came from and where it went, how the city grew
  and the big moments (takeovers, bankruptcies, Backer Wheel and more). Turn recording off or delete
  games on the same screen.
- **Long choice lists scroll:** when you have a lot to sell (or any long list of choices), the list
  scrolls inside the side panel instead of running off the screen.
- **How to play:** click the **?** at the top right of the main menu (or in the game panel, or press F1)
  for the illustrated rules: click any square, district or chapter on the board, or **Step through**
  them page by page. The game waits while the rules are open.
- **Livelier board:** when a turn starts, a light in that player's colour runs once around the
  edge of the board, and the edge stays in their colour until their turn ends; every property they
  own blinks. Turn it off in **Settings → Board animations**.
- **Property networks you can see:** once a player unlocks a tier, their Food & Supply properties
  are linked by a highway with trucks, Transit by a monorail with trains, Cybernetics by a conduit
  with service drones and Data by fiber with light pulses, all in their colour. Higher tiers get
  bigger stations, more vehicles and lit strips along the network. The lanes run around the inside
  of the board, so the centre display stays clear. With **Board animations** off, the vehicles park.

## [0.1.0] - 2026-12-11

First PC version.

- Play Megacity Tycoon against bots or friends on one PC, all with the mouse. No Twitch needed.
- Windows installer with a choice of install folder, shortcuts and an uninstaller.
- Display settings: windowed, borderless or fullscreen, resolution, interface size and frame rate limit.
- Sound effects with a volume slider and mute.
- Autosave every round, plus a separate manual save.
- **Check for updates** in Settings: see what's new, then update or keep playing.
