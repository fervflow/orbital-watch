# Orbital Watch

**Live satellite tracking, pass prediction and orbital risk awareness — built entirely on free tiers.**

Orbital Watch is a mission-control style dashboard that ingests real public orbital data, propagates it in your browser, predicts when satellites pass over a geofence, surfaces real close-approach screening and space-weather risk, and delivers Telegram alerts even after you close the tab.

> Academic project. Not for navigation, flight safety or operational collision avoidance. See [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md).
>
> **Documentation:** [Full rationale](docs/solution-rationale.pdf) · [Short version (2 pages)](docs/short-version.pdf) · [Astronomy & terminology primer](docs/astronomy-primer.pdf) · [Business rules](docs/BUSINESS_RULES.md)
>
> The full rationale explains how every part maps to the brief and why each tool/API was chosen. The primer assumes no astronomy background and translates every term used by the app and the APIs.

![Orbital Watch](docs/screenshot.png)

## Why this architecture

The hard constraint is Cloudflare Workers' **10 ms of CPU per invocation** on the free plan. Streaming positions from the server would blow it instantly.

So the design is: **ship the orbit, not the positions.** A ~30 KB gzipped payload contains orbital elements for the whole curated catalog. The browser runs SGP4 at interactive rates and derives everything else — ground tracks, footprints and passes — locally. The server only caches, aggregates and notifies.

```
Browser (free)                          Worker (free tier)                 Upstream
┌──────────────────────────┐           ┌────────────────────────┐         ┌─────────────┐
│ globe.gl + custom swarm  │           │ GET /api/catalog       │         │ CelesTrak   │
│ SGP4 in 2 Web Workers    │◄──30 KB───│  ← KV (6 h refresh)    │◄──6 h────│ GP (OMM)    │
│ pass planner · footprint │           │ GET /api/conjunctions  │         │             │
│ pass planner · footprint │◄─cache────│  ← KV per object       │◄─12 h────│ SOCRATES    │
└──────────────────────────┘           │ cron */15  notifier    │         │             │
                                       │  → D1 → Telegram       │◄─15 m────│ SWPC Kp/R/S │
                                       └────────────────────────┘         └─────────────┘
```

**Planner/notifier split.** The browser computes the 12-hour pass schedule (it has the CPU) and publishes it to D1. A 15-minute cron only delivers what is due. That is how closed-tab alerts stay inside the free tier.

## Stack

| Layer | Choice |
|---|---|
| UI | Vue 3.5, Vite 8, TypeScript 5.9 |
| Styling | Tailwind CSS v4, custom design tokens, Inter + JetBrains Mono |
| Components | shadcn-vue-compatible kit (`components.json`, cva, reka-ui, lucide) |
| 3D | globe.gl + three.js, custom GPU point cloud |
| Orbital math | satellite.js 7 (`json2satrec`, OMM native) |
| Backend | Cloudflare Workers + static assets, KV, D1, Cron Triggers |
| Alerts | Telegram Bot API |
| i18n | ~60-line typed translator (ES default, EN) |
| Tests | Vitest |

## Features

- **Live catalog** — 481 curated objects (crewed stations, payloads, navigation, weather, science, GEO, debris), refreshed from CelesTrak every 6 hours (checked hourly) with carry-forward on rate limits.
- **3D orbital view** — real positions, orbit path, ground track, visible footprint, antimeridian-safe geofence, hover tooltips, click-to-select.
- **Pass planner** — pick a zone on the globe or type coordinates; get every pass in the next 12 hours with rise/peak/set, max elevation, azimuth and duration. One-click presets cover Potosí (default), Sucre, Oruro, Cochabamba, La Paz and Santa Cruz. Click a pass to jump the simulation clock to it.
- **UTC and local time** — the mission clock shows UTC plus the browser-local time and its UTC offset, so pass times are easy to relate to local life.
- **Day and night textures** — switch between the NASA day map and the night-lights view from the globe or Settings.
- **Pausable alerts** — stop the browser schedule from Settings, or pause all automatic Telegram sends with `TELEGRAM_NOTIFICATIONS_ENABLED=false` at deploy time.
- **Risk panel** — NOAA Kp gauge and 7-day series, R/S/G scales, SWPC alerts, and **real SOCRATES close-approach screening** (< 5 km / 7 days) for the selected object.
![Risk panel](docs/screenshot-risk.png)

- **Alerts that survive a closed tab** — browser-computed schedule → D1 → cron → Telegram, deduplicated by event.
- **Kessler scenario** — inject 600 fragments and watch the cloud shear over time (clearly labelled as illustrative).
- **Time scrubber** — replay ±1 h…+12 h and watch the whole system recompute.
- **Bilingual ES/EN**, responsive down to 390 px, keyboard/focus friendly.

