# Phase 7 — Ranged Attack & Level 2 (Sharks + Shipwreck)

## Goal

Add the rock-pickup-and-throw mechanic and sharks. Build out level 2 (8 rooms, shipwreck theme, jellyfish + sharks + rock pickups). After this phase: the player has a real reason to scout for rocks before approaching a shark, the level-1 → level-2 transition lands in a meaningfully harder world.

## Scope

### New mechanics

- `src/combat.js` — extend with `pickUpRock`, `throwRock`. Track `state.lobster.carryingRock: boolean`.
- `src/projectiles.js` (new module) — owns rock-in-flight state. Each projectile: `{ tileX, tileY, direction, spawnedAt }`. Tick advances by ~**1 tile per 80ms** (so projectiles move *much* faster than the tick rate; they sub-tile-step within `loop.js`).
- `src/enemies.js` — extend with shark patrol. Same back-and-forth model as jellyfish but cadence every **2 ticks** (50% faster than jellyfish/jellyfish at every-3 — matches the POC's playtested feel).

### Level 2 content

- `levels/level2.txt` — 8 rooms, shipwreck theme, mix of jellyfish + sharks, rocks placed where the player can grab one before a shark fight. Cheese hidden in dead-ends to encourage exploration (master spec § Levels difficulty ramp).

### Theme

- `render.js`'s shipwreck theme draws plank/debris background and broken-hull walls (placeholder geometry; real art Phase 12).

## Behavior to nail

### Rocks (master spec § Combat → Ranged attack)

- `R` tile in level file is a rock pickup.
- Walking onto an `R` while not carrying: pick up. Tile becomes open water for the rest of the level (consumed).
- Walking onto an `R` while already carrying: no-op, rock stays on the tile.
- **Carried rock persists across room transitions** (state lives on the lobster, not on the room).
- Carried rock does **not** persist across level transitions (cleared by `loadLevel`).
- HUD: a small 🪨 indicator next to hearts when carrying.

### Throw mechanic

- Pressing attack while carrying throws instead of meleeing.
- Projectile spawns one tile in front of the lobster (so it doesn't immediately kill an enemy on the lobster's tile — that case never makes sense in tile-based contact damage anyway).
- Travels in `facing` direction at ~1 tile per 80ms.
- **Hit enemy → enemy defeated, projectile consumed.**
- **Hit wall → projectile disappears.**
- **Mid-flight at a room transition → projectile vanishes at the room boundary** (master spec). Don't try to carry projectiles across rooms.
- Cooldown: same 350ms global cooldown as melee (the carry/throw shares the attack channel).

### Sharks

- Cadence every 2 ticks → 50% faster than jellyfish/jellyfish.
- Same patrol model as jellyfish: back-and-forth on a horizontal or vertical run, reverses on walls.
- Same damage rules as jellyfish (1 heart, 1s invuln). The challenge is *positioning*, not different damage.

## Tests

### Vitest (unit)

- `pickUpRock` flips carrying flag, removes tile.
- `pickUpRock` while carrying is a no-op.
- `throwRock` spawns projectile, clears carrying flag.
- Projectile sub-tick movement: at 80ms-per-tile, one projectile traverses N tiles in N×80ms.
- Projectile-vs-wall, projectile-vs-enemy outcomes.
- Room transition mid-flight: projectile cleared.
- Shark patrol cadence (every 2 ticks).

### Playwright (browser)

`tests/e2e/cheese-quest-ranged.spec.js`:

- **Pick up rock**: walk onto an `R` tile → `state.lobster.carryingRock === true`; tile becomes open water in the room state.
- **Pick up second rock = no-op**: while carrying, walk onto another `R` → still carrying one; the second tile is unchanged.
- **Carry across rooms**: pick up rock, transition through a door → `state.lobster.carryingRock` still true.
- **Drop rock on level transition**: pick up rock, advance to level 2 via `loadLevel(2)` → `state.lobster.carryingRock === false` (clarification beyond master spec, see Phase 5).
- **Throw kills enemy at range**: position lobster facing a shark 4 tiles away, press attack → projectile spawns; wait for it to traverse → shark gone, projectile gone.
- **Throw vs wall**: face a wall, throw → projectile vanishes on wall hit, no enemy affected.
- **Mid-flight room transition clears projectile**: throw, then immediately step onto a door → after transition, `state.projectiles` is empty.
- **HUD rock indicator**: when carrying, `[data-testid="rock-indicator"]` is visible; when not carrying, hidden.

### Manual

- Level 2 can be completed start-to-finish.

## Definition of done

- [ ] Level 2 loads after beating level 1.
- [ ] Sharks patrol and damage the lobster on contact, faster than jellyfish.
- [ ] Rocks pick up; HUD indicator shows.
- [ ] Throwing kills enemies at range; misses hit walls and vanish.
- [ ] Crossing a door mid-flight: projectile vanishes; the lobster keeps the rock if not yet thrown.
- [ ] Level 2 is completable.
- [ ] Playwright ranged spec covers pickup, carry-across-rooms, drop-on-level-change, throw outcomes, HUD indicator.
- [ ] `npm run check` clean.

## Out of scope

- Octopus / ink (Phase 8).
- "First rock pickup" dialogue from Bousey (Phase 10).
- Save persistence of carrying flag (Phase 11; for now, page reload starts fresh from level 1).
