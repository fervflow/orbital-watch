# Architecture — Orbital Watch

Technical reference for maintainers and agents. The **source of truth for rules and thresholds** is [`BUSINESS_RULES.md`](BUSINESS_RULES.md); the working contract is [`../AGENTS.md`](../AGENTS.md).

## 1. Purpose and constraints

The product answers the brief: *track real satellites live and alert when there is risk or a pass over a specific zone.*

The design is shaped by three constraints:

1. **Cloudflare Workers Free: 10 ms CPU per invocation.** No orbital propagation, pass planning or conjunction screening on the server.
2. **Static assets are free and unlimited; compute is not.** The UI is a static SPA; the Worker is thin.
3. **Public data only, no API keys.** CelesTrak GP/SOCRATES and NOAA SWPC; no NASA tracking API exists and the SpaceX API is unofficial.

Two consequences define the whole system:

- **Ship the orbit, not the positions.** A 36 KB gzipped OMM catalog replaces hundreds of MB/day of positions; the browser propagates.
- **The browser plans, the server notifies.** The client computes the 12 h schedule; D1 stores it; the cron only delivers.

## 2. System context

```
┌──────────────────────────── Browser (free) ────────────────────────────┐
│ Vue 3 SPA                                                              │
│  ├─ GlobeView (three.js GPU point cloud, paths, rings, labels)          │
│  ├─ Worker A: SGP4 tick @ 5.5 Hz (481 objects)                          │
│  ├─ Worker B: pass planner (12 h), Kessler frames                       │
│  ├─ Panels: catalog, telemetry, passes, risk, alerts, settings          │
│  └─ localStorage: catalog, zone, locale, chat, watch id                  │
└───────────────▲───────────────────────────────┬─────────────────────────┘
                │ GET /api/* (same origin)      │ POST /api/watch
┌───────────────┴──────────── Cloudflare Worker ─┴────────────────────────┐
│ Static assets (SPA) · API router · security headers · edge cache        │
│ KV: catalog:v3, soc:v2:{catnr}, swpc:v2                                 │
│ D1: watches, alerts (unique event index)                                │
│ Cron: */15 notifier · 17 * * * * catalog freshness                      │
└───────────────▲───────────────────────────────┬─────────────────────────┘
                │ CSV 6 h        HTML 12 h      │ JSON 5 min      Telegram
┌───────────────┴──────────┐ ┌──────────────────┴──────┐ ┌────────────────┐
│ CelesTrak GP (OMM)       │ │ CelesTrak SOCRATES Plus │ │ NOAA SWPC      │
└──────────────────────────┘ └─────────────────────────┘ └────────────────┘
```

## 3. Layers

### 3.1 Upstream (public, no key)

| Source | Data | Endpoint | Upstream cadence | Our cache | Failure behaviour |
|---|---|---|---|---|---|
| CelesTrak GP | OMM elements, 7 groups (CSV) | `celestrak.org/NORAD/elements/gp.php?GROUP=…&FORMAT=csv` | every 2 h | KV `catalog:v3` 14 d; refresh when > 6 h, checked hourly | `403` or timeout → carry previous group forward; if no previous, seed |
| CelesTrak SOCRATES Plus | Conjunctions < 5 km / 7 d (HTML) | `celestrak.org/socrates/table-socrates.php?CATNR=…&ORDER=TCA&MAX=100` | ~14 h | KV `soc:v2:{catnr}` 12 h; edge 600 s | API returns `502`; UI shows the error |
| NOAA SWPC | Kp, R/S/G scales, forecast, alerts | `services.swpc.noaa.gov/products/…` | 1–5 min | KV `swpc:v2` 5 min; edge 120 s | cached copy; `weather: null` if none |
| NASA Blue Marble | Globe texture | local `public/textures/earth-dark.jpg` | — | bundled | — |

CelesTrak usage policy: never fetch the same group more than once per 2 h; prefer CSV; keep local copies. `buildCatalog` is sequential and tolerant; it never invents elements.

### 3.2 Worker

