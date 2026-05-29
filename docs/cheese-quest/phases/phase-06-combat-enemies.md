# Phase 6 — Combat: Melee, Jellyfish, Hearts, Damage

## Goal

Level 1 becomes fully playable. After this phase: jellyfish patrol on their anchors, the lobster has hearts, melee attacks defeat them with a 350ms cooldown and a 200ms 💥 burst, defeated jellyfish sometimes drop hearts, contact damages the lobster (with 1s invulnerability flash), and zero hearts respawns at level spawn.

## Scope

### New modules

- `src/combat.js` — melee attack, cooldown timer, hit detection on the tile in front of the lobster, lunge animation. Heart drop spawn.
- `src/enemies.js` — jellyfish patrol AI. Per-level state: `defeatedEnemies` set keyed by `(roomId, anchorId)`.

### `world.js` updates

- Track per-room enemies derived from patrol anchors. On room enter, instantiate jellyfish at their anchors (or skip if marked defeated). On room leave, drop the live instances (we don't simulate offscreen).

### `ui.js` updates

- Hearts row in HUD: red full hearts up to current count, dim outlines for the rest of the pool.
- Phase 7 will add the rock indicator alongside.

## Behavior to nail

### Melee

- **Trigger**: Space key (and the `pressAttack()` hook from `input.js`, so the gamepad button works in Phase 9).
- **Target**: the tile directly in front of the lobster (using `facing` vector).
- **Effect**: any enemy on that tile is defeated. 200ms 💥 burst rendered on the target tile. Small lobster lunge animation (a quick forward shift + return, ~100ms).
- **Cooldown**: 350ms between attacks. Cooldown is global, not per-direction.
- **No friendly-fire-into-walls**: attacking a wall tile is a no-op but still costs the cooldown — keeps the rhythm stable.

### Jellyfish patrol AI

- Cadence: every 3 ticks (master spec table).
- Patrol direction: **encoded explicitly per anchor** (not inferred from surrounding tiles). The level-file format gets an optional `dir:` field per patrol anchor; if omitted, default to right (`{dx: 1, dy: 0}`) and let the wall-reverse rule sort it out within a tick or two. (Spec called for inferring from surrounding tiles; POC's experience says explicit-per-anchor is simpler and always correct. The inferred-from-tiles convenience can be a follow-up if level authoring becomes tedious.)
- **Reverses on wall** (or, more generally, when the next step would hit a wall, edge of the grid, or a non-walkable tile).
- Patrol anchor: the tile from the level file. On room re-entry, jellyfish reset to their anchor (master spec § Per-level state).

### Heart drops

- On melee kill, with **probability 0.25** (slider-tunable), spawn a ❤️ pickup on the tile where the enemy died.
- Walking onto a heart pickup:
  - If `currentHearts < poolSize`: `currentHearts += 1`.
  - If full and `poolSize < 10`: `poolSize += 1; currentHearts += 1`. Pool growth is permanent (until next profile reset).
  - If full and pool is at the cap of 10: pickup is consumed but does nothing.
- Uncollected heart drops persist on the tile across room re-entries within the level (per master spec).

### Damage & respawn

- On enemy contact (including standing-on-each-other after a tick): lose 1 heart, gain **1 second of invulnerability** with a flashing visual (alternating opacity at ~5Hz).
- During invuln, contact does not stack damage.
- On 0 hearts: clear active enemies from the current room state (they were *living* enemies; they re-spawn from anchors when their room is re-entered), refill `currentHearts` to `poolSize`, place the lobster on the level spawn tile.
- **No game-over screen.** This is a story game for a kid.

## POC reference

POC has melee + invuln + patrol working. Specifically:

- `tryAttack` (~lines 769–787) — Space queues, cooldown enforced, target tile = facing-vector lookup, defeat removes from `enemies` array.
- Attack burst + lunge (~1088–1122 in `drawLobster`) — port the lunge math (`Math.sin(t * Math.PI) * 0.2`) and the 💥 emoji burst with growing scale + fading alpha.
- `handleEnemyHit` (~900–906) — invuln window + flash.
- Flash visual (~1089) — `Math.floor(now / 100) % 2 === 0` while invuln.
- `moveEnemy` (~846–863) — back-and-forth with reverse-on-wall.
- Per-room respawn via `refreshRoomEnemies` (~396–407) — already gives master spec's "patrol resets on room re-entry."

What this phase adds beyond POC:
- **Heart drops**: POC has none. Add `combat.maybeDropHeart`, the heart pickup state, walk-over-to-collect.
- **Hearts pool growth** to a cap of 10. POC hearts are fixed at 3.
- **Defeated-enemy persistence across re-entry**: POC respawns *all* enemies on every room enter. Add a `defeatedEnemies` set keyed by `(roomId, anchorId)` and skip respawn for entries in the set.
- **Shark and octopus are present in POC but they're for the same level** — split per master-spec progression: only jellyfish in level 1.

## Tests

### Vitest (unit)

- `combat.attack` returns the right target tile for each facing.
- `enemies.tickEnemies` reverses on walls, respects cadence (jellyfish: every 3 ticks).
- `combat.maybeDropHeart` returns a heart with the right probability (test with a stubbed RNG, not by sampling).
- `applyDamage` decrements hearts, triggers invuln, doesn't double-decrement during invuln window.
- `respawn` resets hearts to pool size, places lobster at spawn, doesn't revive defeated enemies.

### Playwright (browser)

`tests/e2e/cheese-quest-combat.spec.js` — needs debug helpers: `window.__game.debug.placeLobster(x, y, facing)`, `setHearts(n)`, `stubRng(n)` (returns constant n on every call so heart-drop probability is deterministic).

- **Melee kills jellyfish**: place jellyfish at (5,5), lobster at (4,5) facing right, `keyboard.press('Space')` → `state.enemies` no longer contains that jellyfish; `state.lobster.attackBurstUntil > now`.
- **Cooldown enforced**: two `Space` presses 100ms apart while the cooldown is 350ms → only the first registers (second sees cooldown active, no new burst).
- **Heart drop with stubbed RNG**: `stubRng(0.1)` (under 0.25), kill jellyfish → `state.heartDrops` contains a pickup at the kill tile. With `stubRng(0.9)` → no drop.
- **Heart pickup restores**: `setHearts(2)` (pool 3), spawn pickup, walk over → hearts === 3.
- **Heart pickup grows pool past full**: `setHearts(3)` with pool 3, walk over pickup → pool === 4 and hearts === 4. Cap at 10.
- **Damage + invuln flash**: place lobster on a jellyfish tile → `state.hearts` drops by 1; `state.invulnUntil > now`. Stay on tile for invuln-window+ → only one heart lost (no double-decrement).
- **Zero hearts respawns**: `setHearts(1)`, take damage → `state.lobster` is at the level spawn, `state.hearts` is back to pool.
- **Defeated enemies stay defeated across rooms**: kill a jellyfish, transition to another room and back → that jellyfish is still gone; other jellyfish respawn at their anchors.
- **Jellyfish patrol direction encoded explicitly**: load a fixture level with a jellyfish anchor `dir: {dx: 0, dy: 1}`, advance ticks, assert jellyfish moved vertically (not horizontally). Catches regressions to the spec's "infer from surrounding tiles" wording.

## Definition of done

- [ ] Jellyfish patrol smoothly across their runs, reversing on walls.
- [ ] Pressing Space attacks the tile in front; 💥 visible; cooldown enforced.
- [ ] Killing jellyfish sometimes drops a heart.
- [ ] Walking onto a heart restores or grows pool, capped at 10.
- [ ] Contact with a jellyfish costs a heart and triggers a 1s flash.
- [ ] Hitting 0 hearts respawns at level 1's spawn with full hearts.
- [ ] Re-entering a room respawns the live jellyfish (defeated stay defeated).
- [ ] Level 1 can be completed (all cheese, then flag) without freezes or visual glitches.
- [ ] Playwright combat spec covers melee, cooldown, heart drops (stubbed RNG), damage, respawn, defeated-persistence.
- [ ] `npm run check` clean.

## Out of scope

- Sharks, octopuses, ranged combat (Phases 7, 8).
- Bousey dialogue on cheese pickup / level beat (Phase 10).
- Save persistence (Phase 11).
