# 3D models: where they come from

Every model in this folder is made for this game. There are no third-party models in it, so none
needs a licence or a credit.

The sources are in `models-src/`, one folder per group, each with the script that makes its models.
`models-src/apartments/` holds DanVibesTTV's own Blender buildings. The game shows the reworked ones in
`models-src/apartments-new/`; `npm run models -- apartments-blender` puts his back.

## Rebuilding

    npm install
    npm run models:check          # sizes, triangles, materials, skeletons, clips
    npm run models                # all files; npm run models -- cars,signs for some (jobs: build-models.mjs)

The output is plain glTF 2.0 (no Draco, Meshopt or textures), so another engine such as Godot can import
the same files. Everything is at board scale, facing +Z. Materials named `PLAYER_GLOW` glow in the player's
colour; `extras.playerTint` marks parts tinted towards it. What the files hold:

- `pawn-bot.glb`: `Pawn` (clips `idle`, `walk`); `drone.glb`: `Drone` (clip `hover`).
- `cargo-truck.glb`: `Truck`; `monorail.glb`: `Train`, `TrackBeam`, `TrackCurve`, `TrackPillar`.
- `apartments.glb`: `AptStage1…4`, `AptFloor1…3`, `AptRoof` (`extras.height`).
- `commercial.glb`: `ComFood1` … `ComTransit2`, one per type and level.
- `city-plaza.glb`: landmarks (`extras.kind`) and the tower kit `Kit_*` (`extras.role`:
  ground / wall / corner / roof / trim / top; one cell = `extras.cell` board units).
- `city-megastructure.glb`: `Mega_0` (core) … `Mega_8`; `city-streets.glb`: `Streets`. Both in board
  coordinates.
- `veh-cars.glb`: `Car1…5` (taxi, courier van, sports car, bubble car, pickup; painted with vertex colours);
  `veh-walker.glb`: `Walker`.
- `set-turret.glb`, `set-lift.glb`, `set-holobot.glb`: the set pieces (clip `idle`).
- `prop-pathlight.glb`, `prop-streetlight.glb` (arm towards +Z), `prop-trafficlight.glb` (foot of the pole
  at its origin, arm towards +X).
- `prop-billboards.glb`: `Billboard1…3` and `Poster1…3`, whose displays are a material named `SCREEN`
  with texture coordinates 0…1 across each display.
