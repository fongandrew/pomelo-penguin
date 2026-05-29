# Plan: per-app directory refactor

Prepare `public/` for an eventual split into separate Netlify sites (each app on
its own domain) by making each app self-contained in its own directory with an
`index.html`. After this refactor, each app's directory should work served
either at `/<app>/` (current single-site layout) **or** at `/` (per-domain
layout) without further code changes.

## Target layout

```
public/
  www/                          # landing page (was public/index.html)
    index.html
    img/                        # cheese-shop.png, penguin-glide.png, penguin.png
    apple-touch-icon.png
    favicon.ico, favicon.svg, favicon-96x96.png
    site.webmanifest
    web-app-manifest-{192,512}x{192,512}.png
  cheese-quest/                 # already in place
    index.html
    styles.css
    src/, assets/, levels/
  cheese-shop/
    index.html                  # was public/cheese-shop.html
  penguin-glide/
    index.html                  # was public/penguin-glide.html
  index.html                    # transitional redirect → /www/
  _redirects                    # Netlify redirect rules
```

Per-app favicon assets live alongside the landing page in `www/`. If the
sub-apps later want their own icons, copy them into each directory at split
time.

## Key rule change: relative paths within each app

The current convention forces absolute `/cheese-quest/...` URLs because the app
is served from a sub-path. Once each app sits at the root of its own domain,
that prefix disappears. To make the same files work in both layouts, switch all
in-app references to **relative** paths:

| File                                       | Before                          | After                  |
| ------------------------------------------ | ------------------------------- | ---------------------- |
| `cheese-quest/index.html`                  | `/cheese-quest/styles.css`      | `./styles.css`         |
| `cheese-quest/index.html`                  | `/cheese-quest/src/main.js`     | `./src/main.js`        |
| `cheese-quest/src/main.js` (`fetch` calls) | `/cheese-quest/levels/...`      | `./levels/...`         |
| `cheese-quest/src/assets.js`               | `/cheese-quest/assets/...`      | `./assets/...`         |
| `www/index.html`                           | `/apple-touch-icon.png`         | `./apple-touch-icon.png` |
| `www/index.html`                           | `/site.webmanifest`             | `./site.webmanifest`   |
| `www/index.html`                           | `cheese-shop.html`              | `../cheese-shop/`      |
| `www/index.html`                           | `penguin-glide.html`            | `../penguin-glide/`    |

`fetch('./levels/...')` from a JS module resolves against the **document's**
URL, not the module's, so `./` is anchored at `/cheese-quest/index.html` and
produces the right URL in both layouts. ES-module `import` statements within
`src/` already use relative specifiers — no change needed.

## Trailing-slash gotcha

Visiting `/cheese-quest` (no trailing slash) makes `./` resolve to `/`, breaking
every relative URL. The fix has two parts because Netlify and `serve` honor
different config files:

- **Netlify (production)** auto-301s `/foo` → `/foo/` when `foo/index.html`
  exists ("pretty URLs" — on by default). The only thing we need explicit in
  `public/_redirects` is the root → www mapping:

  ```
  /    /www/    301
  ```

- **`serve` (dev)** doesn't auto-redirect and doesn't read `_redirects`. Use
  `public/serve.json` to mirror Netlify's behavior:

  ```json
  {
    "trailingSlash": true,
    "redirects": [{ "source": "/", "destination": "/www/" }]
  }
  ```

  `trailingSlash: true` redirects `/foo` → `/foo/` for non-file paths (paths
  with extensions like `.css`/`.js`/`.txt` pass through unchanged).

**Caveat — query strings drop on `serve`'s redirect.** `serve`'s
`trailingSlash` redirect strips the query string, so `/cheese-quest?picker=skip`
becomes `/cheese-quest/` (no query) after the dev-server redirect. Netlify's
edge preserves the query in production. Tests that need a query parameter to
take effect should hit the slashed URL directly.

The e2e test `cheese-quest-boot.spec.js` covers the no-slash redirect path;
`cheese-quest-rooms.spec.js` covers the resolved-fetch-URL part separately.

## Root `public/index.html`

During the transition (single Netlify site), `/` needs to serve something. Two
options:

1. **`_redirects` rule** sending `/` → `/www/` (preferred, no orphan file).
2. **Tiny meta-refresh stub** at `public/index.html` (works without Netlify).

