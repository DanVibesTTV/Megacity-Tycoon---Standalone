# Building models in Blender at game scale

The board can be exported as `.glb` files to use as a background layer in Blender, so new
buildings and clutter are made at the size the game shows them, with no scaling afterwards.

```
npm install
npm i --no-save playwright && npx playwright install chromium
node tools/blender/export-board.mjs            # → dist/blender/
```

It plays the game in a hidden browser at 1920×1080 and writes:

| File | What is in it |
| --- | --- |
| `megacity-board.glb` | A new game: board, the four network lanes, the monorail track round the edge, the first city lot and streets, street props, 4 pawns, 2 dice |
| `megacity-board-late-game.glb` | Every property owned: the whole plaza city (and everything above) |
| `camera.json` | The in-game camera, in game coordinates |

Both `.glb` files hold the camera as **GameCamera**. Text labels, lights and the turn light sweep
are left out. Model textures are shrunk to 1024 px (the board's own texture keeps full size).

## Scale and coordinates

- **1 Blender unit (metre) = 1 game unit.** Unit scale 1.0, metric.
- Blender's glTF import turns the game's Y-up into Blender's Z-up: game (x, y, z) → Blender (x, −z, y).
  The board centre is the origin; the near edge of the board (The Rustline, squares 1–4) is at −Y.
- The board's top surface is at **Z = 0.40**. Models stand on that.
- Board: about 20.5 m across the flats. Squares are 2.7 m deep; an edge square is about 1.34 m wide
  at its outer edge. The plaza city sits on roughly X −4.5…4.5, Y −1.6…5.2.

## The in-game camera

The camera is the same at every resolution: only the width of the view changes (the side panel
takes the right part of the window, so 1920×1080 shows a 1560×1080 board view; 2560×1440 → 2081×1440;
3440×1440 → 2961×1440).

| Setting | Value |
| --- | --- |
| Location | X 0, Y −20.8494, Z 29.5762 |
| Rotation (XYZ Euler) | X 34°, Y 0°, Z 0° |
| Looks at | X 0, Y −0.9, Z 0 (34° from straight down) |
| Sensor fit | **Vertical** (sensor height 24 mm) |
| Field of view | 34° vertical → focal length 39.25 mm |
| Clip start / end | 0.5 m / 200 m |
| Render resolution | 1560 × 1080 (as at 1920×1080) |

In game coordinates (three.js): position (0, 29.576, 20.849), target (0, 0, 0.9), vertical fov 34°.
The values come from `Stage.frame()` (renderer/stage.js) with the arguments in
games/megacity/renderer.js (`stage.frame(R_BOARD * 2, { tilt: 34, … })`); if those change, run the
export again.

Use **Sensor fit: Vertical**. With Auto, Blender would keep the horizontal angle instead and the
picture would not match the game on a wider or narrower render size.