## Quick start

Requirements: Node 22.12+ and pnpm 12+.

```bash
pnpm install
pnpm seed                 # builds worker/seed.json from live CelesTrak data
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `wrangler dev` on `:8787`, which serves the Worker, KV and D1 locally.

> `pnpm seed` is only needed on a fresh clone or when you want a fresher cold-start catalog. The generated `worker/seed.json` is committed so a fresh clone boots without network access to CelesTrak.

### Useful scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Vite + Worker concurrently |
| `pnpm dev:web` / `pnpm dev:worker` | Run one side |
| `pnpm build` | Type-check and build the SPA |
| `pnpm check` | `vue-tsc` (app) + `tsc` (worker) |
| `pnpm test` | Orbital, pass, parser and cloud unit tests |
| `pnpm seed` | Rebuild `worker/seed.json` |
| `pnpm db:migrate:local` | Apply D1 migrations locally |
| `pnpm deploy` | Build and deploy to Cloudflare |

## Deploy to Cloudflare (free plan)

> **Full runbook:** [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) covers the KV/D1 bindings, remote
> migrations, secrets, Telegram setup, verification commands, troubleshooting and the current
> free-tier limits. The summary below is only a quick reference.

```bash
wrangler login

# 1. Create the two bindings
wrangler kv namespace create ORBIT
wrangler d1 create orbital-watch
```

Copy the printed ids into `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "ORBIT"
id = "<KV_ID>"

[[d1_databases]]
binding = "DB"
database_name = "orbital-watch"
database_id = "<D1_ID>"
```

Then:

```bash
pnpm db:migrate          # remote migrations
pnpm deploy              # first deploy creates the Worker
wrangler secret put ADMIN_TOKEN
```

The free `*.workers.dev` subdomain is enough. No custom domain required.

### Telegram alerts (optional but recommended)

1. In Telegram, talk to **@BotFather** → `/newbot` → copy the token.
2. `wrangler secret put TELEGRAM_BOT_TOKEN`
3. Put the bot's username (without `@`) in `wrangler.toml` → `TELEGRAM_BOT_USERNAME`, then redeploy.
4. Open the deployed app → **Settings → Telegram → Detect chat** (send `/start` to the bot first).
5. **Send test** to confirm.

Optional fallback used for space-weather alerts (`wrangler secret put TELEGRAM_CHAT_ID`). Pass alerts go to the chat linked in Settings, so link it there too.

If the bot is not configured the UI degrades gracefully: alerts still appear in the in-app feed, and the Telegram section explains what is missing.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | secret | Bot API token |
| `TELEGRAM_CHAT_ID` | secret | Optional global fallback chat |
| `TELEGRAM_BOT_USERNAME` | `wrangler.toml` var | Shown in settings |
| `ADMIN_TOKEN` | secret | Protects `POST /api/admin/refresh` |
| `SOCRATES_STARS` | `wrangler.toml` var | NORAD ids kept warm in cache by cron |

Force a catalog refresh in production:

```bash
curl -X POST https://<worker>.workers.dev/api/admin/refresh \
  -H "x-admin-token: $ADMIN_TOKEN"
```

Trigger the cron locally:

```bash
curl http://localhost:8787/cdn-cgi/local/scheduled
```

## API

| Route | Description |
|---|---|
| `GET /api/health` | Version, D1 status, catalog age |
| `GET /api/config` | App name, Telegram status, sources, limits |
| `GET /api/catalog` | Curated catalog + staleness (edge + KV cached) |
| `GET /api/spaceweather` | Normalized Kp, scales, alerts |
| `GET /api/conjunctions?catnr=25544` | SOCRATES report for one object |
| `GET /api/alerts?limit=50` | Alert feed |
| `POST /api/watch` | Upsert zone + schedule passes |
| `DELETE /api/watch/:id` | Remove zone and its pending alerts |
| `POST /api/telegram/detect` | Chats that recently messaged the bot |
| `POST /api/telegram/test` | Send a test message |
| `POST /api/admin/refresh` | Refresh catalog/weather (token) |

## Project structure

```
shared/              domain types, SGP4 helpers, passes, SOCRATES parser,
                     SWPC parser, catalog builder, Kessler model
worker/              Worker entry, router, cron, D1 helpers, Telegram
  lib/               catalog, socrates, spaceweather, validation, http
  seed.json          generated cold-start catalog
