# Cheese Quest - Top-Down Lobster Game — Technical Spec

## Premise

A top-down 2D Zelda-style game for a young child. **Lobstery** (a lobster) is sent by **Bousey** (the "Boss Mouse") to recover cheese stolen by a raccoon and hidden across the ocean in sealed containers. Lobstery navigates undersea mazes across multiple rooms, avoiding enemies, collecting all the cheese in each level, and reaching a finish flag. The game is paced as a casual story the child can play at their own speed across **3 levels of increasing difficulty**, each with a distinct visual theme. Story beats are delivered through a Bousey talking-head that pauses gameplay (see Story). Art will be hand-drawn in Procreate by the child; emoji placeholders are used until real art lands.

## Tech Stack

- **Plain HTML/CSS/JS** as the deployed artifact — no bundler, no transpile step, no framework.
- **ES modules** (native `<script type="module">`) for code organization across multiple files.
- **Canvas-based rendering** (single `<canvas>` element).
- **Dev tooling** (NPM): ESLint for linting, Vitest for unit tests, TypeScript compiler in `checkJs` mode for JSDoc-based type checking. None of these affect the deployed artifact.
- **Local dev server**: `npx serve` (or equivalent). ES modules require HTTP — `file://` won't work.
- `imageSmoothingEnabled` left default-on for smooth scaling.

### Portability goal

The deployed artifact (HTML + CSS + JS modules + level files + assets) is just static files dropped on any web server. If the dev tooling rots in 10 years, the game still runs — only the test/lint pipeline breaks.

## Project Structure

The game lives at `public/cheese-quest/` in this site repo and is served as a static subdirectory (reachable at `/cheese-quest/`). Dev tooling (`package.json`, ESLint config, Vitest tests) lives at the **repo root** and applies to all of `public/`, not just the cheese-quest subtree — so the same lint/typecheck/test pipeline covers the rest of the site too.

```
/                              # repo root
  package.json                 # dev-only deps (eslint, vitest, typescript for checkJs)
  eslint.config.js
  jsconfig.json
  vitest.config.js
  tests/                       # Vitest unit tests; not served
  public/                      # the deploy target (npx netlify deploy --dir=public)
    index.html                 # site landing
    cheese-shop.html
    penguin-glide.html
    cheese-quest/
      index.html
      styles.css
      src/
        main.js                # entry, game loop, requestAnimationFrame
        input.js               # keyboard + on-screen gamepad, tap-vs-hold
        render.js              # canvas drawing
        world.js               # rooms, doors, tile lookup
        movement.js            # tile-based movement + slide animation
        combat.js              # melee, ranged (rock throw), heart drops
        enemies.js             # patrol AI, ink mechanic
        level.js               # level file fetch + parse
        save.js                # profile + localStorage persistence
        ui.js                  # HUD, profile picker, level transitions
      levels/
        level1.txt
        level2.txt
        level3.txt
      assets/                  # sprites once real art lands
```

Because the dev tooling lives outside `public/`, `npx netlify deploy --dir=public` already excludes `node_modules/` and `tests/` automatically — no deploy filter needed.

## World Structure

- **64px tiles**, **640×640 canvas**, default **10×10 tile rooms**. Rooms can be smaller or larger per level if a design calls for it.
- **Multi-room layout per level**: rooms defined in a level file. Adjacency is declared via an ASCII **super-map** at the top of the file (each `[XX]` cell = one room, `[  ]` = empty). Doors auto-pair across the shared edge of super-map-adjacent rooms (see Level Files).
- **Doors** are a tile type (🚪), single-tile, placed on room edges. Stepping onto a door triggers an instant room swap (no slide between rooms).
- On room entry, the lobster lands on the entry door. A `justTransitioned` flag suppresses an immediate bounce-back. Tapping or holding the door's through-direction while standing on it overrides suppression and goes back through.
- **Background**: themed per level (sand-checker for level 1, etc.). Walls (themed: seaweed → coral → ?) are tile sprites drawn on top.
- Tile types: open water, wall, cheese container, finish flag (🏁), door, lobster spawn, **rock pickup** (level 2+).

