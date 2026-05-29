# Phase 8 — Octopus, Ink, Level 3, Completion Screen

## Goal

Final level and final enemy type. Octopuses patrol like jellyfish/sharks but emit ink that visually obscures themselves and the surrounding tiles. Build out level 3 (12 rooms, coral theme). Implement the post-level-3 completion screen.

## Scope

### New mechanics

- `src/enemies.js` — extend with octopus patrol (cadence every 3 ticks, same back-and-forth model) and the ink emission rule.
- `src/render.js` — extend to draw inked tiles as opaque ink blots over normal rendering. Handle the case where the octopus is hidden but other entities (cheese, rocks, lobster!) underneath are also hidden — that's the design intent.
- `src/ui.js` — extend with the "you beat the game" completion screen.

## POC reference

POC already has an **octopus enemy as a plain patroller** (cadence 3, same back-and-forth as the shark). Port that as the starting point; this phase's work is purely the **ink layer** on top:

- New per-tick check: for each octopus, compute Chebyshev distance to lobster. If ≤ 2, mark the surrounding 3×3 tiles as inked with `inkExpiresAt = now + 3000`.
- Ink tiles are stored as a `Map<"roomId:x,y", expiresAt>` — keyed by absolute (room, tile) so leaving and re-entering preserves expiry.
- Refreshing extends to the new expiry (no stacking).
- New render layer drawn **after** entities (so the lobster, cheese, rocks, and the octopus itself all disappear under it). Ink color: opaque dark purple/black blob; slight noise texture optional.
- Damage check in `tick` ignores ink — octopus still hits the lobster on tile share.

### Level 3 content

- `levels/level3.txt` — 12 rooms, coral theme, jellyfish + sharks + octopuses, more rock pickups, cheese placed in deeper dead-ends.

## Behavior to nail (master spec § Ink)

- **Trigger condition**: lobster within **2 tiles Chebyshev distance** of an octopus → that octopus emits ink.
- **Ink shape**: a small cluster of tiles around the octopus. Spec doesn't pin down the exact shape — propose a **3×3 centered on the octopus** unless playtesting says otherwise. Slider-tunable radius.
- **Ink duration**: **3 seconds** real-time, not tick-based. Refreshing (re-trigger) resets the timer; ink does not stack.
- **Visual**: opaque ink blots that *completely hide* the octopus and anything else underneath (master spec is explicit about this).
- **Vision elsewhere is unaffected.** Don't implement a fog-of-war or proximity dim — only the inked tiles change.
- **All player actions still work normally** on inked tiles: movement, melee, ranged throws, doors.
- **Octopus patrols on its normal cadence** while inked, and **still damages on contact**, even when hidden.
- The challenge is purely informational — the player has to time movement based on memory of the octopus's last visible position.

### Coral theme

- Brighter reef background, coral walls. Master spec says "fits the octopus reveal" — the visual contrast between the bright reef and dark ink is the point.

### Completion screen

- After beating the level-3 finish flag: a full-canvas overlay says "You did it!" (placeholder copy until Phase 10 dialogue).
- Offers a "reset progress" button (master spec § Profiles & Save). Reset clears the per-profile flag and sends the player back to the profile picker. (In Phase 8, profiles aren't implemented yet — wire the reset button as a no-op or a `localStorage.clear()` on the eventual save key.)
- Real polish on this screen lands in Phase 12.

## Tests

### Vitest (unit)

- Chebyshev distance detection: octopus at (5,5), lobster at (7,7) → in range; at (8,5) → out of range.
- Ink timer refresh: re-triggering at t=2s sets new expiry at t=5s, doesn't extend cumulatively.
- Octopus damages through ink (collision check ignores ink).
- Player can throw a rock onto an inked tile and kill a hidden octopus (the kill resolves; the player just couldn't *see* the result land — but the kill triggers the burst animation, which renders *under* the ink).

### Playwright (browser)

`tests/e2e/cheese-quest-octopus.spec.js`:

- **Approach triggers ink**: place octopus at (5,5), lobster at (6,6). At distance > 2 (e.g. lobster at (8,8)), `state.inkTiles` is empty. Step closer to within Chebyshev 2 → `state.inkTiles` is populated; the inked tile keys are a 3×3 around (5,5).
- **Ink expires after 3s**: trigger ink, wait 3.1s without re-triggering → `state.inkTiles` is empty (or all entries have `expiresAt < now`).
- **Re-trigger refreshes, doesn't stack**: trigger ink, wait 2s, move into trigger range again → expiry is `now + 3000`, not `now + 5000`.
- **Damage through ink**: trigger ink, walk onto octopus tile (still hidden under ink) → `state.hearts` drops; `state.invulnUntil > now`. Confirms collision ignores ink.
- **Throw onto inked tile kills hidden octopus**: with rock, trigger ink, throw at the octopus's last-seen tile → after projectile traverse, octopus is removed from `state.enemies`.
- **Completion screen**: jump to level 3 (`loadLevel(3)`), collect all cheese + flag → completion overlay element visible (`[data-testid="completion-screen"]` or text-based locator).

Don't test the visual opacity of inked tiles via pixels — assert `state.inkTiles` directly. The render-layer order is verified manually.

## Definition of done

- [ ] Level 3 loads after beating level 2.
- [ ] Octopuses patrol and emit ink when the lobster gets close.
- [ ] Inked tiles fully obscure what's underneath.
- [ ] Octopus still damages the lobster while inked.
- [ ] Hitting an inked octopus with a thrown rock kills it (verified by ink eventually clearing and the octopus being gone).
- [ ] Beating the level-3 flag → completion screen.
- [ ] Playwright octopus spec covers ink trigger/expiry/refresh, damage-through-ink, throw-through-ink kill, completion screen.
- [ ] `npm run check` clean.

## Out of scope

- Profiles / save (Phase 11).
- Real Bousey dialogue on completion (Phase 10).
- Final art for ink, coral, octopus (Phase 12).