src/
  components/        TopBar, GlobeView, CatalogPanel, TrackPanel, PassesPanel,
                     RiskPanel, AlertsPanel, SettingsDialog, KesslerPanel, ui/
  composables/       app state, catalog, simulation, worker RPC, passes,
                     notifier, alerts, space weather, conjunctions
  workers/           orbit.worker.ts (SGP4 tick, passes, Kessler)
  locales/           es.ts / en.ts
  lib/               api client, i18n, formatting, palette
migrations/          D1 schema
scripts/seed.ts      catalog seed generator
tests/               vitest suites with real ISS elements and HTML fixtures
docs/                business rules + screenshots
```

## Testing

```bash
pnpm test
```

The suite covers:

- Great-circle geometry and geofences.
- ISS propagation sanity (altitude, speed, radius, shadow).
- Pass prediction against an observer placed directly under the ISS (culmination > 85°).
- CelesTrak CSV parsing (quoted commas, invalid rows, deterministic sampling).
- SOCRATES HTML parsing (paired rows, entities, TCA/range/probability).
- Kessler cloud determinism and spread.

## Data sources & attribution

- **Orbital elements:** [CelesTrak](https://celestrak.org) GP data, derived from US Space Force tracking. Public, no key. Respect their [usage policy](https://celestrak.org/usage-policy.php) — this project fetches small curated groups every 6 hours and caches everything at the edge.
- **Conjunctions:** CelesTrak **SOCRATES Plus**, public screening (< 5 km / 7 days). Not an operational CDM.
- **Space weather:** [NOAA SWPC](https://services.swpc.noaa.gov), public domain.
- **Globe imagery:** NASA Blue Marble, public domain.

NASA does **not** provide a live satellite-tracking API (`api.nasa.gov` covers APOD, asteroids, imagery and Mars weather). The SpaceX API is unofficial and was returning HTTP 522 during development, so it is not used.

## Known limitations

- Element age drives accuracy: typically 1–3 km/day in LEO. The UI shows TLE age on every object.
- SOCRATES lags up to ~14 hours and only screens objects in its catalog.
- No manoeuvres, attitude, covariance or drag model beyond SGP4/BSTAR.
- The Kessler mode is a linearised visualisation, not a fragmentation model.
- The catalog is a curated sample, not the full ~40 000-object catalog.
- Closed-tab alerts require the zone to have been scheduled from the browser at least once.

## Documentation

| Document | What it is |
|---|---|
| [Full rationale](docs/solution-rationale.pdf) · [HTML](docs/solution-rationale.html) | 21-page technical memory: problem decomposition, traceability, architecture, tool-by-tool decisions, flows, evidence, limits and costs. |
| [Short version](docs/short-version.pdf) · [HTML](docs/short-version.html) | The same project on 2 pages: four capabilities, the 10 ms constraint, tool table and a 60-second demo script. |
| [Astronomy & terminology primer](docs/astronomy-primer.pdf) · [HTML](docs/astronomy-primer.html) | No astronomy background needed: orbits, TLE/OMM, passes, conjunctions, space weather, annotated screenshots and a dictionary of API fields. |
| [Presentation (10 slides)](docs/orbital-watch-presentacion.pdf) · [PPTX](docs/orbital-watch-presentacion.pptx) | Short academic deck in Bolivian Spanish, with speaker notes: problem, solution, data, architecture, passes, alerts, risk, limits and close. |
| [Deployment and Telegram setup](docs/DEPLOYMENT.md) | Copy/paste runbook: Cloudflare bindings, remote D1 migrations, secrets, bot setup, verification, troubleshooting and current free-tier limits. |
| [Business rules](docs/BUSINESS_RULES.md) | Source of truth: numbered rules, thresholds, data model, API contract and acceptance criteria. |
| [Architecture](docs/ARCHITECTURE.md) | Technical reference: layers, flows, data sources, schema, algorithms, ADRs and failure modes. |
| [Project status](docs/PROJECT_STATUS.md) | What is done, what is pending, known issues, risk register and the deploy runbook. |
| [AGENTS.md](AGENTS.md) | Working contract for agents/contributors: invariants, repo map, commands, recipes and known pitfalls. |

## Screens

| Mobile | Orbital risk |
|---|---|
| ![Mobile](docs/screenshot-mobile.png) | ![Risk](docs/screenshot-risk.png) |

Full requirements, thresholds and acceptance criteria live in [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md).

## For contributors and agents

Start with [AGENTS.md](AGENTS.md). It is the working contract: non-negotiable invariants (10 ms CPU, planner/notifier split, OMM, CelesTrak cadence), the repo map, commands, change recipes and the pitfalls already hit. Then read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it works and [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) for what is left to do and the deploy runbook.

## License

Academic coursework. Third-party data remains subject to its providers' terms.
