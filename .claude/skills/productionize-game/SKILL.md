---
name: productionize-game
description: >-
  Convert a prototype game in this repo into a production app matching the
  bronty-notes / jumpy-chick conventions: refactor a single-file prototype into
  thin index.html + styles.css + typed ES modules under src/, add favicons,
  manifest, service worker, a www landing card, package.json dev/deploy scripts,
  and unit + e2e tests. Use when a new game lives at public/<app>/ as a
  prototype (often one self-contained index.html) and needs productionizing,
  optionally with a Netlify site ID.
---

# Productionize a prototype game

Turns a rough prototype under `public/<app>/` into a deployable app that mirrors
the **bronty-notes** and **jumpy-chick** architecture. Read `CLAUDE.md` first —
this skill assumes its conventions (no bundler, JSDoc + `tsc --checkJs` strict,
Prettier tabs/single-quotes, relative paths within an app, per-app Netlify site).

## Inputs to collect

Ask the user for whatever isn't already obvious from the prompt:

- **app** — kebab-case dir name, already at `public/<app>/` (e.g. `find-froggy`).
- **Netlify site ID** — for the `deploy:<app>` script. If absent, still wire the
  script with a `TODO` placeholder and tell the user to fill it in.
- **domain** — defaults to `<app>.pomelopenguin.com`.

Pick the next free **dev port** (the `dev:*` scripts increment from 3001; check
`package.json` for the highest in use and add 1).

## Reference the existing apps — don't reinvent

`public/bronty-notes/` and `public/jumpy-chick/` are the templates. Before
writing anything, read their `src/main.js`, `src/state.js`, `src/loop.js`,
`sw.js`, `site.webmanifest`, and `index.html`, plus their `tests/<app>/` and
`tests/e2e/<app>/`. Copy structure and tone; adapt to the prototype's shape.

## Phase 1 — Refactor into modules

Goal: thin `index.html` + `styles.css` + ES modules under `src/`, a single
**threaded `state` object**, JSDoc types, and a `window.__game` test hook.