- `index.ts` routes `/api/*`, validates inputs, sets security headers, wraps GET routes in `edgeCache`.
- `cron.ts` runs the notifier (`*/15`) and the catalog freshness check (`17 * * * *`), plus a rotating SOCRATES warm-up (`SOCRATES_STARS`).
- `lib/*` isolate each concern; all queries are prepared/bound.
- `seed.json` guarantees a real catalog on a cold deploy before the first cron.

### 3.3 Browser

- The SPA is static; `run_worker_first = ["/api/*"]` keeps API calls away from the asset fallback.
- Vue composables are **singletons**: the first call starts a watcher/interval; later calls share state. `startSimulation()` is called once from `App.vue`.
- Two module workers keep the 5.5 Hz tick isolated from the ~1 s pass scan.
- The globe is lazy-loaded to keep the initial shell at ~102 KB gzip.

## 4. Data model

### KV

| Key | Payload | TTL | Written by |
|---|---|---|---|
| `catalog:v3` | `Catalog` (481 objects) | 14 d | hourly cron / admin refresh / seed fallback |
| `soc:v2:{catnr}` | `ConjunctionReport` | 12 h | on-demand `/api/conjunctions`; cron warm-up |
| `swpc:v2` | `SpaceWeather` | 5 min | `/api/spaceweather`; cron |

### D1

```sql
watches(id TEXT PK, name, lat, lon, radius_km, min_elevation, chat_id, created_at)
alerts(id TEXT PK, kind, severity, title, body, sat_id, sat_name,
       watch_id, watch_name, at, created_at, sent_at)
UNIQUE INDEX alerts_dedupe (kind, COALESCE(sat_id,-1), COALESCE(watch_id,'-'), COALESCE(at,'-'))
INDEX alerts_due (sent_at, at)
INDEX alerts_created (created_at DESC)
```

`at` is an ISO-8601 UTC string rounded to the minute for passes. `sent_at` is nullable; `NULL` means "not delivered yet". Dedupe is atomic via `INSERT OR IGNORE`.

Bulk alert writes from `/api/watch` use `replaceWatchPassAlerts`: it deletes the watch's pending pass alerts and inserts the new schedule in one `env.DB.batch()` (one D1 query), which stays under the free plan's 50-queries-per-invocation budget and prevents stale alerts after a zone edit. `insertAlert` is reserved for single alerts such as space weather.

### Cache API

| Route | TTL |
|---|---|
| `/api/catalog` | 300 s |
| `/api/spaceweather` | 120 s |
| `/api/conjunctions` | 600 s |

`/api/alerts` and `/api/watch` are `no-store`.

### localStorage

| Key | Content |
|---|---|
| `ow:catalog:v3` | catalog + `savedAt` (12 h soft TTL) |
| `ow:zone` | active `Zone` |
| `ow:locale` | `es` / `en` |
| `ow:chat` | Telegram chat id |
| `ow:watch-id` | random per-browser watch id |
| `ow:auto-schedule` | boolean |
| `ow:alerts-paused` | boolean; deletes the watch and pending alerts when set |
| `ow:night-texture` | boolean; day map vs night lights |

## 5. API

| Method | Route | Input | Output | Cache | Auth |
|---|---|---|---|---|---|
| GET | `/api/health` | — | version, D1, catalog age | no-store | — |
| GET | `/api/config` | — | app name, Telegram status/pause flag, sources, limits | 300 s | — |
| GET | `/api/catalog` | — | `{catalog, servedAt, stale}` | 300 s + edge | — |
| GET | `/api/spaceweather` | — | `{weather}` | 120 s + edge | — |
| GET | `/api/conjunctions` | `catnr` 1–400000 | `{report}` | 600 s + edge + KV | — |
| GET | `/api/alerts` | `limit` 1–100 | `{alerts[]}` | no-store | — |
| POST | `/api/watch` | `{watch, passes[]}` | `{watch, scheduled, evaluated}` | no-store | — |
| DELETE | `/api/watch/:id` | id 4–64 | `{ok}` | no-store | — |
| POST | `/api/telegram/detect` | — | `{configured, chats[]}` | no-store | — |
| POST | `/api/telegram/test` | `{chatId}` | `{ok}` | no-store | — |
| POST | `/api/admin/refresh` | header `x-admin-token` | `{catalog, weather}` | no-store | `ADMIN_TOKEN` |

