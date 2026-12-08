# AGENTS.md — Orbital Watch

**Read this before changing anything.** It is the working contract for any agent or developer joining the project.

## Read order

1. **This file** — invariants, map, commands, pitfalls.
2. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the system works (flows, data model, algorithms).
3. [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) — what is done, what is pending, deploy runbook.
4. [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — **source of truth** for rules, thresholds and acceptance criteria. If code and rules disagree, the rules win and the code gets fixed.
5. [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — verified runbook for Cloudflare bindings, remote migrations, secrets, Telegram and post-deploy checks.

Long-form context (for humans, not for grepping): `docs/solution-rationale.pdf` (21 pages), `docs/astronomy-primer.pdf` (13 pages, no astronomy background needed), `docs/short-version.pdf` (2 pages).

## What this project is

Orbital Watch is a **live satellite situational-awareness dashboard** built on free tiers. It ingests public orbital elements (CelesTrak), propagates them with SGP4 in the browser, renders a 3D globe, predicts passes over a geofence, surfaces real SOCRATES close-approach screening and NOAA SWPC space weather, and delivers Telegram alerts even when the tab is closed.

Stack: Vue 3 + Vite SPA served as Cloudflare Workers static assets, one Worker for `/api/*` + cron, KV + D1, satellite.js, globe.gl + three.js, Tailwind v4, Vitest. No SSR, no custom domain, no paid services.

## Non-negotiable invariants

These are not preferences; breaking them breaks the product or the budget.

1. **No heavy computation in the Worker.** The free plan gives **10 ms CPU per invocation**. Orbital propagation, pass planning and conjunction screening live in the browser. Do not "simplify" by moving them server-side.
2. **Static assets are free and unlimited; Worker invocations are not.** Keep the SPA static. The main shell must stay small; the globe chunk is lazy-loaded (`defineAsyncComponent` in `src/App.vue`).
3. **Planner/notifier split.** The browser computes the 12 h pass schedule and POSTs it to `/api/watch`; D1 stores it; the 15-minute cron only delivers what is due. Never make the cron run SGP4 over the catalog.
4. **Respect CelesTrak.** GP data updates every 2 h. The hourly cron (`17 * * * *`) refreshes only if the catalog is older than 6 h; fetches use CSV; a `403` means "carried forward", not "retry harder". See `worker/lib/catalog.ts`, `worker/cron.ts`, `scripts/seed.ts`.
5. **Use OMM, not TLE.** TLE cannot represent 6-digit catalog numbers. `satellite.js` `json2satrec` consumes CelesTrak OMM directly. See `shared/orbital.ts`.
6. **Two Web Workers.** `orbitRealtime` renders the 5.5 Hz tick; `orbitCompute` runs the ~1 s pass scan. A single worker would freeze the globe. See `src/composables/useOrbit.ts`.
7. **Never pass a Vue reactive object to `postMessage`.** It throws `DataCloneError`. Clone it (the zone is cloned in `OrbitClient.passes`) or use `toRaw`/plain objects.
8. **The swarm is a custom GPU point cloud, not globe.gl's points layer.** The built-in layer draws bars from the surface; for GEO/HEO it produced radial streaks. See `GlobeView.vue` (`ShaderMaterial`, `THREE.Points`).
9. **SOCRATES has a docking trap.** Docked/co-located vehicles (e.g. ISS + Crew Dragon) appear at ~0.1 km with 100 % probability. `isDockedConjunction(range ≤ 2 km, prob ≥ 0.5)` classifies them as informational; only future TCAs are listed; the API requests `MAX=100` so real conjunctions are not crowded out. See `shared/socrates.ts`, `src/components/RiskPanel.vue`, `worker/lib/socrates.ts`.
10. **Type-safe i18n.** A new UI string goes into **both** `src/locales/es.ts` and `src/locales/en.ts`. `MessageKey` is derived from the Spanish file; a missing English key is a compile error.
11. **No secrets in the client.** `TELEGRAM_BOT_TOKEN`, `ADMIN_TOKEN` and the optional `TELEGRAM_CHAT_ID` are Worker secrets. The browser only knows the bot username.
12. **CSP is real.** `public/_headers` allows no external scripts/fonts/images and no inline scripts. Do not add a CDN `<script>` or a Google Fonts link; bundle assets instead.
13. **`wrangler.toml` IDs are placeholders.** Local dev works with zeros; deploy fails until KV/D1 IDs are replaced. See the deploy runbook.

## Repository map

```
.
├── AGENTS.md                     ← this file
├── README.md                     public overview + quick start
├── docs/
│   ├── BUSINESS_RULES.md         source of truth (rules, thresholds, API, acceptance)
│   ├── DEPLOYMENT.md             Cloudflare + Telegram runbook, limits, troubleshooting
│   ├── ARCHITECTURE.md           technical reference (flows, schema, algorithms)
│   ├── PROJECT_STATUS.md         status, pending work, deploy runbook
│   ├── solution-rationale.*      full 21-page memory (HTML source + PDF)
│   ├── short-version.*           2-page summary (HTML + PDF)
│   ├── astronomy-primer.*        13-page concepts/terminology guide (HTML + PDF)
│   ├── orbital-watch-presentacion.*  10-slide academic deck (PPTX, PDF, DeckCraft)
│   └── screenshot*.png           evidence used by the docs
├── shared/                       isomorphic domain code (browser + Worker)
│   ├── types.ts                  all domain types
│   ├── constants.ts              default zone, limits, cache seconds, sources
│   ├── geo.ts                    haversine, bearing, destination, footprint, geofence
│   ├── orbital.ts                OMM→satrec, propagate, look angles, tracks, shadow
│   ├── passes.ts                 pass prediction (bisection + ternary refinement)
│   ├── celestrak.ts              CSV parser, group config, sampling, catalog builder
│   ├── socrates.ts               SOCRATES HTML parser, severity, docked classification
│   ├── spaceweather.ts           SWPC parsers, Kp→G, severity, alert summaries
│   ├── kessler.ts                illustrative Clohessy–Wiltshire debris cloud
│   └── naming.ts                 spent-stage heuristic (R/B, DEB…)
├── worker/                       Cloudflare Worker
│   ├── index.ts                  API router, validation, edge cache, security headers
│   ├── cron.ts                   scheduled: notifier + catalog freshness + SOCRATES warmup
│   ├── env.ts                    Env binding types
│   ├── seed.json                 committed cold-start catalog (481 objects)
│   └── lib/
│       ├── catalog.ts            KV read/write, refresh, carry-forward
│       ├── socrates.ts           per-object cache (`soc:v2:*`, 12 h)
│       ├── spaceweather.ts       SWPC cache (`swpc:v2`, 5 min)
│       ├── db.ts                 D1 queries (watches, alerts, dedupe)
│       ├── telegram.ts           sendMessage, getUpdates, chat detection
│       ├── validate.ts           watch/pass validation, alert builders
│       └── http.ts               JSON/error responses, fetch helpers, edge cache
├── src/                          Vue SPA
│   ├── App.vue                   shell, bootstrap, worker init, responsive layout
│   ├── main.ts                   fonts, styles, locale
│   ├── components/
│   │   ├── TopBar.vue            clock, Kp chip, language, Telegram, settings
│   │   ├── CatalogPanel.vue      search, filters, list, TLE age
│   │   ├── GlobeView.vue         globe + custom swarm + paths + Kessler + interactions
│   │   ├── TrackPanel.vue        selected-object telemetry and actions
│   │   ├── PassesPanel.vue       zone editor, scan, pass list, notifier status
│   │   ├── RiskPanel.vue         Kp, scales, SWPC alerts, SOCRATES, disclaimer
│   │   ├── AlertsPanel.vue       feed (scheduled/sent/expired)
│   │   ├── SettingsDialog.vue    language, Telegram, auto-schedule, sources
│   │   ├── KesslerPanel.vue      scenario HUD
│   │   ├── TimeScrubber.vue      −1 h…+12 h
│   │   ├── Toasts.vue            local + incoming alert toasts
│   │   └── ui/                   shadcn-vue-style primitives (cva + reka-ui)
│   ├── composables/              singletons: app state, catalog, simulation,
│   │                             worker RPC, passes, notifier, alerts, weather,
│   │                             conjunctions, telemetry, config, toasts
│   ├── workers/orbit.worker.ts   SGP4 tick, passes, Kessler frames
│   ├── lib/                     api client, i18n, formatting, palette, utils
│   ├── locales/                 es.ts (source of MessageKey), en.ts
│   └── styles/main.css          Tailwind v4 tokens + HUD components
├── tests/                        Vitest: geo, orbital, passes, celestrak, socrates, kessler
├── migrations/0001_init.sql      D1 schema (watches + alerts + indexes)
├── scripts/seed.ts               builds worker/seed.json from live CelesTrak
├── public/
│   ├── _headers                  CSP + cache rules for static assets
│   ├── favicon.svg
│   └── textures/earth-dark.jpg   bundled globe texture (NASA Blue Marble)
├── wrangler.toml                 assets + KV + D1 + cron + vars
├── vite.config.ts                Vue, Tailwind, aliases, /api proxy to :8787
├── tsconfig.json                 app (DOM)
├── tsconfig.worker.json          Worker (workers-types, no DOM)
├── tsconfig.node.json            vite/vitest/scripts
├── vitest.config.ts
└── package.json
```

## Commands

| Command | Purpose |
|---|---|
| `pnpm install` | Install (pnpm 12; `pnpm-workspace.yaml` allows esbuild/workerd builds) |
| `pnpm dev` | Vite on **:5173** + `wrangler dev` on **:8787**, concurrently |
| `pnpm dev:web` / `pnpm dev:worker` | One side only |
| `pnpm seed` | Rebuild `worker/seed.json` from live CelesTrak (respect the 2 h cadence) |
| `pnpm check` | `vue-tsc` (app) + `tsc` (Worker) |
| `pnpm test` | 20 Vitest tests |
| `pnpm build` | `check` + production bundle into `dist/` |
| `pnpm db:migrate:local` | Apply migrations to local D1 |
| `pnpm db:migrate` | Apply migrations to remote D1 (needs IDs) |
| `pnpm deploy` | Build + `wrangler deploy` |
| `npx wrangler deploy --dry-run --outdir /tmp/ow` | Validate config/bundle without deploying |

Local setup:

```bash
pnpm install
pnpm seed                  # only if worker/seed.json is missing or stale
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev
```

`.dev.vars` is gitignored. The local copy currently has `ADMIN_TOKEN=local-dev-admin`; do not commit it. Full cloud setup: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

Trigger the cron locally:

```bash
curl http://localhost:8787/cdn-cgi/local/scheduled
```

Force a catalog refresh locally (requires `ADMIN_TOKEN` in `.dev.vars`):

```bash
curl -X POST -H 'x-admin-token: local-dev-admin' localhost:8787/api/admin/refresh
```

## Runtime in 60 seconds

1. **Boot:** static shell (≈114 KB gzip) → `/api/config` + `/api/catalog` (≈36 KB gzip) → localStorage cache paints first → lazy globe chunk (≈583 KB gzip) → both workers build satrecs (481, ≈5 ms).
2. **Tick:** every 180 ms, `orbitRealtime` propagates all objects and returns a transferable `Float32Array` (5 floats/object: lat, lon, alt, speed, sunlit). The GPU cloud writes the positions.
3. **Selection:** the main thread rebuilds the orbit (±50 min), ground track and footprint from the OMM; no server call.
4. **Passes:** `orbitCompute` filters debris/spent stages, period > 800 min and unreachable latitudes, samples 12 h at 90 s, refines crossings/culmination, returns ≤ 90 passes.
5. **Schedule/delivery:** the browser POSTs the zone + up to 60 passes → D1 `INSERT OR IGNORE` on a unique event index → the `*/15` cron sends due alerts via Telegram (window −2…+15 min) and marks `sent_at`.
6. **Risk:** SOCRATES per selected object (cached 12 h) + SWPC (cached 5 min). Docked pairs are excluded from risk and counted separately.
7. **Kessler:** 600 seeded fragments, Clohessy–Wiltshire relative motion, 60× time, 180 ms frames.
8. **Time travel:** the offset (−1 h…+12 h) is applied to the tick, paths and planner.

## Where to change what

| Task | Files |
|---|---|
| Add/remove a catalog group or its limit | `shared/celestrak.ts` (`GROUP_CONFIG`), `pnpm seed`, `docs/PROJECT_STATUS.md` note |
| Change pass prediction (horizon, step, cap) | `shared/passes.ts`, `src/composables/usePasses.ts`, `docs/BUSINESS_RULES.md` (BR-05) |
| Change zone/alert thresholds | `worker/lib/validate.ts`, `shared/constants.ts`, `docs/BUSINESS_RULES.md` (BR-07…BR-10) |
| Add an API route | `worker/index.ts`, a `worker/lib/*` helper, validation, `docs/BUSINESS_RULES.md` §11 |
| Add a UI tab/panel | `src/components/RightRail.vue`, `src/composables/useApp.ts` (`RightTab`), both locales |
| Add a data source | `worker/lib/<source>.ts` with KV cache + route; add it to Settings sources and the rationale |
| Change the D1 schema | new `migrations/0002_*.sql`, `worker/lib/db.ts`, `pnpm db:migrate:local` |
| Change SOCRATES classification | `shared/socrates.ts`, `src/components/RiskPanel.vue`, test in `tests/socrates.test.ts` |
| Change the globe look | `src/components/GlobeView.vue` + `src/styles/main.css` tokens |
| Change copy | `src/locales/es.ts` **and** `en.ts` |
| Change deploy config | `wrangler.toml`, `public/_headers`, `README.md`, `docs/DEPLOYMENT.md` |
| Pause/resume automatic Telegram alerts | `wrangler.toml` (`TELEGRAM_NOTIFICATIONS_ENABLED`), `worker/cron.ts`, `src/composables/useNotifier.ts`, `src/components/SettingsDialog.vue` |

## Conventions

- **TypeScript strict**, `verbatimModuleSyntax`, `noUnusedLocals`. Type imports use `import type`.
- **Spanish UI copy, English code/comments.** Comments explain *why*, not *what*.
- **No dead code.** Unused RPCs/helpers were removed; do not reintroduce speculative ones.
- **No `any`** unless a third-party type forces it (e.g. satellite.js OMM cast) and it is local.
- **Worker imports are relative** (`../shared/...`). The app uses aliases `@/` and `@shared/`.
- **Formatting:** 2 spaces, single quotes, no semicolons, trailing commas — match the existing files. There is no ESLint/Prettier config yet; if you add one, run it over the whole repo in a dedicated commit.
- **Commits:** imperative, scoped (`feat:`, `fix:`, `docs:`, `chore:`), one logical change.
- **Docs are part of the product.** When you change a rule, threshold, route or architecture decision, update `docs/BUSINESS_RULES.md` / `docs/ARCHITECTURE.md` in the same commit.

## Known pitfalls and their fixes (already hit)

1. **`DataCloneError: #<Object> could not be cloned`** when calling `postMessage` with `zone.value`. Vue proxies are not structured-cloneable. `OrbitClient.passes` sends `{ ...zone }`.
2. **Radial streaks on the globe.** globe.gl's built-in `points` layer draws bars from the surface; GEO/HEO objects became long rays. The swarm is a custom `THREE.Points` + shader; keep it.
3. **SOCRATES 100 % / 0.1 km alarms.** ISS + Crew Dragon are docked. `isDockedConjunction` (≤ 2 km and ≥ 0.5 probability) marks them as *atraque* and excludes them from the risk list. The panel reports the excluded count.
4. **SOCRATES crowded out by docked events.** `MAX=25` returned only docked Crew Dragon passes. The endpoint now requests `MAX=100` and the KV key is `soc:v2:{catnr}`.
5. **Stale edge cache after a response change.** `/api/*` responses are cached 120–600 s. When changing a response shape, bump the client query (`&v=3` in `src/lib/api.ts`) or clear local state; version KV keys when the payload changes.
6. **`/` returns 404 after a rebuild** under `wrangler dev` (asset manifest lost). Restart `wrangler dev`; the files are fine.
7. **CelesTrak 403.** Fetching the same group more than once per 2 h. `buildCatalog` carries the previous elements forward and marks the catalog attribution; do not add aggressive retries.
8. **Placeholder IDs in `wrangler.toml`.** Local dev ignores them; remote deploy fails until replaced. See the runbook.
9. **Headless screenshots show ~1 FPS.** Software WebGL; not representative. The FPS counter is dev-only (`import.meta.env.DEV`) and hidden in production.
10. **Telegram can only message chats that pressed `/start`.** Use Settings → Detect chat (`getUpdates`); no webhook is configured.
11. **The seed is served as `stale: true` when KV is empty.** By design. Run the admin refresh or wait for the hourly cron.
12. **`_headers` applies only to static assets.** API responses set their own security headers in `worker/lib/http.ts`. Do not add inline scripts (CSP).
13. **`@lucide/vue` has no `types` field.** `tsconfig.json` maps it to `dist/lucide-vue.d.ts`; don't remove that path mapping.
14. **D1 free plan allows 50 queries per invocation.** Schedule writes must go through `replaceWatchPassAlerts`: it deletes the watch's pending pass alerts and inserts up to 60 new ones in a single `env.DB.batch()`. Each `.run()` would count as a separate query. `insertAlert` is for single alerts only. See `docs/DEPLOYMENT.md` §"Read this first".
15. **Telegram group → supergroup migration changes the chat id.** When a basic group becomes a supergroup the title is kept but the id changes from `-548…` to `-100…`; the old id returns `chat not found` forever and alerts silently stay `sent_at IS NULL`. `detectChats` now sends a link message and filters undeliverable chats, so a dead chat cannot be re-linked. If alerts stop arriving, re-detect and re-test from Settings.
16. **There is no Telegram `/stop` command, by design.** The Worker has no webhook or update poller; implementing a command would require `getUpdates` offsets and a second Telegram consumer. Automatic sends are paused with `TELEGRAM_NOTIFICATIONS_ENABLED=false` (deploy-wide) or the per-browser “Pausar alertas” switch (deletes the watch and pending alerts).

## Definition of done

Before handing off:

- [ ] `pnpm check` passes.
- [ ] `pnpm test` passes (20/20 at the time of writing).
- [ ] `pnpm build` passes.
- [ ] `npx wrangler deploy --dry-run --outdir /tmp/ow` passes.
- [ ] If the UI changed: both locales updated and checked at 390 px + 1440 px.
- [ ] If a rule/threshold changed: `docs/BUSINESS_RULES.md` updated.
- [ ] If the schema changed: migration + `db.ts` + local migration tested.
- [ ] If the architecture changed: `docs/ARCHITECTURE.md` and (if relevant) the PDF source `docs/solution-rationale.html` updated.
- [ ] No secrets, no `.dev.vars`, no `.wrangler` state in the diff.

## Editing the PDFs

The PDFs are generated from the HTML sources in `docs/` (self-contained, fonts embedded). Do not edit the PDFs directly.

Pipeline used: serve `docs/` over HTTP (a `file://` URL is blocked in some tooling), open the HTML in Chromium, `page.pdf({ format: 'A4', printBackground: true })`, split cover/content for the numbered docs, then `pdfunite`. If you only change text, regenerate the affected PDF and commit both files.

## Out of scope (do not "fix" without being asked)

- Collision avoidance, CDMs, manoeuvres, reentry prediction.
- User accounts, auth, payments, multi-tenant roles.
- Full 40 000-object catalog, historical archive, live satellite telemetry.
- A custom domain, SSR, or a second hosting provider.
