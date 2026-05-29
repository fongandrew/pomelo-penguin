# Phase 1 — Dev Environment & Project Scaffolding

## Goal

Stand up the dev pipeline at the **repo root** so it covers all of `public/` — not just `public/cheese-quest/`. **No game logic in this phase.** When this phase is done:

- `npm install` from the repo root completes cleanly.
- A local dev server serves `public/` over HTTP (so `index.html`, `cheese-shop.html`, `penguin-glide.html`, and the cheese-quest subtree are all reachable).
- `npm run lint`, `npm run typecheck`, `npm run test`, `npm run check` all exit 0.
- `npx netlify deploy --prod --dir=public` continues to work and uploads only what's inside `public/` (since dev tooling sits *outside* that directory, no `.netlifyignore` is needed for tooling exclusion).

The deployed artifact stays "static files only" — the dev tooling is invisible to production simply by living one directory up.

## Why this is its own phase

Two reasons:

1. The site already deploys to Netlify by uploading `public/` verbatim. Putting tooling at the repo root (rather than inside `public/`) keeps `node_modules/` and tests out of the deploy with zero extra configuration.
2. The dev pipeline (lint, typecheck, test) has no domain-specific content — it can be verified end-to-end with one tiny smoke test. Doing it first means every later phase (cheese quest, future projects) lands with passing tests and clean lint from day one.

## Deviation from master spec

The cheese-quest [master spec § Project Structure](../spec.md) calls for "dev tooling lives alongside the game files in that directory so the game subtree is self-contained." We're **explicitly relaxing that goal** in favor of repo-wide tooling. Trade-offs:

- **Loss**: the cheese-quest subtree no longer copy-pastes into another repo with a working dev pipeline included.
- **Gain**: every other thing in `public/` (cheese-shop, penguin-glide, future games/pages) gets the same lint/typecheck/test guardrails for free, and the deploy story is simpler.

The portability goal of the master spec — "static files dropped on any web server" — is unaffected. Only the *dev* portability changes.

## Folder layout

After this phase, the repo root looks like this:

```
/                              # repo root
  package.json                 # NEW — dev deps + scripts (root-level)
  package-lock.json            # NEW — generated
  eslint.config.js             # NEW — flat config
  jsconfig.json                # NEW — for tsc --checkJs
  vitest.config.js             # NEW
  playwright.config.js         # NEW — browser test config + auto-start dev server
  .prettierrc                  # NEW
  .prettierignore              # NEW — skips docs/, public/img/, etc.
  .gitignore                   # EXISTS — extend (node_modules, .vitest, test-results, playwright-report)
  README.md                    # EXISTS — append a "Develop" section
  docs/
    ...                        # unchanged
  public/                      # EXISTS — the deploy target
    index.html
    cheese-shop.html
    penguin-glide.html
    favicon.*, manifest, etc.
    img/
    cheese-quest/              # NEW — the game subtree
      index.html               # minimal stub for now
      styles.css
      src/
        main.js                # exports start(); logs "cheese quest booted"
      levels/                  # empty (.gitkeep)
      assets/                  # empty (.gitkeep)
  tests/                       # NEW — at repo root, NOT in public/
    smoke.test.js              # Vitest unit smoke
    e2e/
      cheese-quest-boot.spec.js # Playwright boot smoke (catches trailing-slash regression)
```

Tests deliberately live **outside `public/`** so they're not deployed. Per-feature tests can be organized as `tests/cheese-quest/*.test.js`, `tests/cheese-shop/*.test.js`, etc., once they exist.

## package.json

At `/package.json`:

