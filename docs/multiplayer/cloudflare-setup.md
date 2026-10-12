# Cloudflare setup runbook

Everything to stand up the multiplayer server side. Follow top to bottom once;
after that only §7 (deploy) and §8 (observe) recur.

Design context: [plan.md](plan.md).

Commands assume repo root. Wrangler is the Cloudflare CLI; we add it as a
devDependency rather than installing globally, so CI and local agree.

> **You do not need any of this to start building.** `npx wrangler dev` runs the
> real Workers runtime locally — SQLite-backed Durable Objects, hibernation
> WebSockets, storage, alarms — with no login and no account. Verified, not
> assumed. Everything through the racing game can be built and tested that way;
> this runbook is the ~10-minute step before the first real deploy. See
> [plan.md §9½](plan.md#9-what-actually-needs-a-cloudflare-account).

## 1. Account

1. Sign up / sign in at <https://dash.cloudflare.com>. A personal account is
   fine; no domain needs to be added yet.
2. You do **not** need to put the Account ID in `server/wrangler.jsonc`.
   `wrangler login` ties the CLI to your account, and wrangler uses it. Only
   add `"account_id"` if your login can see more than one Cloudflare account
   (wrangler then prompts, and fails in non-interactive runs), or for CI, where
   `CLOUDFLARE_ACCOUNT_ID` does the same job without a commit. It's not a
   secret either way. The ID is under Dashboard → Workers & Pages, right
   sidebar.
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

`server/wrangler.jsonc` is already in the repo and needs no edits for a first
deploy. `npx wrangler deploy --config server/wrangler.jsonc --dry-run` validates
it without an account. For reference:

```jsonc
{
	"$schema": "node_modules/wrangler/config-schema.json",
	"name": "pomelo-play",
	"main": "src/worker.js",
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

`wrangler dev` runs the real Workers runtime (workerd) on your machine,
including a local Durable Object with real SQLite storage — **no login, no
account, no network**. Confirmed working: `ctx.acceptWebSocket` with tags,
`serializeAttachment`/`deserializeAttachment` round-tripping slot identity,
multi-client broadcast, storage persisting across requests, and
`setWebSocketAutoResponse('p' → 'o')` answering the keepalive without the app's
`webSocketMessage` handler running at all.

What local dev can't tell you is how eviction *times out* in production, so
treat "survives a forced wake" as the local bar and re-check wake behavior after
the first real deploy.

Harmless noise on startup: wrangler logs an `Unable to fetch the Request.cf
object` warning when it can't reach the network for a placeholder geo object. It
does not affect anything.

Playwright picks both up: `playwright.config.js`'s `webServer` accepts an array,
so add the wrangler entry beside the existing `npm run dev` one. That's what
makes two-real-clients-one-real-room e2e tests possible in CI.

`npm run dev:server:node` runs the same core over plain `ws` — useful when you
want a debugger, plain stack traces, or to prove the core really is
transport-agnostic.

## 5. Domain

**`pomelopenguin.com` DNS is on Netlify, and it stays there.** Nothing in this
project requires moving it. Ship on `workers.dev`; if the URL ever bothers you,
delegate one subdomain — don't move the zone.

**(a) `workers.dev` subdomain — the plan. No DNS changes.**
On first deploy, Cloudflare asks you to register a workers.dev subdomain (e.g.
`pomelopenguin`). The server is then at
`wss://pomelo-play.pomelopenguin.workers.dev`. Games hardcode that origin in
their `net/config.js`. Cross-origin from `*.pomelopenguin.com` is fine —
WebSocket upgrades aren't CORS-gated, and our own `Origin` allowlist is the
control. Functionally there is no difference from a custom domain.

The one real downside: `*.workers.dev` is shared hosting, so it turns up on some
DNS blocklists and school/corporate filters. For friends on cellular that's a
low risk, but it's the argument that would eventually justify (b) or (c).

**(b) Delegate `play.pomelopenguin.com` to Cloudflare — subdomain only.**
Worker custom domains only work for zones Cloudflare hosts as DNS, but that zone
can be the *subdomain itself*. Cloudflare's subdomain setup lets you add
`play.pomelopenguin.com` as its own zone (full setup, available on the Free
plan), then activate it by delegating with NS records from the parent:

1. Cloudflare → Add a domain → `play.pomelopenguin.com`. It's assigned its own
   pair of nameservers, different from the parent's.
2. Netlify DNS for `pomelopenguin.com` → add two `NS` records for the `play`
   host pointing at those Cloudflare nameservers. (Netlify DNS supports `NS`
   records; this is ordinary delegation, and the parent being off-Cloudflare
   doesn't matter.)
3. Once the zone activates, Workers & Pages → the Worker → Settings → Domains &
   Routes → Add custom domain → `play.pomelopenguin.com`.

Apex, `www`, and all ten existing app subdomains keep resolving through Netlify
DNS, untouched. Blast radius is one hostname that doesn't exist yet.

**(c) A separate cheap domain parked on Cloudflare.** Register something like
`pomeloplay.com` (~$10/yr), add it to Cloudflare as a normal full zone, point it
at the Worker. Zero interaction with the existing zone. Worth it only if you
want a short, memorable server domain for its own sake.

**What we are NOT doing: moving `pomelopenguin.com` to Cloudflare.** That would
mean importing every record, verifying all ten Netlify sites survived the
import, and switching nameservers at the registrar — putting every working site
behind a new DNS provider to gain a nicer hostname for one WebSocket endpoint.
There's no hosting or performance upside either; the sites stay on Netlify
regardless. If it ever happens, it should be its own deliberate change with its
own rollback plan, not a step inside this project.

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

- [ ] Cloudflare account (Account ID only needed with multiple accounts or CI)
- [ ] `npx wrangler login` and `whoami` OK
- [x] `server/wrangler.jsonc` with `new_sqlite_classes: ["GameRoom"]` (in the repo)
- [ ] `npm run dev:server` serves `/health` locally
- [ ] First `npm run deploy:server`; workers.dev subdomain registered
- [ ] `/health` reachable over `https://` from a phone on cellular
- [ ] `wrangler tail` shows a real connect/disconnect
- [ ] CI secret `CLOUDFLARE_API_TOKEN` set (only if CI should deploy)