Errors: `{ error, detail? }` with 400/401/404/405/429/500/502/503.

## 6. Algorithms

### 6.1 Propagation (`shared/orbital.ts`)

`json2satrec(omm)` builds a satrec; `propagate(satrec, date)` returns ECI position/velocity. Then:

- `gstime(date)` → GMST; `eciToGeodetic` → lat/lon/alt; `eciToEcf` + `ecfToLookAngles` → azimuth/elevation/range.
- `sunPos(jday(date)).rsun` + `shadowFraction` → 0 (lit) … 1 (umbra).
- `meanAltitudeKm` from mean motion; `maxReachDeg = inclination + footprint` for pruning.

Measured: **~3.3 µs per propagation** (Node, dev machine); 481 objects ≈ 1.6 ms per tick.

### 6.2 Tick (`src/workers/orbit.worker.ts`)

- Every 180 ms the main thread posts `{t}`; the worker propagates all objects and returns a `Float32Array` of **5 floats per object**: lat, lon, altitude km, speed km/s, sunlit (0/1).
- The buffer is transferred; the registry keeps indices aligned even if an OMM fails to parse (NaN row).

### 6.3 Pass prediction (`shared/passes.ts`)

- Horizon 12 h, step 90 s, min elevation from the zone.
- Candidates: non-debris, non-spent-stage (the client filters `isSpentStage`), period < 800 min, `maxReachDeg ≥ |lat| − 1`.
- Rise/set by bisection (24 iterations); culmination by ternary search (18 iterations); peak sunlit/shadow; `overhead` = peak sub-point within the zone radius.
- Sorted by rise; capped at 90; the UI re-sorts by peak.

### 6.4 SOCRATES (`shared/socrates.ts`)

- HTML parsed as paired `<tr>` rows: primary + TCA/range/relative speed, secondary + max probability/dilution.
- TCA/Range/Prob sorted by TCA; `dataCurrentAsOf` and threshold extracted.
- **Docked/co-located**: `range ≤ 2 km && maxProb ≥ 0.5` → informational, excluded from the risk list and reported as a count.
- The UI shows only **future** TCAs.

### 6.5 Space weather (`shared/spaceweather.ts`)

- `noaa-scales.json` key `"0"` → R/S/G current; `Kp` array → series; forecast; alerts filtered to the last 48 h.
- `Kp → G`: 5→G1, 6→G2, 7→G3, 8→G4, 9→G5.
- Composite severity: max(R,S,G) ≥ 3 critical, ≥ 1 warning, else info.

### 6.6 Kessler (`shared/kessler.ts`)

- 600 fragments seeded deterministically (`seed 20261206`), velocity perturbations 12–172 m/s.
- Clohessy–Wiltshire relative motion in the LVLH frame (linearised); ECI→geodetic with the elapsed GMST.
- The UI runs it at 60× with 180 ms frames; altitude band and "objects in band" are derived live.
- **Illustrative, not a fragmentation model.**

## 7. Runtime flows

1. **Boot:** shell → config/catalog → localStorage paint → lazy globe → worker init.
2. **Tick:** 180 ms → positions → GPU.
3. **Selection:** orbit ±50 min, ground track, footprint (main thread).
4. **Planning:** 12 h / 90 s scan in Worker B, progress messages.
5. **Schedule:** top 60 future passes → `POST /api/watch` → D1 dedupe (single batched replacement).
6. **Delivery:** cron every 15 min; due window −2…+15 min; Telegram; `sent_at`. If `TELEGRAM_NOTIFICATIONS_ENABLED=false`, the cron inserts the alert in the feed but skips automatic sends.
7. **Risk:** SOCRATES (KV/edge) + SWPC (KV/edge).
8. **Time travel:** offset applied to tick, paths, planner.