## Levels

Three levels, completed in order. Beating the finish flag in level N unlocks (and auto-advances to) level N+1. After level 3, the player sees a completion screen and can reset progress from the profile menu.

| Level | Rooms | Enemy types          | Walls / theme | New mechanic         |
| ----- | ----- | -------------------- | ------------- | -------------------- |
| 1     | 4     | Jellyfish (slow)     | Seaweed       | —                    |
| 2     | 8     | Jellyfish + sharks   | Shipwreck     | Rocks (ranged)       |
| 3     | 12    | + octopuses (ink)    | Coral         | Ink + more rocks     |

- **Difficulty ramps via**: room count, enemy count and variety, cheese hidden deeper from critical paths (dead-ends, backtracking, more exploration).
- Adjacency is geometric (super-map cells touching left/right or up/down). Dead-ends and branching layouts are fine. Non-grid topologies (e.g. teleport rooms) aren't expressible — and that's intentional, the player's mental model stays "where I see the rooms is where they are."

## Level Files

Plain-text format, fetched at runtime, designed so a kid can edit in any text editor.

### Format

One file per level. A small header (`name:`, `theme:`, `map:`) followed by one ASCII grid per room.

The **super-map** is the load-bearing concept: each `[XX]` cell in the `map:` block is a unique 2-character room ID; `[  ]` (two spaces between brackets) marks an empty cell so the grid can be non-rectangular. Rooms whose cells are adjacent left/right or up/down in the super-map share an edge. Door tiles placed on the corresponding edges of those rooms auto-pair by matching cross-axis position (no labels needed).

```
name: Level 1 — The Seaweed Shallows
theme: seaweed

map:
  [SS][GG]
  [PP][AA]

[SS]
##########
#L.......#
#........#
#...C....#
#........#
#........_     ← right-edge door at y=5 — pairs with GG's left at y=5
#........#
#...o....#
#........#
####_#####     ← bottom-edge door at x=4 — pairs with PP's top at x=4

[GG]
##########
#........#
#........#
#..C.....#
#........#
_........#     ← left-edge door at y=5 (matches SS's right at y=5)
#........#
#....o...#
#........#
####_#####
...
```

### Legend

| Symbol | Meaning                                                              |
| ------ | -------------------------------------------------------------------- |
| `.`    | open water (in a room grid)                                          |
| `#`    | wall                                                                 |
| `_`    | door (auto-pairs with the super-map neighbor on this edge)           |
| `L`    | lobster spawn (one per level — the room containing it is the start)  |
| `C`    | cheese container                                                     |
| `F`    | finish flag (one per level)                                          |
| `R`    | rock pickup (level 2+)                                               |
| `j`    | jellyfish patrol anchor                                              |
| `s`    | shark patrol anchor                                                  |
| `k`    | octopus (kraken) patrol anchor                                       |

