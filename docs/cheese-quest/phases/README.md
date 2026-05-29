# Cheese Quest — Phased Tech Spec

This directory breaks the [master spec](../spec.md) into discrete phases. Each phase is a separately shippable milestone: at the end of each phase, the game (or the dev pipeline) should be in a known-good, tested state.

The phases are ordered so that each one builds on the previous and produces something you can play (or, for Phase 1, run). Where a phase's content is fully specified by the master spec, the phase doc just enumerates the work and points back; where a phase needs decisions or detail beyond the master spec, the phase doc carries those.

## Phase index

| #   | Phase                                                                          | Output / milestone                                                                          |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 1   | [Dev environment & scaffolding](phase-01-dev-env.md)                           | `npm install`, lint, typecheck, vitest, playwright, dev server all work. Empty index.html boots a stub. |
| 2   | [Canvas, game loop, single-room render](phase-02-engine-loop.md)               | A 10×10 hardcoded room renders with a stationary lobster emoji. Tick + RAF loop in place.   |
| 3   | [Movement & keyboard input](phase-03-movement-input.md)                        | Lobster moves with arrows/WASD, slide animation, tap-vs-hold, four-way facing, walls block. |
| 4   | [Level files & multi-room world](phase-04-level-files-rooms.md)                | Level 1's rooms parsed from a level file, doors transition between them, theme applied.     |
| 5   | [Cheese, finish flag, level progression](phase-05-cheese-progression.md)       | Pick up cheese, touch flag with all cheese → advance to next level. HUD counter.            |
| 6   | [Combat: melee, jellyfish, hearts, damage](phase-06-combat-enemies.md)              | Jellyfish patrol, melee + 350ms cooldown, hearts/invuln/respawn, heart drops. Level 1 playable.  |
| 7   | [Ranged attack & Level 2](phase-07-ranged-level2.md)                           | Rocks pickups + throws, sharks, shipwreck theme, level 2 content.                           |
| 8   | [Octopus + ink + Level 3 + completion](phase-08-octopus-ink-level3.md)         | Octopus enemy, ink mechanic, coral theme, level 3, completion screen.                       |
| 9   | [On-screen gamepad & mobile polish](phase-09-mobile-gamepad.md)                | D-pad + attack button, 900px layout switch, all mobile gotchas handled.                     |
| 10  | [Story dialogue overlay](phase-10-dialogue.md)                                 | Talking-head Bousey at intro, cheese, level start, first rock, level beat. Game pauses.     |
| 11  | [Profiles & localStorage save](phase-11-profiles-save.md)                      | Profile picker, per-profile state, auto-save points, reset.                                 |
| 12  | [Art pipeline & final polish](phase-12-art-polish.md)                          | Real Procreate sprites slot in, bob/sway animations, compact UI chrome.                     |

## Cross-cutting conventions

These apply across all phases and are not repeated phase-by-phase:

- **No frameworks, no bundler, no transpile step in the deployed artifact.** Plain HTML/CSS/JS modules.
- **Absolute paths from the document root for cheese-quest assets** — `/cheese-quest/styles.css`, `/cheese-quest/src/main.js`, `/cheese-quest/levels/level1.txt`, etc. Not relative paths like `styles.css` or `src/main.js`. Reason: `serve` (and Netlify) returns the directory's `index.html` for both `/cheese-quest` and `/cheese-quest/` with HTTP 200, no trailing-slash redirect; relative paths break when the user visits without the slash. Phase 1 covers this; later phases inherit the convention. ES-module `import` statements within `src/` are still relative — this rule applies to URLs in HTML, CSS, and `fetch()` calls.
- **Dev tooling lives at the repo root, not inside `public/cheese-quest/`** — it covers all of `public/`. (Note: this relaxes the master spec's "self-contained subtree" goal. See [Phase 1 → Deviation from master spec](phase-01-dev-env.md#deviation-from-master-spec).)
- **JSDoc + `tsc --checkJs`** for types. No `.ts` files. Strictness mirrors `geshido.com/tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals/Parameters`, `exactOptionalPropertyTypes`, etc.).
- **Vitest** for unit tests, with `jsdom` environment. Tests live at repo-root `tests/` and are not deployed.
- **Playwright** (chromium-only) for browser-driven smokes that vitest can't see — boot health, canvas presence, input simulation, and game-state inspection (Phase 2+ exposes `window.__game` in dev/test). Specs live at `tests/e2e/*.spec.js`. **Don't write canvas pixel-diff tests** — they're fragile for procedurally-animated content. Read game state instead.
- **ESLint** for linting (flat config), with `eslint-plugin-html` so inline `<script>` blocks in `.html` files are also covered. Plugin set + rules (`simple-import-sort`, `unused-imports`, `import/*`, prettier-as-rule) match `geshido.com/eslint.config.js`. Lint runs with `--max-warnings 0 --report-unused-disable-directives` — warnings are fatal.
- **Prettier** with `.prettierrc` matching geshido: tabs (4-wide), single quotes, semicolons, trailing commas, 100-char lines. Runs both standalone (`npm run format`) and as an ESLint rule (errors on save in editors that use the eslint LSP).
- **One module per concern** under `public/cheese-quest/src/`, names matching the master spec's "Project Structure" table.
- **Emoji placeholders** until Phase 12. Don't block on art.
- **Tunable values exposed via the in-game slider panel** as soon as the value lands (tap threshold, tick rate, ink radius/duration, rock throw speed, heart drop probability). Default to the master-spec values; the slider lets us playtest without a code edit.
- **Each phase has both Vitest and Playwright coverage**:
  - Vitest (`tests/*.test.js`) covers parsers, pure functions, state reducers, math.
  - Playwright (`tests/e2e/*.spec.js`) covers boot health, input, state transitions, and end-to-end flows by reading `window.__game.state` (established in Phase 2). Avoid pixel diffs.
  - Each Phase doc's "Tests" section lists both. Phase 6+ tests rely on debug helpers (`window.__game.debug.placeLobster`, `setHearts`, `stubRng`, etc.) added incrementally as needed.
  - Manual verification still covers things automation can't see: visual feel, mobile gotchas (no double-tap zoom, no pull-to-refresh), real-device playthrough.

## POC reference

A working POC lives at [`../pocs/lobster game (multi-room poc, on-screen btns).html`](../pocs/lobster%20game%20%28multi-room%20poc%2C%20on-screen%20btns%29.html). It's a single 1.1k-line HTML file that already implements roughly Phases 2, 3, 4 (rooms-only, no file format), 6 (melee + octopus + shark, no heart drops), and 9 (gamepad + pointer events). Phase docs reference it where relevant under a **POC reference** heading.

Things to port forward as-is:
- Game-loop shape: `RAF` + `now - lastTick >= TICK_MS`.
- Slide-animation interpolation done in render frames; tick only decides "start a new slide?"
- `pressDirection` / `releaseDirection` / `pressAttack` as the single input pipeline; keyboard, mouse, touch all funnel through.
- `setPointerCapture` + `pointerleave` release handling on gamepad buttons.
- Continuous slide chaining at slide-complete with linear easing during chain, ease-out on final tile.
- `canChainNextMove` probe pattern for the linear-vs-easeOut decision.
- Door adjacency + `justTransitioned` suppression flag.

POC choices that **diverge from master spec / earlier phase doc drafts** and that we should adopt or update:
- **Tap-vs-hold decision happens on keydown**, not release — see Phase 3.
- **HUD uses HTML elements (`<span id="hearts">`, etc.) rather than canvas-rendered text.** Simpler and accessible. Adopt.
- **Input queues (`tapMoveQueued`, `doorMoveQueued`, `attackQueued`) drain in `render()`** every RAF frame, not in `tick()`. Keeps input frame-responsive.
- **Patrol direction encoded explicitly per anchor** in POC, vs. spec's "infer from surrounding open tiles." Adopt POC's explicit-per-anchor approach (simpler + always correct); the inferred-from-tiles fallback is a nice-to-have we can add to the level-file parser later.
- **Emoji facing** is **four pure rotations** (no horizontal flip) because the 🦞 emoji points up natively and combining rotation with flip produces wrong orientations. The spec's "right-facing art, flip horizontally for left" convention only applies once real Procreate art ships (Phase 12).

POC choices we **don't** want to keep long-term:
- All-in-one IIFE — split into modules per master spec.
- Hardcoded rooms in JS — replace with file-based levels (Phase 4). The level format builds on POC's edge-position auto-pairing but adds an explicit super-map adjacency block at the top of each level file (so layouts read like a map rather than being implicit in the door letters).
- 700px CSS breakpoint — spec says 900px (Phase 9).

## How to use these docs

When starting a phase: read the phase doc top-to-bottom, skim the relevant master-spec sections it links to, glance at the POC for any code referenced under "POC reference," then break it into tasks before implementing. Don't pre-plan multiple phases — the next one's doc gets clarified by what we learn in the current one.
