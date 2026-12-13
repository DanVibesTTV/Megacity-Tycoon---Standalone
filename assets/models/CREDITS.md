# 3D model credits

The game's 3D models come from Sketchfab. They are shown in game under **Credits** (main menu),
from `src/local/credits.js`; keep the two in step. The original licence files are in `licenses/`.

| Used for | Model | Author | Licence |
| --- | --- | --- | --- |
| Player pawns (`pawn-bot.glb`) | [FREE CHARACTER BOT BLAST R-325 BY Oscar CREATIVO](https://sketchfab.com/3d-models/free-character-bot-blast-r-325-by-oscar-creativo-7c3843d203aa4044ae38f7a74645b345) | [OSCAR CREATIVO](https://sketchfab.com/oscar_creativo) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Food & Supply trucks (`cargo-truck.glb`) | [Cyberpunk Cargo Truck](https://sketchfab.com/3d-models/cyberpunk-cargo-truck-023b9bee5d6442ffb8448871c74cfa61) | [Jungle Jim](https://sketchfab.com/jungle_jim) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Cybernetics drones (`drone.glb`) | [Animated Drone](https://sketchfab.com/3d-models/animated-drone-d47d61f8a78d4cce9f985ad7ade3e403) | [hartwelkisaka](https://sketchfab.com/hartwelkisaka) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Transit monorail and track (`aerotrain.glb`) | [Aérotrain Jean Bertin I80 250](https://sketchfab.com/3d-models/aerotrain-jean-bertin-i80-250-06925d234ed3412ab5b51daef9582650) | [Ralph's Workshop](https://sketchfab.com/RalphEdenbag) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Apartments (`apartments.glb`) | [Cyberpunk 2077 Inspired Building modular [PBR]](https://sketchfab.com/3d-models/cyberpunk-2077-inspired-building-modular-pbr-998a737aef0f417cb328df08ecc83bd1) | [abhayexe](https://sketchfab.com/abhayexe) | [Sketchfab Standard](https://sketchfab.com/licenses) |
| Plaza skyline (`buildsnap.glb`) | [Buildsnap - Procedural Buildings](https://superhivemarket.com/products/buildsnap) | Buildsnap (Superhive) | Superhive Royalty Free License (bought; may be used in the game, but the kit itself may not be resold, redistributed or repackaged) |
| Plaza city landmarks (`city.glb`) | [Futuristic City](https://sketchfab.com/3d-models/futuristic-city-688a186605d4456c998544b7fe536081) | [golukumar](https://sketchfab.com/mortalityrexotable) | [Sketchfab Standard](https://sketchfab.com/licenses) (per its licence file) |
| Plaza megastructure (`city-mega.glb`) | [Futuristic City](https://sketchfab.com/3d-models/futuristic-city-6fdf07c39ac945b2a3835932e72c5234) (source download, no licence file; CC BY per the uploader's page) | [golukumar](https://sketchfab.com/mortalityrexotable) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Plaza arcology block (`city-dystopia.glb`) | [Futuristic Dystopian City (gameready)](https://sketchfab.com/3d-models/futuristic-dystopian-city-gameready-925230e8f5ef414d96e32e75078f9b58) | [golukumar](https://sketchfab.com/mortalityrexotable) | [Sketchfab Standard](https://sketchfab.com/licenses) (per Daniel; no licence file in the download) |
| Plaza advertising block (`city-cyberpunk.glb`) | [Cyberpunk City](https://sketchfab.com/3d-models/cyberpunk-city-3f24e5c5bf924f46b30d9a392afa9624) | [golukumar](https://sketchfab.com/mortalityrexotable) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Plaza streets (`roads.glb`) | [Road Modular](https://sketchfab.com/3d-models/road-modular-74f74f8569ac410f80266d3f1603bffd) | [golukumar](https://sketchfab.com/mortalityrexotable) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

CC BY 4.0 asks for the title, author, source, licence and a note of changes. Changes made by
`tools/models/build-models.mjs`: scaled to board units, textures resized and stored as WebP,
meshes simplified, glowing parts recoloured per player; the bot got a walk animation, the drone
keeps only its hover animation, the Aérotrain's track piece is repeated into a loop, the building
is split into floors that stack per apartment; the BuildSnap kit's pieces are stacked into plaza
towers that grow with the city.

## Rebuilding

The full-size pack (≈ 500 MB, "Megacity Tycoon 3D-assets.zip") is not in the repo. Unzip it and run:

    npm install
    npm run models -- "path/to/Megacity Tycoon 3D-assets"

The output is plain glTF 2.0 + `EXT_texture_webp` (no Draco or Meshopt), so another engine such as
Godot can import the same files. Named parts: `Pawn` (clips `idle`, `walk`), `Truck`, `Drone`
(clip `hover`), `Train` / `TrackBeam` / `TrackPillar`, `AptBase` / `AptMid` / `AptTop`
(`extras.stack` = height the next floor sits at), `Snap_*` BuildSnap pieces (`extras.role`:
ground / wall / corner / roof / trim / top; one cell = `extras.cell` board units; the BuildSnap
file is read from the pack folder's `BuildSnap.glb`), `CityTower` / `CitySlim` / `CityStation` /
`CitySmall` / `CityBridge` / `CityMega` (`extras.size`; from the pack folders `futuristic_city/`
and `futuristic-city-mega/`, the two Futuristic City downloads unzipped), `CityDystopia`, `CityCyberpunk`
(pack folders `futuristic-dystopian-city-gameready/`, `cyberpunk-city/`), and the road tiles
`RoadStraight` / `RoadCross` / `RoadT` / `RoadCurve` / `RoadCrossing` / `LightPole` (`road-modular/`). Materials named `PLAYER_GLOW` glow in the
player's colour; `extras.playerTint` marks parts tinted towards it.