- Patrol direction is encoded explicitly per anchor in the implementation (default right, auto-reverses on wall; spec'd as "infer from surrounding tiles" but Phase 6 settled on explicit-with-default — see [phase-06](phases/phase-06-combat-enemies.md)).
- Comments: lines beginning with `#` outside a room grid block are ignored. Inside a grid, `#` is a wall.
- **Validation at load time**:
  - Exactly one `L` and exactly one `F` per level.
  - Every super-map cell has a `[XX]` grid block (and vice versa); duplicate IDs in the map are rejected.
  - Door tiles must sit on a perimeter edge whose super-map side has a neighbor.
  - Doors paired by cross-axis position; mismatched positions error.
  - Patrols don't overlap cheese, finish, spawn, doors, rocks, or each other.
  - Bad files fail loudly with a console error naming the offending room.

## Movement Model

**Tile-based logic with animated sliding between tiles.** All entities have integer `(tileX, tileY)` positions; visual position interpolates during slides.

### Tap-vs-hold input

- Tap a *new* direction → turn only (no movement).
- Tap the direction already facing → step one tile.
- Hold past a threshold → continuous movement.
- Tap threshold is tunable via slider (default **80ms**).

### Smoothness rules for held movement

- Slides chain immediately at slide-complete (don't wait for the next tick boundary) — eliminates inter-tile gaps.
- Continuous slides use **linear easing**; only the **final** tile in a sequence uses ease-out — no per-tile deceleration.

### Four-directional facing

Tracked as a unit vector for all four directions. The 🦞 emoji placeholder uses four pure rotations. **When real Procreate art lands, switch to: art drawn facing right, horizontally flipped in code for left-facing.**

## Tick Rate

- Discrete tick advances the simulation, default **200ms**, tunable via slider.
- Each tick:
  1. Read currently-held keys / button state.
  2. If a direction is held and the lobster isn't mid-slide, attempt to move one tile.
  3. Advance enemies according to their per-type cadence.
  4. Advance projectiles (thrown rocks).
  5. Advance ink timers.
  6. Check collisions (lobster vs. enemies, lobster vs. cheese, lobster vs. flag, lobster vs. rock pickup, projectile vs. enemy/wall).
  7. Apply consequences.
- **Rendering** every animation frame via `requestAnimationFrame`, independent of tick rate.

## Collision

Integer tile comparison — two entities collide if they share a tile (or are about to move into the same tile). No AABB. Wall collision: before committing a move, check if the destination tile is a wall.

## Combat

### Melee

- **Space** (or on-screen attack button) attacks the tile directly in front of the lobster.
- **200ms 💥 burst** on the target tile, plus a small lobster lunge animation.
- **350ms cooldown** between attacks.
- Defeated enemies are removed for the rest of the run (until respawn or restart).

### Heart drops

- On a successful kill, with probability **p = 0.25** (tunable), a heart pickup appears on the tile where the enemy died.
- Walking over a heart pickup restores 1 heart (capped at the lobster's max — see Damage).
- Heart pickups persist on the tile for the rest of the run unless collected.

### Ranged attack (rocks)

- Rocks are tile pickups (`R`) placed in level files starting in level 2.
- Walking over a rock picks it up. The lobster carries **at most one rock** at a time. Walking over a second rock while already carrying one does nothing (rock stays on the tile).
- **Carried rocks persist across room transitions** — Lobstery brings a rock with them through doors.
- While carrying a rock, the attack button **throws** instead of meleeing. The rock travels in the lobster's facing direction at a fixed speed (~**1 tile per 80ms**) until it hits an enemy (kill, rock consumed) or a wall (rock disappears).
- **Thrown rocks (projectiles) do not cross rooms** — if mid-flight when a transition would happen, they vanish at the room boundary. In practice this is rare since rocks travel fast.
- HUD shows a small rock indicator when carrying.

## Enemies

Three types, introduced progressively:

| Type         | Cadence (ticks/move) | Patrol   | Special                                       |
| ------------ | -------------------- | -------- | --------------------------------------------- |
| Jellyfish    | every 3              | h or v   | none — slow, predictable. Levels 1–3.         |
| Shark        | every 2              | h or v   | 50% faster than jellyfish. Levels 2–3.        |
| Octopus      | every 3              | h or v   | **ink** — see below. Level 3.                 |

Lobster moves every 1 tick.

### Ink (octopuses)

- When the lobster is within **2 tiles** (Chebyshev distance) of an octopus, the octopus emits ink: a small cluster of tiles around the octopus is **inked** for **3 seconds**.
- Inked tiles render as opaque ink blots that **completely hide** the octopus (and anything else underneath). Tiles outside the ink render normally — vision elsewhere is **not** obscured.
- All player actions still work normally on or near inked tiles: movement, melee attacks, ranged throws, door transitions. The challenge is purely *informational* — you're tapping blindly because you can't see the octopus inside the ink.
- The octopus continues to patrol on its normal cadence and **still damages the lobster on collision**, even while hidden by ink. Heart loss + invulnerability flash apply as usual.
- Octopus patrol is unaffected by ink, so an attentive player can still predict its position from its last-seen cadence and direction.
- Ink does not stack; re-triggering refreshes the timer on the affected tiles.

### Patrol AI

- Simple back-and-forth, reverses on hitting a wall.
- **Verified at level-load**: patrols don't step on cheese, finish flag, lobster spawn, doors, rocks, or each other.

### Per-level state (no per-room reset)

State persists across room transitions for the duration of the level:

- **Defeated enemies** stay defeated.
- **Collected rocks** stay collected (the tile remains empty).
- **Collected heart drops** stay collected.
- **Uncollected heart drops** that landed on a tile remain there.
- Patrol positions of *living* enemies reset to their patrol anchor when their room is left and re-entered (we don't simulate offscreen rooms).

Death-respawn refills hearts and teleports to the level spawn but does **not** revive defeated enemies or restore consumed rocks. Only a **level transition** (advancing or restarting) resets level state.

## Cheese & Win Condition

- **Cheese is global within a level** — counter spans rooms in the current level. Collected cheese stays collected when re-entering a room.
- **Finish flag (🏁)** is the per-level win target.
- Player must collect all cheese in the level before touching the flag.
- Flag bobs subtly when cheese is incomplete, more excitedly when complete.
- Touching the flag with all cheese collected → level complete → auto-advance to next level (or completion screen if level 3).

## Damage & Game Feel

- Lobster has a **max-hearts pool** that starts at **3** and grows up to a hard ceiling of **10** as the player collects heart pickups beyond a full pool.
- Current hearts start at the pool size; on enemy contact, lose 1 heart and gain **1 second of invulnerability** with a flashing visual.
- On 0 hearts: respawn at the current level's spawn with the pool refilled. **No game-over screen.**
- Heart pickup behavior: if current hearts < pool, restore 1; if already full and pool < 10, grow pool by 1 (and current with it). HUD shows the full pool.

## Story

### Plot

A raccoon stole cheese belonging to **Bousey** ("Boss Mouse") and hid it in sealed containers across the ocean. Bousey enlists **Lobstery** to recover the cheese.

### Talking-head delivery

Story beats are delivered through a **talking-head dialogue overlay**:

- A character portrait (Bousey by default; future characters reuse the same component) on one side of the canvas with a text panel on the other.
- Text appears in chunks; the player taps / clicks / presses any input to advance to the next chunk. The final tap dismisses the overlay.
- **While the overlay is active, gameplay is fully paused**: ticks don't advance, enemies don't move, ink timers freeze, projectiles freeze, invulnerability timers freeze. Input is consumed by the dialogue UI (movement keys advance text; nothing reaches the game).

### Trigger points

Bousey speaks at:

1. **Game start** (intro) — explains the premise the first time a profile reaches level 1. Stored as a per-profile `intro_seen` flag so it doesn't replay.
2. **Each cheese recovered** — short reaction line (varies by cheese count or randomized from a pool — TBD when writing dialogue).
3. **Start of each new level** — sets the scene for the new theme.
4. **First rock pickup** — explains the throw mechanic. Per-profile `first_rock_seen` flag.
5. **Beating a level** — congratulatory beat; in the case of level 3, this is the final scene.

### Future characters

The talking-head component should be parameterizable on `{ portrait, name, lines }` so additional characters (TBD) can use it without code changes — just new dialogue entries.

### Dialogue source

Dialogue lines live in a separate plain-text or JSON file (e.g. `levels/dialogue.txt`) so they can be edited without touching JS. Format TBD when authoring begins.

## Profiles & Save

- All persistence in **localStorage** under a single key (e.g. `cheeseQuest:v1`).
- **Profiles**: a list of named profiles. Launching the game shows a profile picker (with "new profile", "delete profile"); last-used profile is remembered and pre-selected.
- **Per-profile state**:
  - Current level (1–3) and current room within it.
  - Current heart count and pool size.
  - Whether Lobstery is currently carrying a rock.
  - Per-level state: cheese collected, enemies defeated, rocks consumed, heart drops collected, heart drops still sitting on tiles.
  - Story flags: `intro_seen`, `first_rock_seen`, etc. (per profile).
  - Completion flag if level 3 is finished.
- **Auto-save**: on level transition, on cheese pickup, on room transition, and after a dialogue overlay closes. Mid-slide and mid-fight state is **not** serialized — load drops you at your last room entry with current heart count.
- **Reset**: profile menu offers "reset progress" (per profile). After completing level 3, the completion screen also offers reset.
- **No "best run" / time / score tracking** — this is a story game, not a leaderboard.

## Input

### Keyboard

Arrow keys (or WASD) for movement, Space for attack. Tap-vs-hold logic applies.

### On-screen gamepad

Always visible, works alongside keyboard:

- 4-directional D-pad and a round attack button.
- Layout switches via media query at **900px**:
  - **Narrow viewport**: canvas full-width on top, D-pad bottom-left, attack button bottom-right.
  - **Wide viewport**: D-pad left of canvas, attack button right of canvas.
  - D-pad and attack are vertically centered against each other in both layouts.
- Reuses the keyboard input pipeline: `pressDirection` / `releaseDirection` / `pressAttack` are called by both keyboard listeners and pointer-event handlers, so tap-vs-hold, facing, and door-through logic work identically for buttons.

### Mobile gotchas handled

- Viewport meta tag set.
- `touch-action: manipulation` on buttons (no double-tap zoom).
- `touch-action: none` on canvas (no pan/zoom on drags).
- `user-select: none` (no iOS callouts).
- `overscroll-behavior: none` (no pull-to-refresh).
- `pointerleave` releases held keys (drift-off doesn't strand input).
- `setPointerCapture` for stable event flow.

## Visual Style

- Bob/sway animations via `Math.sin` to add life to static sprites.
- Per-level theming swaps the wall sprite, background pattern, and ambient color tint.
  - Level 1 (Seaweed): sand-checker background, seaweed walls.
  - Level 2 (Shipwreck): wooden plank / debris background, walls made of broken hull pieces, crates, anchors, and other junky wreckage.
  - Level 3 (Coral): brighter reef background, coral walls — fits the octopus reveal.
- Hearts displayed in HUD; cheese counter in HUD; rock indicator when carrying.
- Compact UI chrome (see below).

## UI Layout

Stripped of vertical chrome to maximize playable canvas:

- No page title.
- Body padding 8px, gap 8px.
- HUD font 0.95rem.
- Canvas border 3px on desktop; **no border on narrow viewports** — canvas reaches viewport edges via negative margin escaping body padding.
- Hint text 0.75rem.
- Slider controls compacted.
- Profile picker and level-complete screens are full-canvas overlays styled to match the in-game theme.

## Art Pipeline (For When Real Art Lands)

- Sprites drawn in Procreate at **512×512 PNG, transparent background**.
- All creatures drawn **facing right**; flip horizontally in code for left-facing.
- Sprites scaled to ~64×64 at draw time.
- **1 static drawing per creature** + canvas transforms for life. Optional second pose for attack/scared moments.
- Wall tiles: 1 drawing per theme (seaweed, shipwreck, coral). Shipwreck may need a small set of variants (planks, crates, anchors) since it's visually busier than the others.

## Out of Scope

- Pixel-precise / continuous movement.
- AABB collision.
- Pathfinding.
- Scrolling camera (rooms are flip-screen).
- Online multiplayer or shared saves across devices.
- Difficulty settings beyond the 3-level progression.

## Open Questions

All major mechanics are specced. Numeric tuning values (ink radius/duration, rock throw speed, tap thresholds, tick rate) are tunable in-game via sliders and will settle during playtesting. Dialogue authoring (line content, exact triggers per cheese count) happens once gameplay is running.
