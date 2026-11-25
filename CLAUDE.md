# CLAUDE.md

Guidance for Claude Code working in this repo.

## What this is

`pomelopenguin.com` is a tiny static site deployed to Netlify by uploading `public/` verbatim. The interesting subproject is **Cheese Quest**, a top-down 2D web game built incrementally at `public/cheese-quest/`. The rest of `public/` (cheese-shop, penguin-glide, www landing) is stable older work. **Jumpy Chick** (`public/jumpy-chick/`) is a tap-to-flap arcade game refactored to mirror Cheese Quest's architecture: a thin `index.html` + `styles.css` plus ES modules under `src/` (`main.js`'s `start()`, a central threaded `state` object, `loop.js`, JSDoc types, a `window.__game` test hook). It has its own favicons, manifest, service worker, and tests (`tests/jumpy-chick/`, `tests/e2e/jumpy-chick/`).

**Bronty Notes** (`public/bronty-notes/`) is a sheet-music note-reading game — a brontosaurus reaches its neck up a musical staff to play notes, with a level select plus practice and turn modes (turn mode scores only clean first-try notes). It's built on the same architecture as Jumpy Chick and Cheese Quest: thin `index.html` + `styles.css`, ES modules under `src/` (`main.js`'s `start()`, a threaded `state` object, `loop.js`, JSDoc types, a `window.__game` hook), plus its own favicons, manifest, service worker, and tests (`tests/bronty-notes/`, `tests/e2e/bronty-notes/`).

**Monkey Math** (`public/monkey-math/`) is a tap-the-keypad arithmetic game — a baby monkey is fed bananas (rotten ones for wrong answers) across a 20-question run, with six difficulty levels from "add up to 10" to a mixed boss. Unlike Jumpy Chick / Bronty Notes, it's a single self-contained `index.html` (inline `<script>` and `<style>`, no `src/` modules and no tests) — closer in shape to `cheese-shop` / `penguin-glide`. It still has its own favicons, manifest, and service worker so it deploys as its own Netlify site.

