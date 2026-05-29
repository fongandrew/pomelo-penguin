# Phase 5 — Cheese, Finish Flag, Level Progression Skeleton

## Goal

Make the player's *goal* legible. After this phase: cheese tiles appear, get picked up on collision, the HUD shows a counter, the finish flag bobs and only "accepts" the player once all cheese in the level is collected. Touching the flag with a complete count auto-advances to the next level — even if "the next level" is an empty placeholder for now.

This phase sets up the **level lifecycle** that Phases 6–8 hang content on.

## Scope

### New modules / changes

- `src/ui.js` — first appearance. Renders the HUD overlay (cheese counter, level name). Phase 6 adds hearts; Phase 7 adds rock indicator.
- `src/level.js` — extend with `loadLevel(n)` that swaps the active level and resets per-level state (collected cheese, defeated enemies, etc.). Cleanly resets the random seed if we add one for heart drops in Phase 6.
- `src/world.js` — extend with `cheeseRemainingInLevel()` and `collectCheeseAt(tileX, tileY, roomId)`.

### Stubs

- `levels/level2.txt` and `levels/level3.txt` exist as minimal valid one-room files (spawn + finish flag, no cheese, no enemies). This means level transitions go *somewhere* — testing the end-of-level flow doesn't get blocked on level 2/3 content.
- A "level complete" overlay appears for ~1 second between levels (placeholder; Phase 10 replaces with a Bousey dialogue).
- A "you won" completion screen after level 3 — placeholder text panel; final styling in Phase 12.

## Behavior

- **Cheese is global within a level.** Counter spans rooms. Collected cheese stays collected when re-entering its room (master spec § Cheese & Win Condition).
- Cheese counter HUD format: `🧀 3 / 8` (collected / total).
- **Flag bob**:
  - Cheese incomplete: subtle vertical sin-wave, low amplitude.
  - Cheese complete: faster, bigger amplitude — visually obvious "come get me."
- **Touching the flag**:
  - Cheese incomplete: nothing happens (flag stays bobbing slowly). No "go collect more cheese" message in this phase; we'll add a Bousey hint in Phase 10.
  - Cheese complete: trigger level-complete sequence → load next level.

## Per-level state reset

When `loadLevel(n)` runs, the following reset:

- Collected cheese set → empty.
- Defeated enemies set → empty (relevant from Phase 6).
- Rocks consumed (relevant from Phase 7).
- Heart drops collected and uncollected (Phase 6).
- Lobster's hearts refilled to current pool (master spec § Damage).

The lobster's **max-hearts pool** persists across levels (it's a "permanent" gain). Carried rock does **not** persist across levels — entering a new level drops it. (This is a clarification beyond the master spec, which says rocks persist across rooms but doesn't pin down level transitions; level transitions are state-resetting events, so dropping the rock is consistent.)

## Tests

### Vitest (unit)

- `cheeseRemainingInLevel` correctly aggregates across rooms.
- `collectCheeseAt` is idempotent (collecting the same tile twice doesn't double-decrement).
- `loadLevel(n)` resets per-level state but not max-hearts pool.
- Touching the flag with `cheeseRemaining === 0` triggers level transition; with `> 0` does not.

### Playwright (browser)

`tests/e2e/cheese-quest-progression.spec.js`:

- HUD initial render: `text=Cheese: 0 / N` is visible (where N is level-1's cheese count).
- **Pick up cheese**: place lobster on a cheese tile via debug helper, take one step → `state.cheeseCollected[1].size` increments and HUD text updates.
- **Flag bobs slow then fast**: read `state.cheeseRemainingInLevel()` before and after collecting all cheese; check that flag bob amplitude/speed in `state.flagBob` changes (or expose `state.flagPhase = 'incomplete' | 'complete'` for testability).
- **Flag with incomplete cheese is no-op**: place lobster on flag with cheese still uncollected, attempt to step on it → `state.currentLevel` unchanged.
- **Flag with complete cheese advances level**: collect all cheese (debug helper `collectAllCheese()`), step on flag → `state.currentLevel === 2` and the placeholder level-2 spawn renders.
- **Beat level 3 → completion screen**: jump to level 3 (`window.__game.debug.loadLevel(3)`), collect & flag → completion overlay element visible.
- **`loadLevel` resets per-level state**: collect a few cheese, call `loadLevel(2)`, then `loadLevel(1)` — cheese counter is back to 0 / N (cheese state is per-level, doesn't bleed across).
- **Max-hearts pool persists across levels**: set `state.lobster.maxPool = 5`, `loadLevel(2)`, assert pool is still 5.

## Definition of done

- [ ] Cheese tiles render in level 1's rooms (use 🧀 emoji placeholder).
- [ ] Walking onto a cheese tile picks it up; the tile becomes open water; HUD counter increments.
- [ ] HUD shows current room name (or level name) and cheese counter.
- [ ] Flag bobs subtly when incomplete, excitedly when complete.
- [ ] Touching flag with full cheese loads level 2 (the placeholder).
- [ ] Beating level 3 placeholder shows the completion screen.
- [ ] Playwright progression spec covers pickup, flag-blocked, flag-advances, level reset, pool persistence.
- [ ] `npm run check` clean.

## Out of scope

- Enemies, melee, hearts (Phase 6).
- Real level 2 / level 3 content (their respective phases).
- Bousey dialogue at level start / cheese pickup (Phase 10).
- Profile-aware progression (Phase 11 — for now, page reload starts at level 1).
