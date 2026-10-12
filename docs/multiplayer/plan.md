# Multiplayer engine — plan

A game-agnostic relay/sequencer on Cloudflare Durable Objects, plus a client SDK
that games consume, so each multiplayer game stays a static PWA deployed to its
own Netlify site exactly like every other app in this repo.

Companion doc: [Cloudflare setup runbook](cloudflare-setup.md) — the account /
wrangler / DNS steps, written to be followed once, top to bottom.

Design brief this is derived from: game-agnostic server, no host, no authority,
state partitioned by ownership, server-assigned total order for contested
events, seed-derived randomness, single-digit player counts, friends physically
together but on cellular, cheating out of scope, must serve both a racing game
and a card game with zero server changes.

## 1. What changes from the brief

The architecture holds up. Six things change once you put it against this repo
and against current Cloudflare pricing.

1. **The free plan is genuinely viable.** Cloudflare applies a **20:1 ratio to
   incoming WebSocket messages** for billing, and doesn't bill outgoing messages
   or protocol pings at all. The free plan's 100,000 requests/day therefore
   absorbs ~2M inbound game messages/day. The binding free-plan limit is
   **100,000 SQLite rows written/day**, which only matters if we write to
   storage per message — so don't (see §5.4). Full numbers in §8.
2. **No msgpack.** A fixed 16-byte binary header plus an opaque payload gives us
   everything the envelope needs, costs zero dependencies, and keeps the
   "no bundler" rule intact. Games encode their own payloads with a small
   quantization helper.
3. **No `partysocket`.** Its value is reconnect + buffering, which is ~150 lines
   we want to own anyway (we need custom rejoin semantics: hard-snap to
   keyframe, never replay the gap). Vendoring an npm package into a
   no-bundler client is more friction than writing it.
4. **The SDK is copied into each game, not shared at runtime.** Every app under
   `public/` deploys to its own Netlify site from its own directory. A shared
   `public/net/` would break that. Source of truth lives at
   `packages/netplay/`; `scripts/sync-netplay.js` copies it into
   `public/<app>/src/net/` (checked in, with a generated-file banner), and
   `--check` mode fails CI on drift. This mirrors the existing vendored
   `matter.min.js` precedent in hamster-islands.
5. **`buildId` already exists.** `scripts/prepare-sw.js` computes a sha256 of
   exactly the bytes shipped to `dist/<app>` and stamps it into `sw.js` as
   `VERSION`. That *is* the buildId. Reuse it; emit a `version.json` alongside.
   Two traps to avoid, detailed in §7.
6. **Ping/pong splits in two.** `setWebSocketAutoResponse` answers a keepalive
   without waking a hibernated DO, but it's a *fixed string* payload, so it
   can't carry a server tick. So: **text frames are keepalive, binary frames are
   the protocol.** Clock sync uses a real binary ping, and only realtime rooms
   send it.

Everything else in the brief — three state categories, no authority,
never-wait-for-anybody, strict buildId equality, DO-per-room — carries over
unchanged.

## 2. Where the code lives

```
packages/netplay/            # source of truth, not deployed directly
  src/
    protocol.js              # envelope encode/decode      (client + server)
    codes.js                 # join-code alphabet + validation (client + server)
    rng.js                   # seeded RNG (splitmix32)     (client + server)
    core.js                  # handleMessage(conn, bytes, ctx) — transport-agnostic
    pack.js                  # payload helpers: quantized floats, varints (client)
    client.js                # NetClient: connect, reconnect, heartbeat, clock  (client)
    owned.js                 # interpolation/extrapolation buffers  (client)
    events.js                # optimistic contested events + rollback (client)
    index.js                 # the surface a game imports
  README.md                  # the game-facing contract

server/                      # Cloudflare Worker + DO. Never enters public/.
  wrangler.jsonc
  tsconfig.json              # workers-types, isolated from the browser typecheck
  src/
    worker.js                # routing + WS upgrade + Origin allowlist
    room.js                  # GameRoom Durable Object (hibernation adapter)
  dev/
    node-server.js           # `ws` adapter — local dev + platform escape hatch

public/<game>/src/net/       # generated copy of the client half of netplay
scripts/sync-netplay.js      # copy + `--check` drift gate
tests/netplay/*.test.js      # vitest over protocol/core/client — no network
tests/e2e/net-lab/*.spec.js  # two browser contexts, one room, real sockets
```