- `"name": "pomelopenguin.com"`
- `"private": true`
- `"type": "module"` — source under `public/` is plain ES modules; tests run as ESM too.
- `"scripts"`: see below.
- `"devDependencies"`:
  - `eslint` (latest 9.x flat config)
  - `@eslint/js` (recommended preset)
  - `globals` (browser/node globals for flat config)
  - `eslint-plugin-html` — lints inline `<script>` blocks inside `.html` files. The two existing inline-script HTML files (`cheese-shop.html`, `penguin-glide.html`) are large (1k+ lines each) and not worth extracting yet; this plugin lets us lint them in place.
  - `eslint-plugin-import` — import hygiene (`no-cycle`, `no-duplicates`, `first`, `newline-after-import`).
  - `eslint-plugin-simple-import-sort` — sorted imports/exports (auto-fixable).
  - `eslint-plugin-unused-imports` — removes unused imports (auto-fixable; redundant with `no-unused-vars` but has a fixer).
  - `eslint-plugin-prettier` + `eslint-config-prettier` — Prettier runs as an ESLint rule; prettier-conflicting rules in other presets get disabled.
  - `prettier` (formatter)
  - `vitest` (latest 1.x)
  - `jsdom` (Vitest environment for DOM-touching tests)
  - `@playwright/test` — browser-driven smoke tests for the deployed pages. Used both as Phase 1's boot smoke (catches the trailing-slash regression — see "Cheese-quest stub HTML / CSS" below) and as a verification harness as later phases land. Needs the chromium browser binary installed once via `npx playwright install chromium`.
  - `typescript` (for `tsc --checkJs`; not used to compile)
  - `serve` (the static dev server — local dep so contributors don't need a global install)

These are aligned with the preferences used in `geshido.com`. Missing from that repo's setup but intentionally **not** brought over here: SolidJS plugins, CSS-class plugins, Vite-isms, Stylelint (pomelopenguin CSS is small enough not to need it), and path aliases (geshido uses Vite to resolve `~/*` → `src/*`; pomelopenguin serves raw ES modules with no resolver, so aliases would break in the browser).

No runtime dependencies. The deployed artifact is hand-written ES modules + HTML + CSS.

### Scripts

Following geshido's pattern of treating warnings as fatal and reporting unused disable directives:

| Script          | Command                                                                                              | Purpose                                            |
| --------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `dev`           | `serve public`                                                                                       | Local dev server at http://localhost:3000          |
| `eslint`        | `eslint --report-unused-disable-directives --max-warnings 0`                                         | Bare eslint with the standard flags                |
| `lint`          | `npm run eslint -- "public/**/*.{js,html}" "tests/**/*.js"`                                          | Lint .js and inline `<script>` in .html            |
| `lint:fix`      | `npm run eslint -- "public/**/*.{js,html}" "tests/**/*.js" --fix`                                    | Same with auto-fix                                 |
| `format`        | `prettier --write "public/**/*.{js,html,css}" "tests/**/*.js" "*.{js,json}"`                         | Format with Prettier                               |
| `typecheck`     | `tsc --noEmit -p jsconfig.json`                                                                      | JSDoc-based type check across `public/**/*.js`     |
| `test`          | `vitest run`                                                                                         | Unit tests, single run                             |
| `test:watch`    | `vitest`                                                                                             | Unit tests, watch mode                             |
| `test:e2e`      | `playwright test`                                                                                    | Browser-driven smoke tests (auto-starts dev server)|
| `check`         | `npm run lint && npm run typecheck && npm run test && npm run test:e2e`                              | One-shot pre-push gate                             |

`serve` is invoked from `node_modules/.bin/`, so contributors don't need a global install. `--max-warnings 0` means any lint warning fails the build — keeps the warning channel meaningful.

## Tooling configs

### `eslint.config.js` (flat config)

Modeled on `geshido.com/eslint.config.js`, slimmed to plain JS (no Solid, no TS-specific layers):

```js
import eslint from '@eslint/js';
import html from 'eslint-plugin-html';
import importPlugin from 'eslint-plugin-import';
import prettierConfig from 'eslint-config-prettier';
import prettierPlugin from 'eslint-plugin-prettier';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import unusedImports from 'eslint-plugin-unused-imports';
import globals from 'globals';

export default [
	{
		ignores: ['node_modules/**', '.netlify/**', 'public/img/**'],
	},

	eslint.configs.recommended,

	{
		linterOptions: {
			reportUnusedDisableDirectives: true,
		},
	},

	// Inline <script> blocks in .html files
	{
		files: ['public/**/*.html'],
		plugins: { html },
	},

	// Base rules for all JS (and HTML inline scripts)
	{
		files: ['public/**/*.{js,html}', 'tests/**/*.js'],
		languageOptions: {
			ecmaVersion: 2022,
			sourceType: 'module',
			globals: {
				...globals.browser,
			},
		},
		plugins: {
			'simple-import-sort': simpleImportSort,
			'unused-imports': unusedImports,
			prettier: prettierPlugin,
			...importPlugin.flatConfigs?.recommended.plugins,
		},
		rules: {
			'no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
				},
			],
			'unused-imports/no-unused-imports': 'error',
			'prefer-const': ['error', { destructuring: 'all' }],
			eqeqeq: 'error',
			'no-var': 'error',
			'no-implicit-globals': 'error',

			// Import hygiene
			'import/no-cycle': ['error', { ignoreExternal: true }],
			'import/no-duplicates': 'error',
			'import/first': 'error',
			'import/newline-after-import': 'error',
			'simple-import-sort/imports': 'error',
			'simple-import-sort/exports': 'error',

			// Prettier as a lint rule
			'prettier/prettier': 'error',
		},
	},

	// Tests get node globals (vitest helpers are imported explicitly per file)
	{
		files: ['tests/**/*.js'],
		languageOptions: {
			globals: {
				...globals.node,
			},
		},
	},

	// Disable formatting rules that conflict with Prettier (must come last
	// so it overrides any earlier formatting rules from the recommended preset).
	prettierConfig,
];
```

Existing files (`cheese-shop.html`, `penguin-glide.html`) will likely produce a wave of formatting + lint errors on first run. **Run `npm run lint:fix` and `npm run format` first** to absorb the auto-fixable churn (whitespace, quotes, trailing commas, sorted imports). For anything left over: fix what's clearly buggy; suppress what's stylistic with file-level `/* eslint-disable rule-name */` rather than rewriting both files. The point of this phase is to get the gate working, not to refactor existing content.

### `jsconfig.json`

Modeled on geshido's `tsconfig.json` strictness, adapted for `checkJs` mode (no .ts files):

```jsonc
{
	"compilerOptions": {
		"target": "ES2022",
		"module": "ES2022",
		"moduleResolution": "bundler",
		"lib": ["ES2022", "DOM", "DOM.Iterable"],
		"allowJs": true,
		"checkJs": true,
		"noEmit": true,
		"skipLibCheck": true,
		"maxNodeModuleJsDepth": 0,

		/* Strictness — matches geshido */
		"strict": true,
		"allowUnreachableCode": false,
		"exactOptionalPropertyTypes": true,
		"forceConsistentCasingInFileNames": true,
		"noFallthroughCasesInSwitch": true,
		"noImplicitOverride": true,
		"noUncheckedIndexedAccess": true,
		"noUnusedLocals": true,
		"noUnusedParameters": true
	},
	"include": ["public/**/*.js", "tests/**/*.js"],
	"exclude": ["node_modules"]
}
```

Notes:

- **`maxNodeModuleJsDepth: 0`** is the default but stated explicitly because `checkJs: true` combined with imports from packages like `vitest` (which transitively reference jsdom's `.js` files) can otherwise cause tsc to try to type-check those files and emit hundreds of errors. The explicit `0` keeps the boundary firm.
- **`noUncheckedIndexedAccess: true`** — every `arr[i]` and `obj[key]` returns `T | undefined`. This catches a lot of real bugs but means level-file/grid code needs explicit narrowing. Worth it.
- **`noUnusedLocals` + `noUnusedParameters`** are stricter than the eslint rule because they don't honor the `_`-prefix convention. If that's annoying in practice, scope these to `src/**/*.js` only and rely on eslint for the rest.
- Geshido has `noPropertyAccessFromIndexSignature: true` — **not adopted here** because it tends to be noisy in casual JS without a strong type story. Easy to add later if we want it.
- Inline `<script>` blocks in `.html` files are **not** typechecked — `tsc` doesn't read HTML. That's fine for now; if either inline script grows expensive, extract it to a `.js` file in a follow-up.
- **No `types: ["vitest/globals"]`** — that triggers the same node_modules-JS issue as above. Tests import vitest helpers explicitly instead (see "Smoke test" below).

### `vitest.config.js`

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'jsdom',
		include: ['tests/**/*.test.js'],
	},
});
```

**No `globals: true`** — tests import `describe`, `it`, `expect`, etc. explicitly from `vitest`. The reason is purely a tsc/jsdom interaction (see the `jsconfig.json` notes above): exposing vitest's globals to TS pulls in jsdom's `.js` files for type-checking, which fails. Explicit imports are a small per-file cost in exchange for keeping the type-check boundary clean.

### `.prettierrc`

Matches `geshido.com/.prettierrc` for consistency across afong's projects:

```json
{
	"semi": true,
	"singleQuote": true,
	"trailingComma": "all",
	"tabWidth": 4,
	"useTabs": true,
	"printWidth": 100
}
```

Tabs (4-wide), single quotes, semicolons, trailing commas everywhere, 100-char lines. The cheese-quest POC currently uses 2-space indent — running `npm run format` will convert it to tabs. That's the kind of churn we want absorbed in this phase rather than later.

### `.prettierignore`

Keeps reference material and binaries out of `npm run format`:

```
node_modules
.netlify
public/img
docs
*.min.js
*.min.css
package-lock.json
```

`docs/` is the important one — the POC HTML lives at `docs/cheese-quest/pocs/` and the spec markdown lives at `docs/cheese-quest/`. Reformatting either would create giant noise diffs without benefit. `public/img/` is binary or near-binary; nothing to format.

## The smoke test

`tests/smoke.test.js`:

```js
import { describe, expect, it } from 'vitest';