1. Extract the inline `<style>` into `styles.css`; the inline `<script>` becomes
   `src/` modules. `index.html` keeps only markup + a `<script type="module">`
   that imports `start()` and registers the service worker (copy the SW
   registration block from bronty-notes' `index.html` verbatim).
2. Decompose by responsibility, not line count. Typical split:
   - `util.js` (rng/array helpers), `color.js`, `constants.js` (data tables) —
     pure, no DOM.
   - domain modules (physics/world/scene/audio/render/levels — whatever the
     game has). Keep procedural generators pure where possible.
   - `state.js` — `createInitialState()` **and all shared JSDoc `@typedef`s**
     that other modules import via `import('./state.js').Foo`.
   - a controller (`game.js` / `update.js`) holding the gameplay verbs.
   - `input.js` — event wiring that returns a teardown function.
   - `main.js` — `start()`: resolve DOM, build state + subsystems, wire input,
     boot, and call `exposeDebug` for `window.__game`.
3. **Thread state**: module-level `let`s in the prototype become fields on the
   `state` object passed to each function. Pure helpers take params, not state.
4. **`window.__game` hook** (e2e depends on it): expose `state`, a `stop`
   teardown, and a `debug` object with deterministic drivers + read accessors
   for whatever the e2e tests assert (counts, phase, score, a way to advance or
   trigger the win). Match the per-game shape in bronty/jumpy.
5. Match Prettier style as you write (tabs, single quotes, semicolons, trailing
   commas, 100 cols) so formatting is a no-op later.

### Type-strictness gotchas (`noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`)

These bite every refactor — handle them up front:

- **Points as tuples.** Represent `[x, y]` as a `@typedef {[number, number]}
  Point`, not `number[]`. Fixed-index tuple access (`p[0]`) stays `number`;
  `number[]` indexing returns `number | undefined`.
- **Index/`.pop()` results** are `T | undefined`. Cast at the use site:
  `const c = /** @type {Point} */ (pool.pop());`.
- **Tuple literals from `.map`** infer as `number[]`; cast each branch:
  `p.map((q) => /** @type {Point} */ ([q[0] + off, q[1]]))`.
- **Numeric constant tuples** for arithmetic: `const a = /** @type {[number,
  number, number]} */ ([163, 224, 244]);`.
- **Optional fields** that are always set in a given branch: cast rather than
  add a runtime guard, e.g. `frogSVG(/** @type {string} */ (d.color))`.
- **Prettier can mangle an inline cast inside a larger expression** (it moves the
  comment). If a cast spans an operator, extract a typed local first:
  `const a = /** @type {Touch} */ (t[0]);` then use `a.clientX`.

## Phase 2 — Service worker, manifest, favicons

1. Copy `sw.js` from bronty-notes; change the cache name to `<app>-${VERSION}`.
   Leave `VERSION = 'dev'` (a placeholder; `prepare-sw.js` stamps it at deploy).
   List **every shipped file** in `PRECACHE` (see step 5 to sync exactly).
2. Copy `site.webmanifest`; set `name`/`short_name`, `theme_color`,
   `background_color`, and `orientation` to fit the game.
3. In `index.html`'s `<head>`, copy the favicon/manifest/theme-color/apple-
   touch `<link>`/`<meta>` block from bronty-notes.
4. **Favicons.** Hand-author `public/<app>/favicon.svg` (512×512 viewBox,
   full-bleed background so the maskable PNGs work, key art within the central
   ~80% safe zone). Then rasterize with the bundled script (needs
   `dangerouslyDisableSandbox` for Chromium, run from repo root):

   ```
   node .claude/skills/productionize-game/scripts/render-icons.mjs <app>
   ```

   It writes `favicon-96x96.png`, `apple-touch-icon.png` (180), `icon-192.png`,
   `icon-512.png`, and a PNG-embedded `favicon.ico` (16/32/48), plus a preview
   strip at `$TMPDIR/<app>-icons-preview.png` — **Read that image** to sanity-
   check legibility at small sizes before continuing.

## Phase 3 — package.json + www landing card

1. Add `"dev:<app>": "serve public/<app> -l <port>"`.
2. Add `"deploy:<app>": "npm run build -- <app> && netlify deploy --prod
   --dir=dist/<app> --site=<SITE_ID>"` and append `&& npm run deploy:<app>` to
   `deploy:all`.
3. Add a card to `public/www/index.html` (copy an existing `<a class="game-card"
   …>` block; href `https://<domain>/`). The card image is 7:4 — generate it by
   screenshotting the real game (see Phase 5), save to
   `public/www/img/<app>.png`, optimize with
   `node_modules/.bin/oxipng -o 4 --strip safe public/www/img/<app>.png`.
4. Record the new site in `CLAUDE.md` (the Netlify sites table + any per-app
   notes) so the docs stay accurate.

## Phase 4 — Tests

Mirror the existing games. Unit tests target the **pure** modules; e2e drives
the `window.__game` hook.

- `tests/<app>/*.test.js` (vitest, jsdom). Import modules directly; use
  `import { describe, expect, it } from 'vitest'` (no globals). Spy `Math.random`
  for determinism. For world/scene builders that need a `state` but not DOM, add
  a `helpers.js` with a `blankState()` that returns a cast object **without
  calling `createInitialState`** (it calls `matchMedia`, which jsdom doesn't
  implement):
  ```js
  return /** @type {State} */ (/** @type {unknown} */ ({ bodies: [], /* … */ }));
  ```
- `tests/e2e/<app>/<app>-boot.spec.js` — loop over `['/<app>', '/<app>/']`,
  assert 200, title, the `"… booted"` log, the `__game` hook is live, and
  **`consoleErrors` is empty**. This is the relative-path regression test.
- `tests/e2e/<app>/<app>-play.spec.js` — drive a representative round through
  `window.__game.debug` (start/advance/win, reset, any controls).

## Phase 5 — Validate (in order)

```
npm run lint:fix          # autofixes import sort
npm run lint              # must be clean (warnings are fatal)
npm run typecheck         # tsc --checkJs strict
npm run test              # vitest — full suite, watch for regressions
npx playwright test tests/e2e/<app>          # needs dangerouslyDisableSandbox
npm run build -- <app>    # mirrors to dist/ and stamps sw.js VERSION/PRECACHE
```

After the build, **sync the source `PRECACHE`** to the generated one so dev and
deploy agree: `grep -A40 'const PRECACHE' dist/<app>/sw.js` and copy that array
into `public/<app>/sw.js`.

**Run the real game**, not just tests — both source and the minified `dist`
build, since esbuild minification can surface bugs tests miss:

```
node .claude/skills/productionize-game/scripts/render-icons.mjs   # (icons)
# smoke a running server (start `serve` in the background first):
node .claude/skills/productionize-game/scripts/verify-game.mjs <url>
```

Read the screenshot it writes; confirm zero console errors.

## Sandbox gotchas (this repo)

- `serve` / `npm run dev` bind `0.0.0.0`, and Node Playwright scripts open
  Chromium + localhost — both need `dangerouslyDisableSandbox: true`.
- Run Node helper scripts (Playwright) **from the repo root** so
  `@playwright/test` resolves from `node_modules`.
- `npm install` writes outside the sandbox; also needs the flag.
- Use `$TMPDIR` for scratch files.

## Commit in checkpoints

Commit after Phase 1 (refactor), after Phases 2–3 (assets + wiring), and after
Phase 4 (tests). End commit messages with the repo's `Co-Authored-By` trailer.
Only commit/push when the user asks, per the harness rules.