`server/` and `packages/` sit at the repo root, so they're excluded from the
Netlify upload for free — deploys are `--dir=dist/<app>`.

**Typecheck split.** `@cloudflare/workers-types` and the DOM lib define
conflicting globals (`fetch`, `Response`, `WebSocket`), so they can't share one
project. Root `jsconfig.json` gets `packages/netplay/**/*.js` added to `include`
and `server/**` added to `exclude`; a new `server/tsconfig.json` sets
`lib: ["ES2022"]`, `types: ["@cloudflare/workers-types"]` and covers
`server/**` plus the shared netplay modules. `npm run typecheck` runs both.
The shared modules (`protocol`, `codes`, `rng`, `core`) must therefore be
written to type-check under *both* — pure ES2022, no DOM types, no Node types.

**New scripts:**

```
dev:server        wrangler dev --local (port 8787)
dev:server:node   node server/dev/node-server.js (port 8788)
net:sync          node scripts/sync-netplay.js
net:check         node scripts/sync-netplay.js --check
typecheck:server  tsc --noEmit -p server/tsconfig.json
deploy:server     wrangler deploy --config server/wrangler.jsonc
```

`npm run check` gains `net:check` and `typecheck:server`.

## 3. Wire protocol

**Framing.** Binary frames only for the protocol. Text frames are reserved for
the hibernation-friendly keepalive (`"p"` → `"o"`, answered by
`setWebSocketAutoResponse` without waking the DO).

**Envelope.** Fixed 16-byte little-endian header, then opaque payload:

| offset | size | field           | notes                                            |
| ------ | ---- | --------------- | ------------------------------------------------ |
| 0      | u8   | `kind`          | see table below                                  |
| 1      | u8   | `slot`          | 0–7 player slot; 255 = server                    |
| 2      | u8   | `protoVersion`  | bumped only on envelope changes                  |
| 3      | u8   | `flags`         | bit0 = reliable-ish (don't latest-drop)          |
| 4      | u32  | `seq`           | per-sender, monotonic                            |
| 8      | u32  | `serverTick`    | ms since room epoch; stamped by the server        |
| 12     | u32  | `order`         | global sequence, `event` kinds only; else 0      |

| kind | name       | direction | payload                                    |
| ---- | ---------- | --------- | ------------------------------------------ |
| 1    | `hello`    | c→s       | JSON: `{gameId, buildId, protoVersion, token?, name}` |
| 2    | `welcome`  | s→c       | JSON: `{slot, seed, epoch, mode, players[], token}`   |
| 3    | `presence` | s→c       | JSON: `{slot, state: 'join'\|'leave'\|'gone', name}`  |
| 4    | `input`    | c→s→c     | opaque, latest-drop eligible               |
| 5    | `snapshot` | c→s→c     | opaque owned-state, latest-drop per slot   |
| 6    | `event`    | c→s→c     | opaque contested event; server stamps `order` |
| 7    | `keyframe` | c→s       | opaque full state, cached, ≤64 KiB         |
| 8    | `resume`   | s→c       | JSON header + keyframe blob + event tail   |
| 9    | `ping`     | c→s       | u32 client time                            |
| 10   | `pong`     | s→c       | echoes client time + `serverTick`          |
| 11   | `control`  | both      | JSON: lobby/start/results lifecycle        |
| 12   | `error`    | s→c       | JSON: `{code, expected?}`                  |

The server parses only the header and the JSON of kinds 1/11. Kinds 4–8 are
bytes it copies, caches, and forwards. **That's what makes "add a new game =
zero server changes" true**, and it's the invariant to defend in review.

**Caps** (rejected with `error`, connection kept): `input`/`event` ≤ 4 KiB,
`snapshot` ≤ 16 KiB, `keyframe` ≤ 64 KiB, ≥ 50 msg/s per connection sustained.

**Loss redundancy.** Clients pack the last 3 inputs per `input` frame; the
receiver dedupes on `seq`.

## 4. State model (unchanged from the brief, restated as the contract)

- **Owned** — one writer, broadcast, others interpolate ~120 ms behind,
  extrapolate to 300 ms, then freeze. Owner disconnect = frozen entity.
- **Seed-derived** — `seed` from `welcome` + `serverTick`; every client computes
  the same hazards/shuffle. Never broadcast. Uses `netplay/rng.js`, not
  `Math.random`, and games must avoid `Math.sin`-style engine-dependent math in
  any path determinism relies on.
- **Contested** — client emits `event` optimistically, server stamps `order`,
  first-in-order wins, losers roll back. A visible glitch on a lost race is the
  accepted cost.

Accepted limitation: owned-vs-owned physics has no single truth. Racing must use
soft, short collision responses — nudges, not lock-ups.

## 5. Server design

### 5.1 Routing (`worker.js`)

- `POST /rooms` → `{gameId, buildId, mode: 'realtime'|'turnbased'}`; the server
  generates the join code (never the client — stops squatting), picks an unused
  one, initializes the DO, returns `{code, seed}`.
- `GET /rooms/:code/ws` → upgrade, forwarded to
  `env.ROOMS.idFromName(gameId + ':' + code)`. Namespacing by `gameId` means
  code `KRT4` in the racer and in the card game are different rooms.
- `GET /health` → build stamp, for a smoke check.

`idFromName` auto-vivifies, so an unknown code silently creates an empty room.
The DO must therefore keep an `initialized` flag in storage and reject upgrades
to uninitialized rooms with `error:{code:'no_room'}`. This is easy to miss and
shows up as "typo'd code silently joins an empty ghost room".

`Origin` must be in an allowlist (`*.pomelopenguin.com`, plus localhost in dev).
WebSocket upgrades aren't CORS-protected, so this is the only gate.

### 5.2 Room lifecycle

`lobby → playing → results`. Room pins `{gameId, buildId}` at creation. A join
with a different `buildId` gets `error:{code:'version', expected}`; the client
runs `registration.update()`, reloads, and retries — the room code is in the
URL, so the retry is automatic. While in `lobby`, a *newer* joiner re-pins the
room and everyone else is told to reload. Frozen once `playing` starts. Strict
equality only, no ranges.

### 5.3 Hibernation

Use the raw DO hibernation API, no PartyKit:

- `ctx.acceptWebSocket(ws, ['slot:' + n, 'room'])`
- handlers `webSocketMessage(ws, msg)`, `webSocketClose(...)`, `webSocketError(...)`
- `ws.serializeAttachment({slot, playerId, token})` so identity survives
  eviction (**16 KiB attachment limit** — store the token, not the state)
- `ctx.getWebSockets()` to rebuild the connection map after a wake; the
  constructor re-runs, so in-memory state must be reconstructable from
  attachments + storage
- `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'o'))`
  for the keepalive (strings only — hence text-frame keepalive)

Policy: `realtime` rooms stay awake naturally (traffic keeps them warm); lobbies
and `turnbased` rooms are allowed to hibernate, having flushed seed/log/keyframe
to storage first. There is no server tick loop — that's precisely what makes
hibernation viable, and it's a rule to keep.

### 5.4 Storage budget (the real free-tier constraint)

Free plan gives **100,000 SQLite row writes/day**. Rules:

- The relay hot path does **zero** storage writes and **zero** `await`s. (A DO
  serializes on awaits inside the message handler — an await in the relay path
  quietly caps room throughput.)
- Owned-state cache lives in memory only.
- Flush to storage on: keyframe arrival, room-state transition, an alarm every
  ~10 s while dirty, and before hibernation-eligible idle. Ballpark: a 5-minute
  race writes ~40 rows, not ~40,000.
- Keep any single stored value ≤ 128 KiB; chunk keyframes above that.
- Bounded event log: keep events since the last keyframe, hard-capped at 256;
  overflow forces a keyframe request.

### 5.5 Alarms

One alarm serves three jobs: flush-if-dirty, expire the ~30 s reconnect grace
(then broadcast `presence: gone`), and delete all room storage after ~30 min
idle so we don't accumulate stored data.

### 5.6 Backpressure

Watch `ws.bufferedAmount` per connection. Above a threshold, drop
latest-only kinds (`input`, `snapshot`) for that socket rather than queueing;
never drop `event` or `control` (drop the connection instead if it stays
saturated). This is the "prefer jumpy over paused" principle at the socket
layer.

### 5.7 Node adapter

`server/dev/node-server.js` runs the same `packages/netplay/src/core.js` over
`ws`. It is the local dev server, the integration-test harness, and the
platform escape hatch if Cloudflare ever stops fitting. Keeping `core.js`
transport-agnostic is what makes the DO adapter thin enough to trust.

## 6. Client SDK

`NetClient` responsibilities, roughly in the order we build them:

- **Connect/reconnect** — heartbeat 1 s, declare dead at ~3 s, backoff from
  250 ms capped ~5 s, immediate reconnect on `visibilitychange` and `online`.
- **Clock sync** — from `pong` round-trips; a monotonic `serverNow()` with
  smoothed offset, never jumping backwards.
- **Rejoin** — hard-snap to the `resume` keyframe + event tail. Never replay the
  gap. After any gap > ~300 ms, remote entities teleport rather than smooth.
- **Owned buffers** (`owned.js`) — interpolate ~120 ms behind, extrapolate to
  300 ms, then freeze.
- **Prediction/reconciliation** — input ring buffer, smooth correction of the
  local entity, never a snap.
- **Contested events** (`events.js`) — apply optimistically, keep an undo, roll
  back when the server's `order` says another client won.
- **Presence as data** — the engine never pauses on a missing player. The game
  decides whether to coast the car or show "waiting for Sam".
- **Checkpoints** — the slot-0-lowest live client periodically produces a
  keyframe; determinism means any client's agrees.
- **Wake lock** during play; release on results.

The game contract stays deliberately small: a game gives the SDK a `gameId`, a
`mode`, encode/decode functions for its own owned state and events, and a
`step(state, inputs, dt)`. Everything else is the SDK's problem.

## 7. Versioning and buildId

Reuse `scripts/prepare-sw.js`. It already hashes exactly the bytes in
`dist/<app>`. Extend it to also write `dist/<app>/version.json`
(`{gameId, buildId, protoVersion}`) after hashing.

Two traps:

1. **`version.json` must be excluded from the hash and from `PRECACHE`** —
   otherwise it's chicken-and-egg, and it must be `no-store` anyway.
2. **`_headers` must be excluded from `PRECACHE`.** Netlify consumes `_headers`
   and `_redirects` as config and does *not* serve them. A precached `./_headers`
   404s, and one 404 fails the whole `cache.addAll()` — the service worker
   silently stops installing. Add both to prepare-sw's exclusion list at the
   same time as adding the per-app `_headers` file.

Per-app `public/<app>/_headers`:

```
/index.html
  Cache-Control: no-store
/version.json
  Cache-Control: no-store
/sw.js
  Cache-Control: no-store
```

Hashed/immutable asset headers can come later; nothing in this repo is
content-hashed at the filename level yet.

SW behavior: keep `skipWaiting`/`clients.claim`, but gate activation while the
page reports an active room — an SW swap mid-race would reload a player out of
the game.

Deploy order when `protoVersion` changes: **server first**, and keep the
envelope backward-compatible for one version.

## 8. Cost model

Cloudflare bills DO compute requests with a **20:1 ratio on incoming WebSocket
messages**; outgoing messages and protocol pings are free.

- Free: 100,000 requests/day, 13,000 GB-s/day, 5M SQLite rows read/day,
  **100,000 rows written/day**, 5 GB stored.
- Paid ($5/mo Workers plan): 1M requests + 400,000 GB-s/month included, then
  $0.15/M requests and $12.50/M GB-s.

Worked example — 4 players, 15 Hz input, 5-minute race:
`4 × 15 × 300 = 18,000` inbound messages → **900 billable requests**. Roughly
**110 races/day inside the free tier**, with storage writes (~40/race) nowhere
near the row limit. Hibernation means lobbies and turn-based rooms cost
essentially nothing while idle.

So: **start on the free plan.** Move to Workers Paid ($5/mo) when you want the
custom domain, longer sessions, or headroom — not for capacity.

Design consequence: **cadence is the cost lever.** 15–20 Hz inputs with
coalescing, not 60 Hz. At 60 Hz the same race is 4× the cost and, on cellular,
worse — more frames to lose and reorder.

## 9. Phases

Each phase is separately shippable and testable, in the style of
`docs/cheese-quest/phases/`.

| #  | Phase                     | Milestone                                                                 |
| -- | ------------------------- | ------------------------------------------------------------------------- |
| 0  | Decisions ✅              | DNS settled (§10.2), Cloudflare deferred to 7½. Game name still open        |
| 1  | Protocol + core ✅        | `packages/netplay`: protocol, codes, rng, core. Built                        |
| 2  | Node adapter ✅           | `npm run dev:server:node`; two clients over real sockets. Built              |
| 3  | DO adapter ✅            | `GameRoom` on hibernation sockets; `npm run test:do` drives it in workerd    |
| 4  | Client SDK ✅            | `NetClient`, clock, owned buffers, contested log, pack; `net:sync --check`   |
| 5  | `net-lab` harness ✅     | `public/net-lab/`; 8 Playwright specs drive two real browsers through a room |
| 6  | Versioning plumbing ✅   | `version.json`, `_headers`, prepare-sw exclusions, bounded reload, SW gating |
| 7  | The racing game ⬜        | First real product: own Netlify site, own icons/manifest/SW, tests, www card |
| 7½ | **Cloudflare account** ⬜ | The only step needing you: login, first deploy, register the workers.dev subdomain, paste the URL into `net/config.js` |
| 8  | Ops ⬜                    | `wrangler tail` runbook, CI gating for `test:do`, load sanity on real devices |

Phase 5 is the one to not skip. `net-lab` is where the ugly parts get found —
rejoin snapping, rollback flicker, clock drift — without also debugging a game.
It deploys to its own Netlify site, unlisted from the www landing page.

Phase 7 should be planned as its own phased doc once the engine is real, but
the shape: same-track racing, soft collisions, seed-derived hazards
(exercises seed-derived state), scattered powerups (exercises contested state),
finish order as a contested event.

Test coverage per phase follows the existing conventions: vitest for anything
pure (protocol round-trips, ordering, interpolation math, rollback), Playwright
for anything that needs two real clients. **No canvas pixel diffs** — read state
through `window.__game`, same as every other game here.

## 9½. What actually needs a Cloudflare account

Verified in this repo's container, not assumed: `npx wrangler dev` runs the real
Workers runtime (workerd) locally with **no login and no account** — a
SQLite-backed Durable Object, `ctx.acceptWebSocket` hibernation sockets, tags,
`serializeAttachment`/`deserializeAttachment`, multi-client broadcast, storage
that persists across requests, and `setWebSocketAutoResponse` answering a text
keepalive without waking the app handler. All of it worked unauthenticated.

So the account gates almost nothing. Split:

**Buildable and testable with no account (Phases 0–7):** the whole protocol and
client SDK, the Node adapter, the Durable Object itself, room lifecycle,
sequencing, storage and alarms, the `net-lab` harness, two-real-browser
Playwright tests, the versioning plumbing, and the racing game playable
multiplayer across two local browser windows. CI runs all of it — `wrangler dev`
needs no secret.

**Needs the account (Phase 7½, ~10 minutes):** `wrangler login`, the first
`wrangler deploy`, registering the workers.dev subdomain, and pasting the
resulting origin into each game's `net/config.js`.

**Only provable in production, whenever you get there:** real cellular latency,
jitter and NAT behavior between two phones; how eviction actually times out
under production hibernation rather than local simulation; the socket drop on
deploy; and the cost model in §8 against real metering.

Consequence for sequencing: don't front-load the account. Phase 0 is decisions
only. Build to a locally-playable racing game first, then spend ten minutes on
Cloudflare and ship it.

## 9¾. Corrections found while building phases 1–6

Four things in this plan turned out to be wrong or incomplete once the code
existed. All four are fixed in the implementation; recorded here so the plan
doesn't keep asserting them.

1. **`bufferedAmount` backpressure is not implementable on the Durable
   Object.** Cloudflare's Worker-side `WebSocket` does not expose
   `bufferedAmount` — there is nothing to measure. Its own overflow behaviour is
   to close the socket, which combined with reconnect-and-hard-snap is the
   better outcome anyway: a client whose downlink is dead enough to fill a
   buffer wants a fresh keyframe, not a slow drip of stale positions. The Node
   adapter keeps its check; the `latest` flag still marks which messages are
   safe to drop.

2. **The server had no way to notice a client that vanished.** The plan's
   heartbeat is client-side only, and because the keepalive is auto-responded it
   never reaches `webSocketMessage` — so a phone entering a tunnel left a socket
   that looked open, a slot that was never reclaimed, and a car nobody was
   driving. `getWebSocketAutoResponseTimestamp` exists for exactly this: it
   reports when a socket last had its keepalive answered without ever having
   woken the object. Both adapters now reap sockets silent for `LIVENESS_MS`
   (8s), checked on the alarm, which is why the alarm cadence dropped from 10s
   to 5s.

3. **The join-code "confusion repair" was unsound.** The plan assumed typed
   `O`/`I` could be mapped back to real characters, but the alphabet excludes
   O, 0, I, 1 and L by construction — there is nothing to map them *to*, and
   guessing risks joining a kid to a stranger's room. Normalization now
   upper-cases and strips separators only.

4. **A 60 msg/s rate cap was inside the honest range.** A 20 Hz game sends an
   input and a snapshot per frame — 40/s before pings, events and control
   traffic. Raised to 120.

Also worth recording: **`_headers` really is the trap §7 predicted.** Netlify
consumes it as configuration and never serves it, so a precached `./_headers`
404s and takes the whole `cache.addAll()` down with it. `prepare-sw.js` now
excludes it (along with `sw.js` and `version.json`) from both the hash and
`PRECACHE`, and `tests/netplay/prepare-sw.test.js` guards all of it.

### What exists now

```
packages/netplay/src/   protocol, codes, origin, rng, core (server) +
                        client, clock, owned, events, pack, index (browser)
server/src/             worker.js (routing, origin gate), room.js (GameRoom DO)
server/dev/             node-server.js — dev server, test harness, escape hatch
public/net-lab/         the harness: owned dot, seed-derived hazards, contested coins
scripts/sync-netplay.js copies the client half into each app's src/net/
scripts/smoke-do.js     15 checks against real workerd — `npm run test:do`
```

Test coverage: 544 vitest tests (144 of them netplay's), 8 Playwright specs
driving two real browsers through one room, and the workerd smoke. `npm run
check` gates lint, both typecheck projects, `net:check`, unit and e2e; the
Durable Object smoke stays separate because booting workerd costs ~15s.

## 10. Open questions

1. **Racing game name/identity.** Existing sites are all animal-led (penguin,
   chick, bronto, monkey, froggy, hamster, duck). Suggestions: Turbo Turtles,
   Gecko Karts, Bunny Buggies. Needs a name before Phase 7 to claim the Netlify
   site and subdomain.
2. ~~**Where does `pomelopenguin.com` DNS live?**~~ **Answered: Netlify, and it
   stays there.** We ship the server on `*.workers.dev` — functionally identical
   for our purposes, since WebSocket upgrades aren't CORS-gated. A
   `pomelopenguin.com` hostname for the server would need the whole zone moved to
   Cloudflare DNS — delegating just one subdomain is Enterprise-only, which an
   earlier version of this plan got wrong. A separate cheap domain on Cloudflare
   is the low-risk alternative. See [runbook §5](cloudflare-setup.md#5-domain).
3. **Free vs paid Cloudflare now.** Free covers the usage (§8). Paid is a $5/mo
   convenience buy for the custom domain and headroom.
4. **Does the card game actually happen?** The "zero server changes for a new
   game" claim is only *proved* by a second game with a different cadence.
   `net-lab` should run in `turnbased` mode too, so the claim is tested even if
   the card game never ships.
5. **Player identity.** Currently: server-assigned slots + a display name typed
   at join, reconnect token in `sessionStorage`. No accounts, no persistence
   across rooms. Confirm that's enough.

## 11. Notes on this repo, found while planning

- `.github/workflows/ci.yml` triggers on pushes to `master`, but the default
  branch is `main` — so today CI only effectively runs on pull requests. Worth
  fixing before the server lands, since server changes are the kind you want
  gated.
- `@types/node` is in `devDependencies` even though `CLAUDE.md` says not to add
  it. Not a problem for this work, but `@cloudflare/workers-types` must be
  confined to `server/tsconfig.json` — if it leaks into the browser typecheck
  the DOM globals go sideways.
- No app currently ships a `_headers` file, so Phase 6 introduces the pattern
  (and the prepare-sw exclusion) for all apps at once, not just multiplayer ones.