import { start } from '../public/cheese-quest/src/main.js';

describe('cheese-quest main', () => {
	it('exports a start function', () => {
		expect(typeof start).toBe('function');
	});
});
```

`public/cheese-quest/src/main.js` for this phase:

```js
export function start() {
	console.log('cheese quest booted');
}

start();
```

That's the entirety of game code in Phase 1. Phase 2 replaces `start()` with the real entry point.

## Playwright (browser-driven verification)

A canvas game is exactly the kind of project where unit tests miss most of the failure modes (rendering, input, timing, URL resolution). Playwright runs against a real browser and gives us a fast feedback loop on the things vitest can't see.

### Why now (in Phase 1, not later)

- It catches the **trailing-slash regression** end-to-end: visiting `/cheese-quest` without the slash must boot identically to `/cheese-quest/`. Encoding that as a test prevents a future "fix" from quietly reverting the absolute-path convention.
- It establishes the harness **before** there's complex game state to debug. Every later phase ships with a passing browser test for "the page still boots, with no console errors."
- The setup is small and one-time: a single `playwright.config.js`, a single chromium binary, and the test runner ships with TypeScript types so the JSDoc/`tsc --checkJs` pipeline already understands it.

### What to test in a canvas app

Pixel diffs are fragile for procedurally-animated content — don't go there. Test instead:

1. **Boot health**: HTTP 200, expected `<title>`, no console errors, the entry-point's "booted" log fires.
2. **DOM/structural assertions**: canvas exists, HUD elements render, gamepad buttons are present.
3. **Game-state inspection**: from Phase 2 onward, expose game state on `window.__game` (dev/test only) and use `page.evaluate(() => window.__game.state)` to read it. This is the canon technique for canvas games — read state, not pixels.
4. **Input simulation**: `page.keyboard.press('ArrowRight')` / `page.locator('.dpad-right').tap()` then re-inspect state.

### `playwright.config.js`

```js
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: true,
	forbidOnly: !!process.env['CI'],
	retries: process.env['CI'] ? 2 : 0,
	reporter: 'list',
	use: {
		baseURL: 'http://localhost:3000',
		trace: 'on-first-retry',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
	],
	webServer: {
		command: 'npm run dev',
		url: 'http://localhost:3000',
		reuseExistingServer: !process.env['CI'],
		stdout: 'ignore',
		stderr: 'pipe',
	},
});
```

Notes:
- **`webServer`** auto-starts `npm run dev` for the test run. `reuseExistingServer: true` locally means re-running tests is instant if you already have a dev server up.
- **chromium-only** for now. Cross-browser testing is heavier (Webkit + Firefox binaries) and not justified until we hit a browser-specific bug.
- Tests live in `tests/e2e/` so they're separated from vitest's `tests/**/*.test.js` glob; vitest's `exclude` also explicitly skips `tests/e2e/**` to avoid double discovery.

### `tests/e2e/cheese-quest-boot.spec.js`

```js
import { expect, test } from '@playwright/test';

const URLS = ['/cheese-quest', '/cheese-quest/'];

for (const url of URLS) {
	test(`boots cleanly at ${url}`, async ({ page }) => {
		/** @type {string[]} */
		const consoleErrors = [];
		/** @type {string[]} */
		const consoleLogs = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') consoleErrors.push(msg.text());
			if (msg.type() === 'log') consoleLogs.push(msg.text());
		});
		page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

		const response = await page.goto(url);
		expect(response?.status()).toBe(200);
		await expect(page).toHaveTitle('Cheese Quest');
		await expect.poll(() => consoleLogs).toContain('cheese quest booted');
		expect(consoleErrors).toEqual([]);
	});
}
```

The JSDoc array types are needed because `tsc --checkJs` runs over `tests/**/*.js` and would otherwise flag the implicit-any.

### Browser binary

Run once (per machine, not per checkout):

    npx playwright install chromium

Adds ~92MB to `~/Library/Caches/ms-playwright/`. **Don't add this to `npm install`** — it'd surprise contributors and CI alike. The Phase 1 README + this doc both document the manual step.

### `.gitignore` additions for Playwright

```
/test-results/
/playwright-report/
/playwright/.cache/
```

These are runtime artifacts from `playwright test` runs; shouldn't be committed.

## Cheese-quest stub HTML / CSS

`public/cheese-quest/index.html` is the minimum to verify the module loads:

```html
<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
		<title>Cheese Quest</title>
		<link rel="stylesheet" href="/cheese-quest/styles.css" />
	</head>
	<body>
		<main id="game-root"></main>
		<script type="module" src="/cheese-quest/src/main.js"></script>
	</body>
