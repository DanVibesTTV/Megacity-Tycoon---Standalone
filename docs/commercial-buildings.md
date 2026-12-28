# Commercial buildings (standalone)

Type control can build. Rule `commercial` in `games/megacity/logic.js` (on by default).

## Rules

- From **tier 2** of a type, a player may buy that type's **commercial permit** (`comPermitCost`, 200).
  It is also offered to someone who owns a square of the type with a building on it.
- With the permit, they build **one** commercial building on one of their squares of that type
  (`comCosts[0]`, 150). At **tier 3** they may upgrade it once (`comCosts[1]`, 250).
- The building multiplies that square's **type-tier bonus** (not the district or apartment part):
  ×2, upgraded ×3 (`comMult`).
- The building belongs to the **square**. Sold to the bank, traded, taken over or left by a bankrupt
  player, it stays standing. Buying it from the bank, taking it over (×2) and selling it all include
  the building's cost. Net worth counts buildings and permits.
- It only works for an owner who has the type's permit and tier 2 (the upgrade: tier 3). Otherwise
  it stands **idle** until they get there.
- No takeover protection.

| Type | Base building | Upgrade |
|---|---|---|
| Food & Supply | Cooling Warehouse | Centralized Manufacturing |
| Cybernetics | Implant Clinic | Cyberware Foundry |
| Data | Server Farm | Quantum Datacenter |
| Transit | Freight Depot | Hyperloop Terminal |

## Balance (tools/sim-type-buildings.mjs, 400 bot games per line)

| | Classic, District v Type | Classic 4p: District / Type / Mixed | Classic 4p, 90% end by | Takeovers (4p) |
|---|---|---|---|---|
| Without | 67 / 33 | 53 / 10 / 19 | round 47 | 56 |
| With | 59 / 42 | 34 / 22 / 22 | round 33 | 28 |

Weaker multipliers (×1.5 / ×2) barely helped Type; a dearer permit (300, buildings 200 / 300) was
about the same as these numbers. Side effects: bots put spare cash into buildings, so stakes
(off by default) are rarely bought with commercial on.

## In the game

- Build phase: **Commercial building** (option 7) opens a list (`pickCom`): permits, the base
  building per square, the upgrade. The squares can also be clicked on the board.
- The square card and the hover tip show the building and whether it's working or idle.
- `src/local/commercial-view.js` draws the buildings in the plaza's inner ring, straight in from
  their square, just inside the Data lane, on a plot in the owner's colour, grey and dark while idle.
  Each type has its own model per level (`models-src/commercial/`, e.g. `ComFood1`, `ComFood2`; built
  with `node tools/models/build-models.mjs - commercial`). A type without one yet borrows the apartment
  models at 0.7 scale (base + roof; upgraded: base + floor + roof).
- Lots and set pieces that reach that ring (`clear` in `skyline-plan.js` PLOTS and city-life.js
  PIECES: CitySlim, the 1×1 tower by HK1, HK4, HK5, the walker and the turret) make way while a
  building stands on one of their squares.
