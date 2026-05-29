# Phase 12 — Art Pipeline & Final Polish

## Goal

Replace emoji placeholders with the real Procreate art the kid is drawing. Add the small touches that make the game feel finished: bob/sway sprites, polished UI chrome, ambient color tints, level-complete and profile-picker styling that matches the in-game theme.

This phase is **continuous**, not strictly one chunk — art lands in waves as it's drawn. The phase doc is a checklist so we don't forget any of the polish work and so the asset pipeline is consistent.

## Asset pipeline (master spec § Art Pipeline)

- Procreate canvas: **512×512 PNG, transparent background.**
- All creatures drawn **facing right**; flipped horizontally in code for left-facing.
- Sprites scaled to ~64×64 at draw time. With `imageSmoothingEnabled` on (default), the downscale looks soft-edged, which suits a kid's-art aesthetic.
- **One static drawing per creature** + canvas transforms (rotate, scale, translate) for life. Optional second pose per creature for attack/scared states (defer until the kid wants to draw them).
- Wall tiles: one drawing per theme. Shipwreck may have a small set of variants (planks, crates, anchors) since it's visually busiest; render.js picks one based on the wall tile's grid position so the same tile in the same place always picks the same variant (deterministic, not random per frame).

### Loading

- `assets/manifest.json` lists asset names → file paths.
- A small `assets.js` preloads images at boot, returns a Promise. The game won't `start()` until all assets resolve. Show a loading bar (text-only at first; can be a real bar in this phase).
- If an asset fails to load, fall back to its emoji placeholder. The game stays playable while we wait for new art.

## Polish checklist (master spec UI Layout + visual style)

### Sprites with life

- [ ] Lobster: bob/sway via `Math.sin(t / 300) * 2` y-offset while idle.
- [ ] Jellyfish: similar bob.
- [ ] Cheese: subtle vertical bob.
- [ ] Finish flag: incomplete-cheese bob (low amplitude, slow); complete-cheese bob (high amplitude, fast).
- [ ] Octopus tentacle wiggle (or two-pose alternation if the kid draws a second pose).
- [ ] Hearts in HUD: pulse when low (1 heart remaining).

### Per-level theming

- [ ] Level 1 (Seaweed): sand-checker background, seaweed walls, blue-green ambient tint.
- [ ] Level 2 (Shipwreck): wooden plank / debris background, broken-hull walls, brownish-grey tint.
- [ ] Level 3 (Coral): brighter reef background, coral walls, vivid tint to make ink contrast pop.

Ambient tint is implemented as a low-alpha overlay rect drawn after tiles, before entities. Cheap, reads instantly.

### UI chrome compaction

(All from master spec § UI Layout — a literal checklist):

- [ ] No page title.
- [ ] Body padding 8px, gap 8px.
- [ ] HUD font 0.95rem.
- [ ] Canvas border 3px on desktop; **no border on narrow viewports** (already done in Phase 9).
- [ ] Hint text 0.75rem.
- [ ] Slider controls compacted (small label + small thumb).

### Overlay styling

- [ ] Profile picker styled to match level-1 theme (sandy background, seaweed accents).
- [ ] Level-complete and completion screens styled per level theme — feels like the player is *there*, not in a generic menu.

### Right-facing convention enforcement

- All creature sprites drawn facing right. `render.js` flips horizontally by `ctx.scale(-1, 1)` when facing left. Up/down: rotate ±90°. Make sure the rotation pivot is the sprite center, not the corner.
- **This is the cutover point from POC's emoji facing pipeline** (four pure rotations because 🦞 emoji points up natively) to the spec pipeline. Update `facingToTransform` (POC lines ~1080–1086) so:
  - right → `{ facing:  1, rotation: 0 }`
  - left  → `{ facing: -1, rotation: 0 }`  *(horizontal flip)*
  - up    → `{ facing:  1, rotation: -π/2 }`
  - down  → `{ facing:  1, rotation:  π/2 }`
- This conversion is per-sprite — emoji-based sprites that haven't been replaced yet keep using their pure-rotation table until their art lands. `drawEmoji` already takes both `facing` and `rotation` opts, so the switch is per-call.

## Tests

### Vitest (unit)

- Sprite-loader test: with stubbed `Image`, manifest items load and resolve.
- Sprite-flip helper: input direction `'left'` produces a horizontally-mirrored draw call (use a canvas spy).

### Playwright (browser)

Most polish work is visual and best verified manually. A few things are still automatable:

- **Asset preload completes before `start()`**: assert `state.assetsLoaded === true` after boot. If an asset 404s, `state.assetMissing` lists it (or falls back to emoji).
- **Manifest fetch URL is absolute**: intercept `**/manifest.json` and assert `/cheese-quest/assets/manifest.json`. Catches the same absolute-path regression as Phase 4.
- **Right-facing convention applies**: with the new `facingToTransform` table, set `state.lobster.facing = 'left'` → assert the canvas-context spy recorded `ctx.scale(-1, 1)` since the last frame. Doesn't rely on pixel diffing.
- **Loading bar appears during preload**: throttle `**/assets/**` via `page.route` to add 200ms latency, reload → `[data-testid="loading-bar"]` visible during preload and gone after.

### Manual

- Bob/sway, theme switching, ambient tints, low-heart pulse, completion-screen styling — all visual.
- Real-device check on iPad/iPhone for the final feel.

## Definition of done

- [ ] No 🦞/🐭/🐟/🦈/🐙/🧀/🪨/🚪/🏁 emoji visible in the deployed build (unless we deliberately keep one as a thematic choice — e.g., the door 🚪 might look fine as emoji forever).
- [ ] All checklist items above ticked.
- [ ] Manual playthrough on a real device feels finished — no jank, no obvious "engineering placeholder."
- [ ] Playwright art spec covers asset-preload, absolute manifest path, sprite-flip transform, loading-bar lifecycle.
- [ ] `npm run check` clean.

## After Phase 12

The master spec calls these "out of scope":

- Pixel-precise / continuous movement
- AABB collision
- Pathfinding
- Scrolling camera
- Online multiplayer
- Difficulty settings beyond the 3 levels

Don't pull these in even if the temptation strikes. The point of the game is a kid playing through their own drawings. Keep the scope tight.