</html>
```

**Use absolute paths (`/cheese-quest/...`) for stylesheets, scripts, and asset references** — not relative paths like `styles.css` or `src/main.js`. Why: `serve` (and Netlify's default behavior) returns the directory's `index.html` for both `/cheese-quest` and `/cheese-quest/` with HTTP 200 (no redirect to add the trailing slash). With relative paths, visiting `/cheese-quest` (no slash) makes the browser resolve `src/main.js` against `/` → `/src/main.js` (404). Absolute paths sidestep the dependency on trailing slashes. The deploy mount point is always `/cheese-quest/`, so hardcoding it is fine.

`public/cheese-quest/styles.css`:

```css
html, body { margin: 0; padding: 0; background: #0a1a2a; color: #fff; font-family: system-ui, sans-serif; }
```

Real layout (canvas, HUD, gamepad) lands in Phase 2 / Phase 9.

## Migration of existing public/ files

`public/index.html` has no inline scripts — nothing to do.

`public/cheese-shop.html` (1496 lines) and `public/penguin-glide.html` (1162 lines) each have one large inline `<script>`. Once `eslint-plugin-html` is wired up, expect a wave of warnings. Approach:

1. Run `npm run lint` and triage the output.
2. Auto-fix the trivial ones with `npm run lint:fix`.
3. For everything else, prefer **adding a file-level `/* eslint-disable rule */` comment** at the top of the inline `<script>` block over a manual rewrite. We can revisit and clean up later; the goal of this phase is "lint runs clean," not "all existing code rewritten."
4. If a rule is genuinely too noisy across the repo (e.g., the existing files use a pattern that's not actually wrong), tune the rule severity in `eslint.config.js` rather than disabling per-file.

`tsc --checkJs` doesn't read HTML so the inline scripts aren't typechecked; no work there.

If at some point we want stricter coverage on `cheese-shop.html` / `penguin-glide.html`, extract the inline `<script>` to a sibling `.js` file (`cheese-shop.js`, `penguin-glide.js`). That's a separate task; **not required for this phase**.

## Deploy filtering

Site deploy stays `npx netlify deploy --prod --dir=public` (run locally per the repo README).

Because `package.json`, `node_modules/`, and `tests/` all live at the **repo root** (outside `public/`), `--dir=public` already excludes them. **No `.netlifyignore` needed for dev tooling.**

The only thing that *might* end up under `public/` and shouldn't be deployed is per-feature dev artifacts (e.g., a `.cache/` from some future tool). Add those to `.gitignore` and worry about deploy filtering only if it becomes a real problem.

## `.gitignore` updates

Repo-root `.gitignore` already exists. Append:

```
node_modules/
.vitest/
*.log
```

(Don't remove what's already there.)

## `README.md` updates

The repo README is currently 1–2 lines. Append a "Develop" section:

```md
## Develop

    npm install
    npm run dev          # http://localhost:3000

## Quality gates

    npm run lint
    npm run typecheck
    npm run test
    npm run check        # all three

Lint covers `public/**/*.{js,html}` (including inline `<script>` blocks via eslint-plugin-html). Typecheck covers `public/**/*.js` via JSDoc + `tsc --checkJs`. Tests live in `tests/` at the repo root and are not deployed.
```

## Out of scope for this phase

- Game logic (any of it — including for cheese-quest beyond the boot stub).
- Pre-commit hooks (Husky / lint-staged). Easy to add in a later phase if it becomes worth it.
- CI pipeline (GitHub Actions). Local `npm run check` is enough until the project has more than one contributor.
- Source maps / minification.
- Stylelint. Pomelopenguin CSS is small enough not to need it; revisit if `cheese-quest/styles.css` grows large or if we want consistency-with-geshido that strongly.
- Path aliases (`~/*`, `@/*` from geshido). Browser can't resolve these without a bundler; relative imports work fine.
- Extracting inline `<script>` blocks from existing HTML files.

## Definition of done

All must be true:

- [ ] `npm install` at the repo root completes with no errors.
- [ ] `npx playwright install chromium` completes (one-time per machine).
- [ ] `npm run dev` starts a server; visiting `http://localhost:3000/cheese-quest/` shows a blank page with the console log `cheese quest booted` and **no errors**. Visiting `http://localhost:3000/cheese-quest` (no trailing slash) does the same. Visiting `/`, `/cheese-shop.html`, `/penguin-glide.html` continues to work as before.
- [ ] `npm run lint` exits 0. Warnings are fatal (`--max-warnings 0`).
- [ ] `npm run typecheck` exits 0.
- [ ] `npm run test` exits 0 with the unit smoke test passing.
- [ ] `npm run test:e2e` exits 0 with both URL variants of the Playwright boot smoke passing.
- [ ] `npm run format` produces no diff after a clean run (i.e. all files are already formatted to the `.prettierrc` settings).
- [ ] `npm run check` exits 0 (runs lint + typecheck + test + test:e2e).
- [ ] A `netlify deploy` (preview, not `--prod`) shows that `node_modules/`, `tests/`, `package.json`, etc., are absent from the upload — by virtue of being outside `--dir=public`.
- [ ] Repo `README.md` documents the dev commands.
- [ ] `.gitignore` covers `node_modules/`, `.vitest/`, `*.log`.

When all checkboxes pass, Phase 2 can begin without any tooling friction.
