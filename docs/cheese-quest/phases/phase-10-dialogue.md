# Phase 10 — Story Dialogue Overlay

## Goal

Add the **Bousey talking-head** overlay and wire up its trigger points. After this phase: Bousey explains the premise on first run, comments on cheese pickups, sets the scene at level starts, explains the rock mechanic the first time the player picks one up, and delivers a victory beat at level beats.

## Scope

### New modules / changes

- `src/dialogue.js` (new) — owns the overlay state, paging, and trigger registry. Reusable component per master spec: parameterized on `{ portrait, name, lines }`.
- `src/main.js` / `src/loop.js` — when an overlay is active, **freeze all simulation**: tick advancement, enemy moves, ink timers, projectile movement, invuln timers. Master spec is explicit on this list. RAF still runs (rendering still happens — the overlay needs to draw).
- `src/input.js` — when overlay is active, all input is consumed by the dialogue UI; nothing reaches the game. Movement keys and attack both advance the text.
- `levels/dialogue.txt` (or `.json`) — dialogue source, edited without touching JS.

### Asset

- Bousey portrait — emoji 🐭 placeholder until real Procreate art lands in Phase 12.

## Behavior to nail

### Talking-head overlay

- Character portrait on one side of the canvas, text panel on the other.
- Text appears in **chunks** (one chunk per "line"). The player taps / clicks / presses any input to advance to the next chunk. The final tap dismisses the overlay.
- Chunk-by-chunk reveal, not letter-by-letter typewriter (master spec doesn't ask for typewriter; don't add complexity).
- While overlay is active: gameplay is fully paused.

### Layout

- Wide viewport: portrait on the left half, text panel on the right half (or whichever reads better with the gamepad layout). Consider that on **narrow viewports** the gamepad sits below the canvas — the dialogue overlay should still feel reachable, e.g., portrait on top, text below, both within the canvas's bounds.
- The overlay is drawn on the canvas (not as an HTML overlay) so it lands under the same dpi / scaling as the rest of the game. This also means input goes through canvas event handlers, which are already pointer-event-based from Phase 9.

### Trigger points (master spec § Story → Trigger points)

1. **Game start (intro)** — first profile reach to level 1. Gated by per-profile `intro_seen` flag (Phase 11 will store this; for Phase 10 use a `localStorage` key directly and migrate when profiles land).
2. **Each cheese recovered** — short reaction line. Pull from a per-level pool of lines (e.g., level 1 has 8 cheeses → 8 lines indexed by collection order, or a randomized pool). **Frequency caveat**: trigger-on-every-cheese could feel naggy. Default to triggering on every cheese in level 1 (when there are few), but only on the **first** and **last** cheese in levels 2/3 — TBD with playtesting.
3. **Start of each new level** — sets the scene for the new theme. Triggered after `loadLevel(n)` resolves and before input becomes active.
4. **First rock pickup** — explains the throw. Per-profile `first_rock_seen` flag, set forever after.
5. **Beating a level** — congratulatory beat. Beating level 3 is the final scene; chain into the completion screen.

### Dialogue file format

Plain text, easiest for hand-editing:

```
[intro]
> bousey
Listen up, lobster. A no-good raccoon stole all my cheese.
He hid it in containers across the ocean.
You're going to bring it back. Got it?

[level1_start]
> bousey
Welcome to the Seaweed Shallows. The fish are slow. Don't be slower.

[cheese_pickup_1]
> bousey
That's one.

[cheese_pickup_last]
> bousey
You got 'em all! Find the flag!

[first_rock_seen]
> bousey
Pick up that rock! Press attack while carrying to throw.

[level3_complete]
> bousey
You did it. The cheese is safe. Cheese forever.
```

Header in brackets is the trigger key. `> name` is the speaker (only Bousey for now; the format generalizes for future characters per master spec). Consecutive lines are chunks; a blank line ends the entry.

JSON would also work; choose plain text because the master spec calls out "edited without touching JS" and a kid can read a flat .txt file more easily.

### Pause semantics — exact list

When `dialogue.isActive`:

- Tick scheduler does not advance.
- `lastTickAt` is paused (when dismissed, re-anchor `lastTickAt = performance.now()` so we don't fire 30 missed ticks at once).
- All in-flight timers (invuln, ink, slide animation, attack cooldown, attack burst) freeze and resume on dismiss. Easiest: store an `elapsedFrozenMs` and offset all `startedAt` timestamps when resuming. Or simpler: track everything as "remaining time" instead of "started at," which makes pause-resume trivial.

The simplest implementation is to **add a `pausedAt` timestamp to the state and have all elapsed-time queries subtract `(now - pausedAt)` while paused.** Less invasive than rewriting timers.

## Tests

### Vitest (unit)

- Dialogue file parser produces the expected entries.
- Trigger registry: `triggerDialogue('intro')` does nothing if `intro_seen` is set; otherwise activates and sets the flag on dismiss.
- Pause math: feeding paused-then-resumed `tick` calls advances the same number of ticks as the unpaused equivalent over the same active wall-clock duration.

### Playwright (browser)

`tests/e2e/cheese-quest-dialogue.spec.js`:

- **Fresh load shows intro**: clear localStorage (`page.evaluate(() => localStorage.clear())`), reload → `state.dialogue.active === true`, the intro overlay is visible, and movement keys do nothing to `state.lobster`.
- **Any input advances**: with overlay active, press ArrowDown → `state.dialogue.chunkIndex` increments. Final input dismisses (`active === false`).
- **Intro flag persists**: after dismiss, reload page → intro does **not** retrigger; `state.dialogue.active === false` immediately.
- **Pause freezes the world**: trigger any dialogue, snapshot `state.tickCount`, wait 500ms, assert `tickCount` unchanged. Dismiss → tickCount starts advancing again. Same check for `state.invulnUntil` (frozen) and `state.projectiles[*].position` (frozen).
- **Resume re-anchors timestamps**: trigger dialogue while invuln is active, leave the overlay up for 2s, dismiss → `state.invulnUntil` shifted forward by ~2s so the player gets the remaining invuln they were owed.
- **First cheese triggers reaction**: walk onto a cheese → dialogue overlay appears with the level-1 cheese-pickup line.
- **First rock pickup triggers explanation, second doesn't**: walk onto rock → overlay. Dismiss, walk onto another rock (after dropping) → no overlay; `first_rock_seen` flag is sticky.
- **Level-3 completion plays final beat**: jump to level 3, beat the flag → final dialogue plays before the completion screen renders.
- **Edited dialogue file picks up without code changes**: `page.route('**/dialogue.txt', ...)` to inject a fixture with a different intro line, reload → that line shows. Confirms the file-driven design.

## Definition of done

- [ ] Fresh page load: Bousey appears with the intro before the player can move.
- [ ] Dismissing the overlay returns control with no movement spike or frozen sprite.
- [ ] First cheese: Bousey reacts. Dismissing resumes play with patrol positions intact (proves freeze worked).
- [ ] First rock pickup: Bousey explains throw. Subsequent pickups don't re-trigger.
- [ ] Level transitions show the new-level beat.
- [ ] Beating level 3 plays the final scene before the completion screen.
- [ ] Editing `dialogue.txt` and reloading shows the new lines without code changes.
- [ ] Playwright dialogue spec covers intro show/dismiss/persist, pause freezes, resume re-anchors, cheese/rock triggers, level-3 final beat, file-driven content.
- [ ] `npm run check` clean.

## Out of scope

- Typewriter / per-character animation.
- Voice acting or audio cues.
- Choice-based dialogue. Bousey monologues; the player just acknowledges.
