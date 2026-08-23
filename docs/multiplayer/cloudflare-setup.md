# Cloudflare setup runbook

Everything to stand up the multiplayer server side. Follow top to bottom once;
after that only §7 (deploy) and §8 (observe) recur.

Design context: [plan.md](plan.md).

Commands assume repo root. Wrangler is the Cloudflare CLI; we add it as a
devDependency rather than installing globally, so CI and local agree.

## 1. Account

1. Sign up / sign in at <https://dash.cloudflare.com>. A personal account is
   fine; no domain needs to be added yet.
2. Note the **Account ID** — Dashboard → Workers & Pages → right sidebar. It
   goes in `server/wrangler.jsonc` as `account_id` (not a secret, safe to
   commit).
3. **Plan: stay on Free to start.** Durable Objects are available on the Workers
   Free plan when the class uses the **SQLite storage backend** (which is what
   we use, and what Cloudflare recommends for new classes anyway). See
   [plan.md §8](plan.md#8-cost-model) for why free is enough — short version:
   incoming WebSocket messages are billed at a 20:1 ratio, so 100k requests/day
   ≈ 2M game messages/day. Upgrade to Workers Paid ($5/mo) only when you want a
   custom domain or headroom.

## 2. Local CLI

```sh
npm i -D wrangler @cloudflare/workers-types
npx wrangler login          # opens a browser, writes ~/.wrangler config
npx wrangler whoami         # confirms the account
```

For CI or unattended deploys, create an API token instead of using the browser
login: Dashboard → My Profile → API Tokens → Create Token → **Edit Cloudflare
Workers** template. Export it as `CLOUDFLARE_API_TOKEN` (plus
`CLOUDFLARE_ACCOUNT_ID`). Put it in GitHub Actions secrets, never in the repo.

## 3. Worker + Durable Object config

`server/wrangler.jsonc`:

```jsonc
{
	"$schema": "node_modules/wrangler/config-schema.json",
	"name": "pomelo-play",
	"main": "src/worker.js",
	"account_id": "<your account id>",
	"compatibility_date": "2026-08-01",
	"observability": { "enabled": true },
	"durable_objects": {
		"bindings": [{ "name": "ROOMS", "class_name": "GameRoom" }]
	},
	"migrations": [
		{
			"tag": "v1",
			// SQLite backend — required for DOs on the Free plan, and the
			// recommended default for new classes. Do NOT use new_classes.
			"new_sqlite_classes": ["GameRoom"]
		}
	],
	"vars": {
		"ALLOWED_ORIGINS": "https://*.pomelopenguin.com,http://localhost:3000"
	}
}
```

Notes:

- `migrations` is append-only and the `tag` must be unique per change. Renaming
  or deleting the class later needs a **new** migration entry, not an edit to
  `v1`.
- Getting `new_classes` vs `new_sqlite_classes` wrong on the first deploy is
  awkward to undo — the storage backend is fixed at class creation. Use
  `new_sqlite_classes`.
- `observability.enabled` turns on Workers Logs, which is what makes debugging a
  live room bearable.

## 4. Local development

```sh
npm run dev:server        # wrangler dev --local  → http://localhost:8787
npm run dev               # the static site       → http://localhost:3000
```

`wrangler dev --local` runs the real Workers runtime (workerd) on your machine,
including a local Durable Object with real SQLite storage — no network, no
account usage. Hibernation *is* simulated locally, so hibernate/wake bugs show
up here rather than in production.

Playwright picks both up: `playwright.config.js`'s `webServer` accepts an array,
so add the wrangler entry beside the existing `npm run dev` one. That's what
makes two-real-clients-one-real-room e2e tests possible in CI.

`npm run dev:server:node` runs the same core over plain `ws` — useful when you
want a debugger, plain stack traces, or to prove the core really is
transport-agnostic.

## 5. Domain

Two options; **start with (a)**.

**(a) `workers.dev` subdomain — no DNS changes, works today.**
On first deploy, Cloudflare asks you to register a workers.dev subdomain (e.g.
`pomelopenguin`). The server is then at
`wss://pomelo-play.pomelopenguin.workers.dev`. Games hardcode that origin in
their `net/config.js`. Cross-origin from `*.pomelopenguin.com` is fine —
WebSockets aren't CORS-gated; our own `Origin` allowlist is the control.

**(b) `play.pomelopenguin.com` — requires the zone on Cloudflare.**
Worker custom domains only work for zones Cloudflare hosts as DNS. Check where
the zone is first:

```sh
dig NS pomelopenguin.com +short
```

- Already `*.ns.cloudflare.com` → just add the custom domain: Dashboard →
  Workers & Pages → your Worker → Settings → Domains & Routes → Add custom
  domain → `play.pomelopenguin.com`. Cloudflare creates the DNS record and cert.
- Anything else (e.g. Netlify DNS) → you'd have to move the whole zone to
  Cloudflare: add the site in Cloudflare, let it import records, **verify the
  Netlify records for all ten existing sites came across**, then change
  nameservers at the registrar. Every `*.pomelopenguin.com` site would then
  resolve through Cloudflare. That's a real migration with real blast radius
  for something that's currently working fine.

Recommendation: ship on workers.dev. Revisit only if you want the nicer URL, and
do the zone move as its own deliberate change, not as a step inside this
project.

## 6. Secrets

There are none today — no auth, no third-party APIs, cheating out of scope. If
that changes:

```sh
npx wrangler secret put SOME_KEY --config server/wrangler.jsonc
```

Secrets are per-environment and never live in `wrangler.jsonc`.

## 7. Deploy

```sh
npm run deploy:server     # wrangler deploy --config server/wrangler.jsonc
```

Rules of thumb:

- **Deploy the server before the clients** whenever `protoVersion` changes, and
  keep the envelope backward-compatible for one version.
- **A deploy drops every open WebSocket.** Clients reconnect on their own and
  the DO's storage preserves room state, so an in-progress race survives as a
  ~1s hiccup — but don't deploy during a family game night.
- Rollback: `npx wrangler deployments list` then
  `npx wrangler rollback [<deployment-id>]`. Rolling back does **not** undo
  storage-schema changes, so treat stored-shape changes as forward-only and
  version the stored blobs.

## 8. Observe

```sh
npx wrangler tail --config server/wrangler.jsonc     # live logs
```

Dashboard → Workers & Pages → `pomelo-play` shows requests, errors, CPU time,
and (under Durable Objects) per-namespace request and storage usage. Watch the
**SQLite rows written/day** number early — it's the free plan's binding limit,
and a regression that starts writing per message will show up there long before
anything else breaks.

## 9. Guardrails to configure

The server code carries these; listed here because they're operational choices,
not just implementation details:

- **Origin allowlist** on upgrade (`ALLOWED_ORIGINS` var above). The only gate
  on a public WebSocket endpoint.
- **Server-generated join codes** from an unambiguous alphabet
  (`ABCDEFGHJKMNPQRSTUVWXYZ23456789` — no I/O/0/1/L). Clients never choose
  codes, so nobody can squat one.
- **Room caps**: 8 connections/room, message size caps per kind, ~50 msg/s
  sustained per connection.
- **Room creation rate limit** per IP, so a scraper can't fill the namespace.
- **Idle GC alarm**: delete all room storage after ~30 min idle.

## 10. Checklist

- [ ] Cloudflare account, Account ID noted
- [ ] `npx wrangler login` and `whoami` OK
- [ ] `server/wrangler.jsonc` with `new_sqlite_classes: ["GameRoom"]`
- [ ] `npm run dev:server` serves `/health` locally
- [ ] First `npm run deploy:server`; workers.dev subdomain registered
- [ ] `/health` reachable over `https://` from a phone on cellular
- [ ] `wrangler tail` shows a real connect/disconnect
- [ ] CI secret `CLOUDFLARE_API_TOKEN` set (only if CI should deploy)
