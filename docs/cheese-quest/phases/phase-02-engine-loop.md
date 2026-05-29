# Phase 2 — Canvas, Game Loop, Single-Room Render

## Goal

Stand up the rendering engine and the dual-clock loop (RAF + tick) with a single hardcoded room. At the end of this phase, opening the game shows a 640×640 canvas with a 10×10 grid of open-water tiles, walls around the perimeter, and a stationary lobster emoji at a hardcoded spawn tile. **No input yet** — Phase 3 adds that.

This phase is the smallest possible scaffold that exercises every piece of the engine architecture so later phases plug into the right seams.

## Scope

### New modules (stub-real, not stub-empty)

- `src/main.js` — replace Phase 1 stub. Boots the engine: get canvas, init world, kick off RAF + tick.
- `src/render.js` — exports `draw(ctx, state)`. Clears canvas, draws background tiles, walls, lobster.
- `src/world.js` — for now: a single hardcoded room (10×10 tile array) and lobster `(tileX, tileY)`. No rooms-from-files yet.
- `src/loop.js` (new module, not in master spec but pulled out for clarity) — owns `requestAnimationFrame` and the tick scheduler. Other modules subscribe.

### `index.html` and `styles.css` updates

- `index.html`: add `<canvas id="game" width="640" height="640">`. Any new `<link>` / `<script>` / `<img>` references continue to use **absolute paths** (`/cheese-quest/...`) per the README's cross-cutting convention.
- `styles.css`: center the canvas, add a 3px desktop border per master spec UI Layout. Defer narrow-viewport styling to Phase 9. Any `url(...)` references in CSS use absolute paths too.

## Architecture decisions (lock these in here)

1. **State is a plain object, not a class.** Modules export pure functions that read/write parts of the state object. Simpler to test and serialize (Phase 11 saves it).
2. **`render.js` is pure for the visible state passed in.** No reading globals, no DOM lookups beyond the canvas context. Easier to reason about and to swap in real sprites later.
3. **`loop.js` owns the dual clock.** RAF runs every frame and calls `draw`. The tick is implemented as `if (now - lastTick >= TICK_MS) { tick(now); lastTick = now; }` inside the RAF callback (no `setInterval` — it's harder to pause cleanly). Tick interval starts at the master-spec default of 200ms.
4. **Coordinates are tile-space throughout sim, pixel-space only at the render boundary.** `render.js` multiplies by `TILE_SIZE` at draw time.
5. **HUD is HTML elements**, not canvas-rendered. `<span id="hearts">`, `<span id="cheese-count">`, etc., updated by an `updateHUD()` call from state changes. Avoids canvas font-rendering issues and gives accessibility for free. (Overlays like the profile picker and dialogue *do* render on canvas — see their phases.)

## POC reference

The POC's `loop()` function (lines ~1148–1155) is exactly the shape to port. The POC's `render()` function (~1124–1137) demonstrates the order: drain input queues (tapMove, doorMove, attack) → update visual interpolation → draw layers in z-order. Note that the POC does input drains in render, not tick — this is intentional (frame-responsive input) and we keep it.

## Tick scheduling detail

Per master spec, tick is 200ms default but tunable. Implementation:

```js
// inside loop.js
let lastTickAt = 0;
function frame(now) {
  if (now - lastTickAt >= state.tickMs) {
    tick(state);
    lastTickAt = now;
  }
  draw(ctx, state);
  requestAnimationFrame(frame);
}
```

If `tickMs` changes mid-game (slider), the next tick fires at the new interval. Don't try to be clever about catching up missed ticks — pause the game when the tab is hidden (Phase 12 polish) rather than queueing.

## Render output for this phase

- Sand-checker background (level 1 theme) — alternating tiles of two beige shades.
- Wall tiles drawn as plain emoji 🌿 or a flat green block — final seaweed sprite is Phase 12.
- Lobster as 🦞 emoji, rotated to face right, drawn at its `(tileX, tileY)` position.
- No HUD, no cheese, no enemies, no doors yet — those are later phases.

## Test hook: `window.__game`

This phase **establishes the test hook that every later phase uses for Playwright verification**. After `start()` boots, expose the live state object and a few helpers on `window.__game`:

```js
// at the bottom of main.js (or via a tiny debug.js module)
window.__game = {
	state,                  // the live state object — read-only from tests' perspective
	tickCount: () => state.tickCount,
	pause: () => { state.paused = true; },
	resume: () => { state.paused = false; },
};
```

Why expose it always (not behind a `?debug=1` flag): there's no build step, dev = prod, and a kid's-game's "memory of game state in console" is harmless. Phases 6+ extend `window.__game` with debug helpers (e.g. `setHearts`, `stubRng`) — keep them under a `__game.debug` namespace if they grow noisy.

**This hook is the contract Playwright uses.** Tests should read `window.__game.state` rather than try to read canvas pixels — pixel diffs are fragile for procedurally-animated content.

## Tests for this phase

### Vitest (unit)

- `world.js` exposes a default room with expected dimensions and a spawn position.
- `render.js`'s tile-coordinate-to-pixel math (export the helper, test it).
- `loop.js`'s tick scheduling — given a fake clock, `tick` is called the expected number of times.

### Playwright (browser)

Extend `tests/e2e/cheese-quest-boot.spec.js` (or add `tests/e2e/cheese-quest-render.spec.js`):

- Canvas element exists with `width=640 height=640`.
- `window.__game.state.lobster.tileX` and `tileY` equal the room's spawn coordinates after boot.
- `window.__game.tickCount()` increases over time — sample twice with a 500ms gap, second value is greater than first. Proves the loop is actually running.
- No console errors during the first second of runtime (existing boot-spec assertion already covers this for Phase 1; keep it green).

## Definition of done

- [x] Visiting the game shows a 640×640 canvas with the level-1 background, wall border, and a 🦞 emoji at the hardcoded spawn tile.
- [x] No console errors. RAF is running (visible via DevTools performance panel or a frame-counter log).
- [x] Tick advances at 200ms (verified by the Playwright `tickCount()` test, not by a stray `console.log`).
- [x] `window.__game.state` is reachable from `page.evaluate()` and contains `lobster`, `currentRoom`, `tickCount`.
- [x] `npm run check` is clean (lint + typecheck + vitest + playwright).

## Out of scope (deferred)

- Input. Lobster doesn't move yet.
- Multi-room or level files.
- Animations, bob/sway, slide between tiles.
- HUD, gamepad, mobile layout.