## 8. Free-tier budget

| Resource | Free limit | Expected use | Headroom |
|---|---|---|---|
| Worker requests | 100 000/day | < 1 000/day | ~99 % |
| CPU/invocation | 10 ms | ~0.3 ms API, ~3 ms cron | wide |
| Cron triggers | 5 | 2 | 3 free |
| KV reads | 100 000/day | hundreds | wide |
| KV writes | 1 000/day | < 10 | wide |
| D1 rows read | 5 000 000/day | < 1 000 | wide |
| D1 rows written | 100 000/day | < 100 | wide |
| Static assets | unlimited | — | — |

Bundles: shell ≈102 KB gzip, globe ≈583 KB gzip (lazy), Worker ≈49 KB gzip (incl. seed), catalog ≈36 KB gzip.

## 9. Security and privacy

- SPA headers via `public/_headers`: CSP (`default-src 'self'`, `script-src 'self'`, `worker-src 'self' blob:`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `connect-src 'self'`), `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`.
- API responses set their own security headers in `lib/http.ts`.
- All inputs validated (`worker/lib/validate.ts`): lat/lon/radius/elevation ranges, id charset, chat id regex, pass timestamps.
- No auth by design (academic demo): the watch list is capped at 200; admin refresh is token-protected.
- Telegram bot token stays server-side; the client only receives the bot username.
- No accounts, no tracking cookies; only zone/locale/chat/schedule stored.

## 10. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| CelesTrak 403 / down | Catalog cannot refresh | carry-forward per group; seed; `stale` flag |
| SOCRATES down | Risk panel shows an error | cached report (12 h); explicit error |
| SWPC down | Weather null | cached value; UI "unavailable" |
| D1 down | watches/alerts fail | `/api/health` reports `dbOk:false`; UI degrades |
| KV down | catalog falls back to seed | seed + `stale` |
| Telegram not configured | No push | in-app feed still works; UI explains |
| No prior app visit | No pass schedule | documented dependency; the app publishes on open |
| Edge cache stale after a deploy | Old JSON shape | bump client query version / KV key version |

## 11. Architecture decisions

| # | Decision | Alternative | Why |
|---|---|---|---|
| 1 | Vue 3 + Vite SPA | Nuxt SSR | Dashboard is 100 % dynamic; SSR burns the 10 ms CPU and complicates the cron |
| 2 | Browser plans / server notifies | Cron plans passes | 481 × 12 h is impossible in 10 ms; the browser has the CPU |
| 3 | Custom GPU point cloud | globe.gl points layer | Built-in layer renders altitude bars; GEO/HEO became radial streaks |
| 4 | OMM (`json2satrec`) | TLE | TLE cannot represent 6-digit catalog numbers |
| 5 | SOCRATES Plus | Home-grown screening | Real USSF-derived data; coarse sampling would miss 14 km/s encounters |
| 6 | Two Web Workers | One worker | A 1 s scan must not freeze the render |
| 7 | KV + D1 + Cache API | One store | Blobs with TTL vs relational dedupe vs per-colo HTTP cache |
| 8 | Cron Triggers | Durable Objects | Simple/free; the heavy work is already done client-side |
| 9 | Telegram | Email / Web Push | Works with the tab closed, no domain or email verification |
| 10 | Hand-rolled typed i18n | vue-i18n | Two flat languages; typed keys; no compiler/dependency |

## 12. Limits

- SGP4 accuracy depends on element age: typically 1–3 km/day in LEO.
- SOCRATES is screening, not a CDM; up to ~14 h old.
- The catalog is a 481-object curated sample of ~40 000.
- Kessler is a visualisation, not fragmentation physics.
- Closed-tab alerts require the zone to have been scheduled from the browser at least once.
- Not operational: no collision avoidance, manoeuvres, covariance or reentry prediction.

See [`BUSINESS_RULES.md`](BUSINESS_RULES.md) §2–§15 for the formal rules and acceptance criteria.
