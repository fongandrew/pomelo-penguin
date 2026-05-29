# Phase 3 — Movement & Keyboard Input

## Goal

Lobstery becomes controllable. After this phase: arrow keys (and WASD) move the lobster around the single hardcoded room from Phase 2, with tile-based movement, animated slides, four-way facing, tap-vs-hold, and wall collision. Still no doors, no enemies, no cheese.

## Scope

### New modules

- `src/input.js` — keyboard listeners. Owns the held-keys map and the tap-vs-hold state machine. Exposes `pressDirection(dir)`, `releaseDirection(dir)`, `pressAttack()`, `releaseAttack()` so Phase 9 can reuse the same pipeline for the on-screen gamepad.
- `src/movement.js` — owns slide state (`{ fromTile, toTile, startedAt, durationMs, easing }`) and the per-tick "should we step" check. Exposes a pure `tryStep(state, direction) → boolean` that returns whether a step was committed.

### `world.js` updates

- Walls are queried via `isWallAt(world, tileX, tileY)`. Used by `tryStep` to reject moves into walls.

## Behavior to nail (from master spec)

Re-state because these are the load-bearing rules of game feel:

### Tap-vs-hold

The decision is **continuous via held-time check**, not a release-time decision. Three rules cover all cases:

- **On keydown** (key was not previously held):
  - If pressed direction matches current facing → **queue a single-tile step** (drained next render frame). Feels instant.
  - If pressed direction differs from facing → **rotate immediately**; no step.
  - If standing on a door and the pressed direction is the door's through-direction → queue a door transition (overrides justTransitioned).
- **Every frame, while a key is held**: `getMoveDirection(now)` returns the most-recently-pressed direction whose held duration ≥ tap threshold (default **80ms**, slider-tunable). If non-null and the lobster isn't sliding, start a new slide in that direction.
- **Slide-complete chaining**: at the moment a slide finishes, immediately call `getMoveDirection`; if a held direction qualifies, start the next slide right then (don't wait for the next tick boundary). Eliminates inter-tile gaps during continuous movement.

Net effect:
- Tap a new direction → instant turn (no step), threshold never matters.
- Tap the same direction → instant single-tile step (queued tap-move, drained in render).
- Hold any direction past 80ms → continuous gliding.
- Tap-then-hold the same direction → instant step, then once threshold elapses, continuous gliding kicks in.

OS-level key repeat is ignored: only the first `keydown` per physical press triggers a state change (track via `e.repeat` on keyboard, or a held-set check in `pressDirection`).

### Slide animation

- Each step is a visual slide from `fromTile` to `toTile` over `slideMs`. `slideMs` ≤ `tickMs` so a slide can complete within one tick boundary at default settings; if `tickMs` is shortened by the slider, slides shorten with it.
- **Continuous slides chain immediately on slide-complete**, not on the next tick boundary. This is the fix for inter-tile gaps the master spec warns about.
- **Linear easing during continuous movement**; **ease-out only on the final tile** of a held sequence. Detect "final tile" as: the input was released or the next tile would hit a wall.

### Four-directional facing

- `state.lobster.facing` is one of `'up' | 'down' | 'left' | 'right'`, stored as a unit vector for math.
- Emoji renderer uses pure rotations of 🦞 (Phase 2 / 3 placeholder); switch to right-facing-art-flipped-horizontally when real art lands (Phase 12).

### Wall collision

- Before committing a step, check the destination tile via `isWallAt`. If wall, reject the step. Facing still updates if the press was a turn.

## Edge cases to handle (often missed)

- **Press during slide**: queue at most one direction. If the queued direction is opposite the slide direction, drop the slide immediately and reverse on next tick — gives the kid responsive controls without pixel-precision.
- **Two arrow keys held**: last-pressed wins. Don't try to do diagonal movement (master spec is strictly 4-directional).
- **Window blur / tab hidden**: release all held directions. Otherwise the lobster keeps moving when the user comes back, which feels haunted.
- **Repeat fire from OS-level key repeat**: ignore. `keydown` only triggers a new press if the key wasn't already held (track via Set).

## POC reference

POC implements every piece of this phase. Specifically:

- `pressDirection` / `releaseDirection` (~lines 514–548) — the keydown decision tree.
- `getMoveDirection` (~633–647) — held-time threshold check.
- `tryStartLobsterMove` (~731–767) — slide setup + `canChainNextMove` for linear-vs-easeOut.
- `tryTapMove` (~799–833) — drains the keydown-queued single-tile step.
- `updateLobsterVisual` (~911–957) — slide interpolation + chain-on-complete.
- `easeOutQuad` + the `lobster.continuous` flag — final-tile-only easing.
- Window blur / OS key-repeat handling — already correct.

Port forward, split across `input.js` and `movement.js` per master spec's module list.

## Tests

### Vitest (unit)

- `movement.tryStep`: pure-function tests for tap, hold, wall rejection, facing update.
- `input` state machine: feed synthetic press/release events with fake timestamps, assert the right `pressDirection`/`releaseDirection`-equivalent actions get emitted.
- `canChainNextMove`: a held direction that probes a wall returns false; one probing open water returns true.

### Playwright (browser)

`tests/e2e/cheese-quest-movement.spec.js` — read state via `window.__game.state.lobster`:

- **Tap to turn**: from facing `right`, `page.keyboard.press('ArrowDown')` → `state.lobster.facing` is `down`, `tileX/tileY` unchanged.
- **Tap to step**: from facing `right`, `page.keyboard.press('ArrowRight')` → `tileX` increments by 1.
- **Hold to glide**: `page.keyboard.down('ArrowRight')`, wait 600ms, `page.keyboard.up('ArrowRight')` — `tileX` should have advanced by ≥ 2 tiles (proves continuous chaining without inter-tile gaps).
- **Wall block**: position lobster adjacent to a wall via `window.__game.debug.placeLobster(x, y, facing)`, hold direction → `tileX/tileY` doesn't advance, `facing` may have updated.
- **Tab blur releases**: hold ArrowRight, dispatch a `blur` event on `window` → continuous movement stops within the next tick.
- **OS key-repeat ignored**: simulate fast repeated `keydown` (no intervening `keyup`) — only the first one steps; tap-vs-hold isn't reset by repeats.

Add a debug helper `window.__game.debug.placeLobster(x, y, facing)` for these tests so they don't depend on the room layout. Keep it under `__game.debug` so production-state inspection isn't cluttered.

### Manual

- Hold an arrow key — visually smooth glide across multiple tiles with no gaps.
- Tap perpendicular direction — turns without moving.

## Definition of done

- [ ] All four directions move the lobster.
- [ ] Tap turns; tap-while-facing steps; hold glides.
- [ ] No gaps between tiles during a held glide.
- [ ] Walls block.
- [ ] Tab-blur doesn't strand the lobster moving.
- [ ] Slider for tap threshold and tick rate is wired up (even if the visual styling is rough — the goal is to playtest values quickly).
- [ ] Playwright movement spec covers all six bullets above.
- [ ] `npm run check` clean.

## Out of scope

- Doors and room transitions (Phase 4).
- Attack button behavior (Phase 6 — though `pressAttack` exists as a no-op stub).
- On-screen D-pad (Phase 9).
