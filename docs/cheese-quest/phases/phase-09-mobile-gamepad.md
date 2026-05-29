# Phase 9 — On-Screen Gamepad & Mobile Polish

## Goal

The game is playable on a phone or tablet. After this phase: a 4-direction D-pad and a round attack button are always visible alongside the canvas; layout reflows at 900px viewport width; touch interactions feel right (no double-tap zoom, no pull-to-refresh, no scrolled-off-the-canvas-and-stuck input).

This is intentionally a **late phase**: we want the keyboard pipeline rock-solid first so the gamepad just funnels into the same handlers.

## Scope

### New / changed

- `src/input.js` — extend with pointer-event handlers on the on-screen buttons. Reuses `pressDirection` / `releaseDirection` / `pressAttack` / `releaseAttack`. **No tap-vs-hold logic in the buttons themselves** — that lives in the shared input state machine.
- `index.html` — add D-pad markup (4 buttons) and the attack button. Use `<button>` elements with explicit `data-direction` attributes for accessibility.
- `styles.css` — major additions for the responsive layout per master spec § UI Layout and § Input.

## Behavior to nail (master spec)

### Layout switching at 900px viewport width

- **Wide viewport (≥ 900px)**: D-pad to the left of the canvas, attack button to the right. D-pad and attack vertically centered against each other.
- **Narrow viewport (< 900px)**: canvas full-width on top, D-pad bottom-left, attack button bottom-right.
- **No canvas border on narrow viewports** (master spec § UI Layout). Canvas reaches viewport edges via negative margin escaping body padding.

### Pointer event handling

- Use pointer events (not touch events). Single code path for mouse + touch + stylus.
- `pointerdown` on a button → `pressDirection(dir)` (or `pressAttack()`).
- `pointerup` / `pointercancel` → `releaseDirection(dir)` (or `releaseAttack()`).
- **`pointerleave`** also releases — finger drag-off-button shouldn't strand a held direction (master spec).
- **`setPointerCapture`** on `pointerdown` — keeps subsequent pointer events bound to the button even if the finger drifts. Critical for the held-direction case where the player's finger wanders slightly during play.

### Mobile gotchas (master spec checklist)

All of these belong in this phase:

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />` — already added in Phase 1.
- `touch-action: manipulation` on each button — kills the 300ms double-tap-zoom delay.
- `touch-action: none` on the canvas — no pan/zoom on drags. (We don't want the canvas itself to be a drag target anyway.)
- `user-select: none` body-wide — kills iOS callouts on long press.
- `overscroll-behavior: none` on `html, body` — kills pull-to-refresh.
- A discrete "release-on-blur" handler in `input.js` — when the window blurs, release every held direction. Already added in Phase 3 for keyboard; extend to also cover the gamepad state.

## POC reference

POC has the gamepad working end-to-end (~lines 577–628). Port forward:

- `wireGamepad` IIFE — finds buttons by `[data-key]` and `[data-action="attack"]`.
- `pointerdown` → `setPointerCapture` + `pressDirection`/`pressAttack` + `.pressed` class.
- `pointerup` / `pointercancel` / `pointerleave` all call the same `release` handler (this triple-bind is the key insight — drift-off-button must release).
- `activePresses` Map keyed by `pointerId` so multitouch and lost-up events are handled correctly.
- `contextmenu` blocked on long-press.
- 3×3 CSS grid for the d-pad with cardinal cells assigned via custom properties (~lines 137–150) — clean implementation, port as-is.

Two POC choices to **change** when porting:
- POC uses `@media (max-width: 700px)` and `@media (min-width: 900px)`. Master spec says **900px is the single breakpoint**. Pick one and use it for both layout switches; recommend 900px to match spec.
- POC's `aria-label`s on each button — keep them. (Phase 12 polish should also add focus-visible styles for keyboard accessibility on desktop.)

### Door-through behavior must work via buttons too

The master spec calls this out explicitly: tap-vs-hold, facing, door-through suppression must be identical whether the player uses keyboard or buttons. Because all roads go through `pressDirection` / `releaseDirection`, this falls out for free as long as the button handlers don't do any short-circuiting of their own.

## Tests

### Vitest (unit)

- `input` state machine, given synthetic pointer events with realistic timestamps, behaves identically to its keyboard counterpart.

### Playwright (browser)

`tests/e2e/cheese-quest-gamepad.spec.js` — Playwright's pointer events are great for this; touch-emulation isn't strictly needed.

- **D-pad button moves lobster**: `page.locator('[data-direction="right"]').click()` → state.lobster.tileX increments.
- **Hold d-pad button glides**: `page.locator('[data-direction="right"]').dispatchEvent('pointerdown')`, wait 600ms, `dispatchEvent('pointerup')` → tileX advanced ≥ 2.
- **Drag-off releases input**: `pointerdown` on right button, then dispatch `pointerleave` on the same button → continuous movement stops within next tick. Catches the `pointerleave` regression spelled out in the master spec.
- **Attack button**: `[data-action="attack"]` click → `state.lobster.attackBurstUntil > now`.
- **Layout reflow at 900px**: set viewport to 1024×800, assert d-pad's `boundingBox().x < canvas.boundingBox().x` (left of canvas). Set viewport to 800×800, assert d-pad's `boundingBox().y > canvas.boundingBox().y` (below canvas). Confirms the master-spec breakpoint is at 900, not the 700 from the POC.
- **No canvas border on narrow**: at 800px viewport, `getComputedStyle(canvas).borderWidth === '0px'`. At 1024px, border is 3px.
- **Door-through via button works identically**: place lobster on a door, click the through-direction button → transition fires the same way it does for keyboard. Proves the unified pipeline.
- **Sliders update tunables**: slide tap-threshold to 120 → `state.tapThresholdMs === 120`.

### Manual

The full mobile gotcha checklist still requires a real touchscreen device — Playwright can't verify "no double-tap zoom" or "no pull-to-refresh" because they're browser/OS behaviors above the page.

## Manual smoke-test checklist

On both iOS Safari and Android Chrome:

- [ ] D-pad visible, attack button visible.
- [ ] Tapping a direction once turns the lobster.
- [ ] Tapping the same direction twice steps once.
- [ ] Holding a direction glides smoothly.
- [ ] Sliding finger off a held button releases the direction (no stuck movement).
- [ ] Double-tap on the canvas does not zoom.
- [ ] Pull-down at the top of the page does not pull-to-refresh.
- [ ] Long-press on a button does not show the iOS callout / share sheet.
- [ ] Layout reflow at 900px (resize a desktop browser).

## Definition of done

- [ ] Both layouts (wide and narrow) look right.
- [ ] All keyboard inputs continue to work — gamepad is *additional*, not replacement.
- [ ] Manual smoke-test list passes on at least one real touchscreen device.
- [ ] Playwright gamepad spec covers d-pad input, hold-to-glide, pointerleave-releases, attack button, layout reflow at 900px, slider tunables.
- [ ] `npm run check` clean.

## Out of scope

- Haptic feedback on button press (Web Vibration API; nice-to-have for Phase 12).
- Landscape vs. portrait differentiation beyond the 900px breakpoint.
- Game-pad / Bluetooth controller support.
