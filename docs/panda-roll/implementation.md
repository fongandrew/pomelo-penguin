# Panda Roll — implementation notes (v1)

How the build at `public/panda-roll/` maps onto [spec.md](./spec.md), and where
it deliberately deviates.

## Architecture

Same shape as Jumpy Chick / Bronty Notes: thin `index.html` + `styles.css`, ES
modules under `src/`, a central threaded `state` object, `loop.js`, JSDoc
types, and a `window.__game` test hook. The sim (`update.js`, `physics.js`,
`terrain.js`, `scoring.js`, `collectibles.js`) never touches the DOM or WebGL,
so the entire gameplay layer runs under vitest; `render.js` / `hud.js` /
`audio.js` consume `state` + a per-tick `state.events` queue.

## Engine deviation: three.js, but not Rapier

Spec §10 decided "Three.js + Rapier". This build keeps three.js (vendored as
plain ES modules in `vendor/` — this repo ships static files, no bundler, and
Rapier's WASM packaging assumes one) but replaces the physics engine with a
small custom sphere-on-heightfield sim (`physics.js` + `terrain.js`):

- The course is an *analytic* heightfield (base slope + waves + bump/ramp/ridge
  features), so physics and the terrain mesh sample the exact same ground.
- The only dynamic body is the panda sphere. Surface materials, steering,
  jumps, glide, bounce pads, capsule/cylinder obstacles and walls are a few
  hundred lines, fully deterministic and unit-tested (no WASM, no per-frame
  allocation).
- Spec §10/§12.6 already allowed swapping the physics layer if Rapier proved
  heavy on mobile; this goes one step lighter. If a future course needs real
  rigid-body interactions (movable props, multi-body), revisit Rapier via its
  `-compat` build.

## Vendored three.js

`vendor/three.module.min.js` + `vendor/three.core.min.js` are copied verbatim
from `node_modules/three/build/` (version matches the `three` devDependency in
package.json). `vendor/three.module.min.d.ts` re-exports `@types/three` so
`tsc --checkJs` type-checks our usage without parsing the minified bundle. The
vendor dir is excluded from eslint and jsconfig; `.prettierignore` already
skips `*.min.js`. To upgrade: `npm i -D three@X @types/three@X`, re-copy both
build files, done.

## Spec coverage (v1 checklist, §11)

- ✅ Roll with speed-vs-control tension — steering rotates the velocity vector
  at a turn rate `base * clamp(1 - speed/maxSteerSpeed, min, 1)` (momentum is
  preserved; fast lines turn wide). Sign convention: `input.steer = +1` is the
  player's right = world −x (camera chases along +z).
- ✅ Tuck ↔ glide ↔ walk, charged jump, bounce pads, tuck-and-slam landing
  conversion, stall auto-assist.
- ✅ Data-driven surfaces (`surfaces.js`): grass/stone/ice/mud/gravel/wet
  leaves/boost/water with friction/grip/max-speed multipliers + boost accel.
- ✅ Collectible tiers (fruit / Chinese food / coins + red envelopes), combo
  multiplier with a 2s rolling window, continuous time bonus, air bonus,
  breakdown on the finish screen.
- ✅ One course ("Bamboo Hill", `course.js`) with a ramp, an ice-vs-grass fork,
  pit field, big ramp with a floating hóngbāo glide line, slalom + boost lane.
- ✅ Chase camera with speed pullback + FOV widening + glide framing
  (`camera.js`, pure math).
- ✅ Desktop + touch controls through one action map (`input.js`): virtual
  stick on the lower-left, tuck + hold-to-jump buttons lower-right, touch
  controls auto-show on coarse pointers and hide when a keyboard is used.
- ✅ Landscape-only with rotate interstitial; pause (Esc / ⏸) freezes sim +
  timer, with Resume / Restart / Quit.
- ✅ Perf budget: no shadow maps, DPR capped (1.5 on touch), instanced bamboo,
  fog-limited draw distance, one mesh per prop.
- Feel pass: squash & stretch, slam dust ring, pickup pops with combo-pitched
  audio, surface-tinted terrain, finish confetti + count-up panel.

## Deferred (spec "later" list)

Rhythm-on-beat boosts, seasons/weather, more courses, opt-in tilt steering,
gamepad bindings, per-surface rolling audio loops, panda facial expressions.

## Deploy

`npm run deploy:panda-roll` exists but the Netlify site hasn't been created
yet — replace `PANDA_ROLL_SITE_ID_TBD` in package.json with the real site id
(and add the site to the CLAUDE.md table + `deploy:all`) once it exists.