**Find Froggy** (`public/find-froggy/`) is a hidden-object game — scroll/zoom a procedurally generated pond world (grass, ponds, rivers, lily pads, scattered scenery and emoji critters) to find Mommy frog's 3 babies, which match her exact colour. It's built on the same architecture as Jumpy Chick / Bronty Notes: thin `index.html` + `styles.css`, ES modules under `src/` (`main.js`'s `start()`, a threaded `state` object, `loop.js`-style frame work, JSDoc types, a `window.__game` hook), plus its own favicons, manifest, service worker, and tests (`tests/find-froggy/`, `tests/e2e/find-froggy/`). Depth illusion is a painter's-algorithm z-index keyed on each item's ground-contact (foot/base) Y: critters are positioned elements, the flat ground + big obstacles (trees/bushes) live in one `#scene` SVG backdrop, and small ground props (flowers/mushrooms/rocks) render as per-element `.prop` SVG layers so they interleave with critters by depth.

**Hamster Islands** (`public/hamster-islands/`) is a physics puzzle-platformer — a backpacking hamster crosses five oceans (Atlantic → Indian → Southern → Pacific → Arctic), one level each, by charge-jumping between island checkpoints and placing floating items (planks, crates, barrels, ice) to bridge the water. Levels layer in hazards: sharks, jumping fish, crabs, spiky urchins, climbing rocks, wind gusts (blockable by sheltering behind tall items), rolling waves, a raft-drifting current, erupting volcano islands, and slippery ice (the Arctic kit is all ice). Falling in respawns at the last island reached (soft lose — kid-friendly). Same architecture as Jumpy Chick / Bronty Notes (thin `index.html` + `styles.css`, ES modules under `src/`, threaded `state`, `window.__game` hook, favicons, manifest, service worker, tests in `tests/hamster-islands/` + `tests/e2e/hamster-islands/`) with one twist: physics is Matter.js 0.19, vendored at `public/hamster-islands/vendor/matter.min.js` and loaded as a classic script before the module graph (UMD can't be ES-imported). Source reaches it via the lazy `matter()` shim in `src/matter.js`; types come from the `@types/matter-js` devDependency, and unit tests set `globalThis.Matter` from the `matter-js` devDependency (same version as the vendored build). `vendor/` is excluded from tsc and eslint. The canvas fills its stage instead of letterboxing: `main.js`'s `resize()` keeps the world scale at "fit `W`×`H`" and widens `state.view` (the visible world window) to match the box, so render/input/camera-clamp code reads `state.view`, never the `W`/`H` constants.

**Duck Boat** (`public/duck-boat/`) is an isometric canal-courier game — hold to paddle a duck (a relative "virtual stick": drag from wherever the finger lands, with an on-screen ring + knob indicator), ferrying gift parcels between critter docks across a procedurally generated canal maze. One-way current "highways" push the boat; a pinch-zoomable planning map pairs senders and receivers by color, and a corner minimap shows currents as darker water (deliberately no animated chevrons there — they made it unreadable). Critters are hand-drawn full-body chibis on canvas (`src/critters.js`, one parametric renderer for all 16 species) — not emoji, which only render as floating heads. Same architecture as Jumpy Chick / Bronty Notes: thin `index.html` + `styles.css`, ES modules under `src/`, threaded `state`, `loop.js`, JSDoc types, a `window.__game` hook with deterministic drivers (`begin`/`teleport`/`tick`), favicons, manifest, service worker, tests in `tests/duck-boat/` + `tests/e2e/duck-boat/`.

**Rabbit Race** (`public/rabbit-race/`) is a side-view hop-racer from a kid's design sketch — hold-to-charge jumps (the Hamster Islands mechanic, with a dotted arc preview and drag-to-aim) over spikes, fire pits, water pits and timed smashers (spiky all round, hanging by a chain from a faint background tree), across Mario-style terrain: brick steps and hills (a wall too tall to step up bounces you back), floating wooden planks, solid trees (bounce off the trunk or stand on top — they don't bonk), and blue slides that speed you downhill, sometimes straight into the next hazard (some hills and slides are big — up to six blocks — and some slides tilt backwards, carrying you back until you hop up them). The ground is a contiguous heightfield (`course.ground` segments; a sloped one is a slide) plus solid `course.blocks` (platforms, trees); hazards sit on whatever level the ground is at. One golden carrot is hidden along a 36-obstacle course — in one of eight bushes or any tree (tap one in reach to search it), or now and then just lying out in view on a hilltop or plank (hop up and grab it); only the runner carrying it can win by crossing the finish line. Touching an obstacle sends you back one obstacle and drops the carrot right in front of the one you missed (tap it, or land on it, to get it back). A runner close to the holder can tap **Take!** to steal it. A pre-race changing station picks the rabbit type and clothes (cosmetic only). The bunnies and outfits are the kid's hand-drawn PNGs: originals in `docs/rabbit-race/art/` are aligned layers on one shared canvas, and `docs/rabbit-race/art/process.py` (Pillow + numpy + scipy) cuts out the white backgrounds, despeckles, crops and shrinks them into `public/rabbit-race/assets/`. `src/bunny.js` draws a look as rabbit sprite + outfit sprite at the same spot, with squash/tilt done by canvas transforms. Rerun the script after changing the art; if the shared crop changes, update the `SPRITE_*`/`ANCHOR_X`/`FEET_Y` numbers it prints into `bunny.js`. Two modes: **Race solo** (a time trial, offline) and **Race a friend** — the first game on the multiplayer engine: "Start a room" makes a 4-letter code (also put in the URL as `?room=`), the friend joins with it, the lowest connected slot is host and starts each race. Same architecture as Jumpy Chick / Bronty Notes (thin `index.html` + `styles.css`, ES modules under `src/`, threaded `state`, fixed-step `game.js`, `window.__game` hook with `begin`/`teleport`/`jump`/`search`/`pickUp`/`tick` drivers, tests in `tests/rabbit-race/` + `tests/e2e/rabbit-race/`), and its own Netlify site (`npm run deploy:rabbit-race`) and service worker (net-lab's: it holds an update back while the page reports it's in a friend room, so a deploy can't reload a kid out of a race), favicons/manifest (the icon is the kid's own Snowy, cut from the original art), and a www landing card. Online play maps onto the engine's three state categories (`packages/netplay/`, see `docs/multiplayer/plan.md`); `src/multi.js`'s `Session` is the whole bridge and `src/net/` is the generated SDK copy (`npm run net:sync`): **seed-derived** — each race's course comes from the room seed + race number, and the race clock is relay time minus the start, so smashers/flames line up on every screen; **owned** — each bunny is simulated by its owner and sent as a ~20 Hz snapshot, drawn on other screens as a `remote` runner (`runners[0]` is always the local player; remote runners skip local physics); **contested** — the carrot and searched bushes change only through claims (`carrot.js`'s pure `applyClaim` reducer), sent as relay events and replayed by every client in relay order on top of the confirmed state, with our own unconfirmed claims layered over it (a refused claim just drops out: "Bo got there first!"). The race start is itself an event, not just a control message, because the relay replays events to a rejoiner. Solo play runs the same reducer directly. `tests/rabbit-race/multi.test.js` drives two sessions through a fake relay; `tests/e2e/rabbit-race/rabbit-race-multiplayer.spec.js` races two real browsers through the Node relay.

**Panda Roll** (`panda-roll.pomelopenguin.com`) is a separate game that lives in its **own repository** — it is not in this repo, so there is no `public/panda-roll/` directory and no source here. The only trace of it in this repo is its card on the www landing page (`public/www/index.html`, art at `public/www/img/panda-roll.png`). Don't go looking for its source under `public/`.

**Penguin Push** (`penguin-push.pomelopenguin.com`) is another game that lives in its **own repository** (`fongandrew/penguin-push`), like Panda Roll. It's a 3D penguin sumo party game for up to 4 players that runs on this repo's multiplayer engine: its `public/src/net/` and its dev relay are synced copies of `packages/netplay/` (its `npm run net:sync` reads from a sibling `pomelo-penguin` checkout). It uses the production relay unchanged, under game id `penguin-push`. Its only trace here is the www card (`public/www/index.html`, art at `public/www/img/penguin-push.png`). There's no `public/penguin-push/`. Changes to `packages/netplay/` affect it, so re-sync it after engine changes.

**Steve Raccoon** (`steve-raccoon.pomelopenguin.com`) is a third game in its **own repository** (`fongandrew/steve-raccoon`): a 3D (Three.js) arcade game about a raccoon driving a trash truck, solo or with up to 4 players in one town. Like Penguin Push, its multiplayer runs on this repo's engine: its `public/src/net/` and dev relay are synced copies of `packages/netplay/` (its `npm run net:sync` reads from a sibling `pomelo-penguin` checkout), and it uses the production relay unchanged, under game id `steve-raccoon`. Its only trace here is the www card (`public/www/index.html`, art at `public/www/img/steve-raccoon.png`). There's no `public/steve-raccoon/`. Changes to `packages/netplay/` affect it, so re-sync it after engine changes.

**Net Lab** (`public/net-lab/`) is not a game — it's the test harness for the **multiplayer engine**, exercising all three state categories at once: a dot you drag (owned state), a ring of hazards computed from `seed + tick` and never transmitted (seed-derived), and coins two players can grab simultaneously (contested). Use it when changing anything under `packages/netplay/` or `server/`. See `docs/multiplayer/plan.md`.

Each app lives in its own directory under `public/` so we can later split them into separate Netlify sites with their own domains. See `docs/multi-domain-refactor.md` for the migration plan.

## Layout

```
/
  package.json, eslint.config.js, jsconfig.json, vitest.config.js,
  playwright.config.js, .prettierrc, .prettierignore   # dev tooling, repo-root
  netlify.toml             # root Netlify config (will go away in Phase 2)
  tests/                     # unit tests grouped by game in subdirectories
    cheese-quest/*.test.js   # vitest unit tests (glob: tests/**/*.test.js)
    jumpy-chick/*.test.js    # + helpers.js (shared stubs, not a test file)
    bronty-notes/*.test.js   # + helpers.js (shared stubs, not a test file)
    find-froggy/*.test.js    # + helpers.js (shared stubs, not a test file)
    hamster-islands/*.test.js # + helpers.js (sets globalThis.Matter, not a test file)
    duck-boat/*.test.js      # + helpers.js (shared stubs, not a test file)
    rabbit-race/*.test.js    # + helpers.js (shared stubs, not a test file)
    fixtures/                # shared level fixtures
    e2e/cheese-quest/*.spec.js   # playwright browser smokes, grouped by game
    e2e/jumpy-chick/*.spec.js
    e2e/bronty-notes/*.spec.js
    e2e/find-froggy/*.spec.js
    e2e/hamster-islands/*.spec.js
    e2e/duck-boat/*.spec.js
    e2e/rabbit-race/*.spec.js
  public/                  # the deploy target
    _redirects             # / → /www/ (Netlify; trailing slashes handled by default pretty-URL behavior)
    serve.json             # trailingSlash:true + / → /www/ for dev (`serve` doesn't read _redirects)
    www/                   # landing page (favicons, screenshots)
      index.html, img/, favicon.*
    cheese-quest/          # the game subproject — see docs/cheese-quest/
      index.html, styles.css, src/, levels/, assets/
    cheese-shop/index.html
    penguin-glide/index.html
    jumpy-chick/            # arcade game — ES modules, mirrors cheese-quest's layout
      index.html, styles.css, src/, sw.js, site.webmanifest, favicon.*, icon-*.png
    bronty-notes/          # note-reading game — ES modules, mirrors cheese-quest's layout
      index.html, styles.css, src/, sw.js, site.webmanifest, favicon.*, icon-*.png
    monkey-math/           # arithmetic game — single self-contained index.html (no src/, no tests)
      index.html, sw.js, site.webmanifest, favicon.*, icon-*.png
    find-froggy/           # hidden-object game — ES modules, mirrors cheese-quest's layout
      index.html, styles.css, src/, sw.js, site.webmanifest, favicon.*, icon-*.png
    hamster-islands/       # physics puzzle-platformer — ES modules + vendored Matter.js
      index.html, styles.css, src/, vendor/matter.min.js, sw.js, site.webmanifest, favicon.*, icon-*.png
    duck-boat/             # canal courier game — ES modules, mirrors cheese-quest's layout
      index.html, styles.css, src/, sw.js, site.webmanifest, favicon.*, icon-*.png
    rabbit-race/           # hop-racer (solo + online) — ES modules, mirrors cheese-quest's layout
      index.html, styles.css, src/ (+ generated src/net/), assets/ (sprite PNGs), sw.js, site.webmanifest, favicon.*, icon-*.png, _headers, version.json
    net-lab/               # multiplayer engine harness — not a game, not on the landing page
      index.html, styles.css, src/ (+ generated src/net/), sw.js, _headers, version.json
  packages/netplay/src/    # the multiplayer engine — source of truth, not deployed
                           # protocol/codes/origin/rng/core (server) +
                           # client/clock/owned/events/pack/index (browser)
  server/                  # Cloudflare Worker + Durable Object. Never enters public/.
    wrangler.jsonc, tsconfig.json   # own tsconfig: workers-types conflicts with lib.dom
    src/worker.js          # routing, join codes, origin gate
    src/room.js            # GameRoom Durable Object (hibernation WebSockets)
    dev/node-server.js     # `ws` adapter — dev server, test harness, escape hatch
  docs/cheese-quest/
    spec.md                # master tech spec for Cheese Quest
    phases/                # phased breakdown — read this first when working on cheese-quest
    pocs/                  # working POCs (don't edit these — they're frozen reference)
  docs/multi-domain-refactor.md  # plan for splitting into per-domain Netlify sites
  docs/rabbit-race/art/    # original hand-drawn bunny/outfit PNGs + process.py → public/rabbit-race/assets/
  docs/multiplayer/              # plan for the shared multiplayer engine
    plan.md                      # architecture, protocol, phases
    cloudflare-setup.md          # Durable Objects / wrangler runbook
```

Dev tooling lives at the repo root, **outside** `public/`. That keeps `node_modules/`, `tests/`, and configs out of the Netlify upload automatically — no `.netlifyignore` needed for them.

## Commands

```
npm install                        # standard
npx playwright install chromium    # one-time per machine (~92MB)
npm run dev                        # serve public/ at http://localhost:3000

# Per-app dev servers — each app served at the root of its own port. Useful
# for verifying that relative paths resolve in the upcoming per-domain layout.
# Not used by the test suite (e2e tests still target `npm run dev` on 3000).
npm run dev:www               # serve public/www at http://localhost:3001
npm run dev:cheese-quest      # serve public/cheese-quest at http://localhost:3002
npm run dev:cheese-shop       # serve public/cheese-shop at http://localhost:3003
npm run dev:penguin-glide     # serve public/penguin-glide at http://localhost:3004
npm run dev:jumpy-chick       # serve public/jumpy-chick at http://localhost:3005
npm run dev:bronty-notes      # serve public/bronty-notes at http://localhost:3006
npm run dev:monkey-math       # serve public/monkey-math at http://localhost:3007
npm run dev:find-froggy       # serve public/find-froggy at http://localhost:3008
npm run dev:hamster-islands   # serve public/hamster-islands at http://localhost:3009
npm run dev:duck-boat         # serve public/duck-boat at http://localhost:3010
npm run dev:net-lab           # serve public/net-lab at http://localhost:3011
npm run dev:rabbit-race       # serve public/rabbit-race at http://localhost:3012

npm run lint                  # eslint --max-warnings 0 (warnings are fatal)
npm run typecheck             # tsc --checkJs strict
npm run test                  # vitest run
npm run test:e2e              # playwright test (auto-starts dev server)
npm run format                # prettier --write
npm run check                 # everything: lint + typecheck + cq:validate-levels + test + test:e2e

# Cheese-quest-specific (prefix `cq:` since the package.json is shared with
# the rest of public/ — cheese-shop, penguin-glide, the landing page).
npm run cq:validate-levels    # node scripts/cheese-quest/validate-levels.js

# Multiplayer engine
npm run dev:server            # wrangler dev — real Durable Object, no Cloudflare account needed
npm run dev:server:node       # the same core over plain `ws` (port 8788); what e2e uses
npm run net:sync              # copy the client half of packages/netplay into each app's src/net/
npm run net:check             # fail if a generated copy drifted (wired into `npm run check`)
npm run test:do               # drive two clients through real workerd; ~15s, so not in `npm test`
npm run deploy:server         # wrangler deploy → https://pomelo-play.pomelopenguin.workers.dev (needs `npx wrangler login`)

# One-shot PNG optimization (lossless oxipng, idempotent). Run when adding new
# PNGs and commit the result — not part of the deploy pipeline.
npm run optimize:images

# Build & deploy. `npm run build -- <app>` mirrors public/<app> into dist/<app>,
# minifying HTML (html-minifier-terser) and standalone JS/CSS (esbuild --minify).
# sw.js is copied verbatim, then prepare-sw runs against dist/ so the SW VERSION
# and PRECACHE list are stamped from the actually-shipped bytes. Each `deploy:`
# script does build + netlify deploy in one go. dist/ is gitignored.
npm run deploy:all                # every game site + www (not net-lab); chained, fails fast
npm run deploy:www                # individual sites
npm run deploy:cheese-quest
npm run deploy:cheese-shop
npm run deploy:penguin-glide
npm run deploy:jumpy-chick
npm run deploy:bronty-notes
npm run deploy:monkey-math
npm run deploy:find-froggy
npm run deploy:hamster-islands
npm run deploy:duck-boat
npm run deploy:rabbit-race
npm run deploy:net-lab            # harness; deliberately not in deploy:all
# Drop `--prod` (or invoke `netlify deploy` directly) for a draft URL
# without touching production.
```

## Netlify sites

Each app deploys to its own Netlify site, served at `<app>.pomelopenguin.com`.
Deploys go through the Netlify CLI, not git auto-deploy — sites should be
disconnected from this repo so a stray push can't overwrite CLI-deployed
content. (Plan for the cutover lives in `docs/multi-domain-refactor.md`.)

| App           | Domain                       | Site ID                              |
| ------------- | ---------------------------- | ------------------------------------ |
| www           | www.pomelopenguin.com            | 640f685e-4b6c-4ab2-9a33-66e42c795f52 |
| cheese-quest  | cheese-quest.pomelopenguin.com   | 94bfb50f-9bb5-4404-a568-b5a4f43ed43e |
| cheese-shop   | cheese-shop.pomelopenguin.com    | 1741fc5c-aa6c-4b6f-bbf6-d3c7e2e35cf3 |
| penguin-glide | penguin-glide.pomelopenguin.com  | ca7e76a5-94bb-4428-b840-f5e566a6729a |
| jumpy-chick   | jumpy-chick.pomelopenguin.com    | 9ed44bd7-c135-43e7-9f05-ed1b449d94e8 |
| bronty-notes  | bronty-notes.pomelopenguin.com   | 1cb81978-78db-40ed-b5dc-2e162e439c83 |
| monkey-math   | monkey-math.pomelopenguin.com    | 8ad3ffc4-f289-4524-950b-13c955569f29 |
| find-froggy   | find-froggy.pomelopenguin.com    | bce105da-0c3f-4cae-a6cd-1ae0dc738ea5 |
| hamster-islands | hamster-islands.pomelopenguin.com | df2d7ec9-c971-46dc-adc9-040c46641222 |
| duck-boat     | duck-boat.pomelopenguin.com      | 3cc69e5c-69dd-49b2-b520-13868969b3b3 |
| rabbit-race   | rabbit-race.pomelopenguin.com    | 424b4bf8-51db-4528-a5f3-b028234279f0 |
| net-lab       | net-lab.pomelopenguin.com (harness, unlisted) | a003920e-3d45-47f9-8142-d21985a72171 |

First-time setup: `netlify login` once (puts a token at `~/.netlify/config.json`).
For CI / unattended deploys, set `NETLIFY_AUTH_TOKEN` instead.

## Conventions

- **No bundling, no transpile.** Each JS module ships as its own file. `scripts/build.js` runs `esbuild --minify` per file (no `--bundle`) and `html-minifier-terser` on HTML — minification only, no module resolution. The deploy artifact in `dist/` is still drop-anywhere static files.
- **JSDoc + `tsc --checkJs`** for types, not `.ts` files. Strictness mirrors `geshido.com/tsconfig.json` — `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`/`Parameters`, `exactOptionalPropertyTypes`.
- **Prettier**: tabs (4-wide), single quotes, semicolons, trailing commas everywhere, 100-char lines. Mirrors `geshido.com/.prettierrc` for cross-project consistency.
- **ESLint**: flat config, `eslint-plugin-html` for inline `<script>` blocks, `simple-import-sort` for sorted imports. `--max-warnings 0` — warnings are fatal.
- **Relative paths within each app's directory** for HTML/CSS/`fetch` URLs: write `./styles.css`, `./src/main.js`, `./levels/level1.txt`, `./assets/foo.png`. The same files then work whether the app is served at `/<app>/` (current single-site mode) or at `/` (after the per-domain split). Trailing-slash visits (`/cheese-quest` without `/`) are handled by `public/_redirects`, not by absolute paths. ES-module `import` statements within `src/` stay relative as they were — the rule applies to URLs, not module specifiers.
- **Vitest tests use explicit imports**: `import { describe, expect, it } from 'vitest'`. Don't use `globals: true` — it pulls jsdom's `.js` files into tsc and produces ~hundreds of errors.
- **Playwright for canvas verification**: read game state via `page.evaluate(() => window.__game.state)`, not pixel diffs. Pixel diffs are fragile for procedurally-animated content. Phase 2+ exposes `window.__game` for this.
- **`cheese-shop/index.html` and `penguin-glide/index.html` are stable.** Don't refactor or extract their inline `<script>` blocks unless asked. They're large (1k+ lines each); the inline scripts get linted in place via `eslint-plugin-html`. (Jumpy Chick used to be on this list — it's now refactored into `src/` ES modules like Cheese Quest, so it's fair game.)

## Cheese Quest — active work

When working on cheese-quest, **read `docs/cheese-quest/phases/README.md` first**. The master spec at `docs/cheese-quest/spec.md` is the design source of truth; the phases directory breaks it into discrete milestones with implementation notes. Phase 1 (dev env) is done. Phase 2 onward is open.

A working multi-room movement POC lives at `docs/cheese-quest/pocs/lobster game (multi-room poc, on-screen btns).html`. It already implements roughly Phases 2, 3, 4, 6, and 9 in a single 1.1k-line HTML file. The phase docs reference specific line numbers in it under **POC reference** sections — port from there rather than reinventing.

## Sandbox gotchas

The default sandbox blocks two normal operations — both need `dangerouslyDisableSandbox: true`:

- **`npm install`** writes to `~/.npm/_cacache/`, outside the sandbox-writable allowlist.
- **`npm run dev` / `serve`** binds `0.0.0.0:3000`, blocked by the sandbox network policy.

`npm run lint`, `typecheck`, `test`, and `format` all work in the default sandbox.

## File-encoding heads-up

The repo's `README.md` has a habit of getting re-saved as **UTF-16 with BOM** by the IDE. If you read it and see characters spaced out one-per-byte (`#   r e n e e f o n g`), that's UTF-16 — rewrite as UTF-8 with `Write`. Don't try to `Edit` it; the byte-level mismatch makes the old_string lookup fail.

## Don'ts

- **Don't add a bundler** (Vite, Webpack, Rollup, etc.). `esbuild` is in `devDependencies` but invoked only as a per-file minifier in `scripts/build.js` — never with `--bundle`. The portability goal is "static files dropped on any web server."
- **Don't add path aliases** (`~/*`, `@/*`) to `jsconfig.json`. The browser can't resolve them without a bundler — they'd break in production.
- **Don't add `@types/node`** to silence missing-`Buffer` errors. Those errors come from `tsc` reaching into `node_modules/jsdom/lib/api.js`; the right fix is the existing `maxNodeModuleJsDepth: 0` in `jsconfig.json`.
- **Don't reformat the POC HTML** under `docs/cheese-quest/pocs/`. It's frozen reference. `.prettierignore` already excludes `docs/`.
- **Don't write canvas pixel-diff Playwright tests.** Inspect game state via `window.__game` instead.
- **Don't hand-edit `public/*/src/net/`.** Those are generated copies of `packages/netplay/src/`; edit the source and run `npm run net:sync`. They're copied rather than shared because each app deploys from its own directory with no bundler, and because the copy keeps the service worker's build hash honest. `npm run net:check` fails CI on drift.
- **The multiplayer server must never parse a game payload.** It stamps headers, assigns event order, and caches opaque bytes. That invariant is what makes "a new game needs zero server changes" true — defend it in review.
- **Two typecheck projects.** `npm run typecheck` runs both: `jsconfig.json` (browser, DOM lib) and `server/tsconfig.json` (workers-types, no DOM). The shared netplay modules are checked by both, so they must stay free of DOM and Node types.
- **Don't widen the deploy filter to upload tests/configs.** They live at repo root specifically to be excluded from `--dir=public`.