Go with the redirect rule and delete the root `index.html`. When each app gets
its own domain, the `www/` site becomes the apex (`pomelopenguin.com` serves
`public/www/` directly), and these redirects fall away.

## Dev scripts

Single-site `npm run dev` (serves `public/`) keeps working after the refactor —
all apps remain reachable at `/<app>/` paths, which is also what the e2e tests
hit via `page.goto('/cheese-quest/...')`. That stays the primary dev mode.

Add per-app variants for verifying the **per-domain** layout (each app served
at the root of its own port), since that's the deployment shape we're prepping
for:

```json
"dev": "serve public",
"dev:www": "serve public/www -l 3001",
"dev:cheese-quest": "serve public/cheese-quest -l 3002",
"dev:cheese-shop": "serve public/cheese-shop -l 3003",
"dev:penguin-glide": "serve public/penguin-glide -l 3004"
```

(`serve`'s port flag is `-l`, not `-p`.) These exist for manual smoke-testing
that relative paths resolve correctly when the app is at `/`. They're not used
by the test suite.

## Tests / scripts to update

- `tests/e2e/*.spec.js` — `goto('/cheese-quest/...')` URLs are unchanged
  (cheese-quest still lives at `public/cheese-quest/`). Verify there are no
  `goto('/cheese-shop.html')` or `goto('/penguin-glide.html')` refs to migrate.
- `tests/assets.test.js:58` — fixture strings like
  `/cheese-quest/assets/lobster-1.png` are the *resolved* URLs the test stubs
  intercept. After switching `assets.js` to `./assets/...`, the resolved URL
  served at `/cheese-quest/` is identical, so no change needed — but verify
  by running the test.
- `tests/*.test.js` filesystem imports (`../public/cheese-quest/src/...`) are
  unaffected.
- `playwright.config.js` `baseURL` and `webServer` continue to point at
  `public/`. No change.
- `scripts/cheese-quest/validate-levels.js` reads from the filesystem — no
  change.

## CLAUDE.md updates

- **Layout** section: reflect new `public/` tree (www, cheese-shop,
  penguin-glide as directories).
- **Conventions** section: replace the "absolute paths for cheese-quest URLs"
  rule with: *"Within each app's directory, use relative paths
  (`./styles.css`, `./assets/foo.png`) so the same files work whether served
  at `/<app>/` or at `/`. ES-module `import` statements stay relative as
  before."*
- **Don'ts**: drop the absolute-path rationale; the trailing-slash issue is
  now solved by `_redirects` rather than absolute paths.

## Step-by-step

1. **Fix Netlify build first** (separate, blocking) — see "Netlify build fix"
   below. Without this, deploys are broken regardless of layout.
2. Create `public/www/`. `git mv` the root `index.html`, `img/`, favicons,
   manifest, and web-app-manifest pngs into it.
3. Create `public/cheese-shop/`. `git mv public/cheese-shop.html
   public/cheese-shop/index.html`.
4. Create `public/penguin-glide/`. Same pattern.
5. Rewrite `cheese-quest` paths from `/cheese-quest/...` to `./...` in:
   - `public/cheese-quest/index.html` (2 refs)
   - `public/cheese-quest/src/main.js`
   - `public/cheese-quest/src/assets.js`
6. Rewrite `www/index.html`: relative favicon/manifest paths, `../cheese-shop/`,
   `../penguin-glide/`, `../cheese-quest/` for game-card hrefs.
7. Add `public/_redirects` with the rules above. Delete root `public/index.html`.
8. Add per-app `dev:*` scripts to `package.json` (see "Dev scripts" above).
9. Update `CLAUDE.md` (layout + conventions + don'ts).
10. `npm run check` — lint, typecheck, level validation, unit tests, e2e tests
    should all pass.
11. Manual smoke (single-site mode): `npm run dev`, hit `/`, `/cheese-quest`,
    `/cheese-quest/`, `/cheese-shop`, `/penguin-glide`. Confirm all four pages
    load and cheese-quest's assets/levels resolve correctly.
12. Manual smoke (per-domain mode): for each app, `npm run dev:<app>` and hit
    `http://localhost:<port>/`. Confirm the app loads at root with all assets
    resolving — this is the test that the relative-path migration actually
    works for the upcoming multi-site layout.

## Per-site Netlify migration (Phase 2 — CLI deploys)

The four Netlify sites already exist with custom DNS pointing each to
`<app>.pomelopenguin.com`. Site IDs are recorded in CLAUDE.md.

This phase replaces git auto-deploy of `public/` to one site with **CLI
deploys** of each app's directory to its own site. CLI deploys upload
`--dir` straight to the edge — no build server, no per-app `netlify.toml`,
no Base-directory UI config, no build-skip rules. Just an upload.

**Tradeoff**: no automatic per-PR preview URLs. For a one-off preview, drop
`--prod` from a deploy command — it returns a draft URL without touching
production.

### Steps

1. **Disconnect each of the four sites from GitHub.** Site Settings →
   Build & deploy → Continuous deployment → Manage repository → Unlink.
   Do this *before* the first CLI deploy — otherwise each site is currently
   auto-building from this repo's root `netlify.toml` (which publishes the
   entire `public/`), and a stray push could overwrite CLI-deployed content.

2. **Authenticate the CLI.** `netlify login` once locally (browser flow).
   For CI / unattended use, set `NETLIFY_AUTH_TOKEN` instead.

3. **First deploys.** `npm run deploy:all` (or per-app: `npm run deploy:www`,
   `deploy:cheese-quest`, `deploy:cheese-shop`, `deploy:penguin-glide`). This
   populates each site with the right content. Verify each `<app>.pomelopenguin.com`
   loads correctly with assets resolving.

4. **Update `public/www/index.html` game-card hrefs** from same-origin
   sub-paths to the per-domain URLs:
   - `../cheese-shop/` → `https://cheese-shop.pomelopenguin.com/`
   - `../penguin-glide/` → `https://penguin-glide.pomelopenguin.com/`

   Then `npm run deploy:www` again to push the updated landing page. Hold
   this step until step 3 is verified — otherwise the landing-page links
   point at sites that may not yet serve the right content.

5. **Clean up the legacy single-site config.** Once per-app sites are live
   and the landing page links work:
   - Delete the root `netlify.toml` (only ever served the legacy
     git-auto-deploy site).
   - Delete `public/_redirects` (the `/  /www/  301` rule was for the
     legacy single-site layout; per-app sites each serve their own root).
   - If a separate "legacy" Netlify site still exists alongside the four
     above, delete it in the Netlify UI to avoid confusion.

### Optional: cross-domain redirects for backward compatibility

If you want `pomelopenguin.com/cheese-quest/...` URLs to keep working after
cutover (e.g. for old links), add to `public/www/_redirects`:

```
/cheese-quest/*    https://cheese-quest.pomelopenguin.com/:splat    301!
/cheese-shop/*     https://cheese-shop.pomelopenguin.com/:splat     301!
/penguin-glide/*   https://penguin-glide.pomelopenguin.com/:splat   301!
```

The `!` forces the redirect even if a path of the same name exists locally.
Then `npm run deploy:www`.

### Rollback

CLI deploys are easy to roll back: Netlify keeps deploy history per site
(UI → Deploys → "Publish deploy" on a previous build). No git revert needed.

If a deploy goes catastrophically wrong before step 1 (sites disconnected
from git), the legacy git-auto-deploy site is still serving `public/` and
acts as a fallback. Don't delete it until step 5 is verified.

## Out of scope (still follow-up)

- Per-app PWA manifests / service workers.
- Splitting the repo (if ever desired) — current plan keeps one repo, multiple
  Netlify sites.

## Netlify build fix (already done; obsolete after Phase 2)

The build was failing because Netlify defaulted to Node 8.17.0 with no
`.nvmrc` / `NODE_VERSION` / `netlify.toml` to override it. Added a root
`netlify.toml` that pins Node 20 and skips `npm install` entirely (the deploy
doesn't need `node_modules` — `public/` is the final artifact, and every dep
in `package.json` is dev-only):

```toml
[build]
  publish = "public"
  command = ""

[build.environment]
  NODE_VERSION = "20"
  NETLIFY_SKIP_NPM_INSTALL = "true"
```

This file becomes dead weight once Phase 2 ships (no site will be
git-auto-deploying any more). Delete it in step 5 of Phase 2.
