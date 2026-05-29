# pomelopenguin.com

Pomelo Penguin Productions

## Develop

```
npm install
npx playwright install chromium    # one-time, for browser smoke tests
npm run dev                        # http://localhost:3000
```

`serve` exposes everything in `public/`. The cheese-quest game is at `/cheese-quest/`.

## Quality gates

```
npm run lint         # eslint over public/**/*.{js,html} and tests/
npm run typecheck    # tsc --checkJs over public/**/*.js
npm run test         # vitest unit tests
npm run test:e2e     # playwright browser smokes (auto-starts dev server)
npm run format       # prettier --write
npm run check        # lint + typecheck + test + test:e2e
```

Lint covers `public/**/*.{js,html}` (including inline `<script>` blocks via `eslint-plugin-html`) plus `tests/**/*.js`. Typecheck covers `public/**/*.js` via JSDoc + `tsc --checkJs`. Vitest unit tests live in `tests/*.test.js`. Playwright e2e specs live in `tests/e2e/*.spec.js`. None of these are deployed.

## Deploy

```
npx netlify deploy --prod --dir=public
```

Dev tooling lives at the repo root (outside `public/`), so `node_modules/`, `tests/`, and configs are excluded from the deploy automatically.
