# Project status — Orbital Watch

**Snapshot:** 2026-12-07 · **Version:** 1.0.0 · **Branch:** `main`
Run `git log -1` for the exact commit. This file is the handoff state; update it when the state changes.

---

## 1. TL;DR

- **Working end-to-end locally.** The SPA, the API, D1/KV and the cron have been exercised against live CelesTrak, SOCRATES and NOAA SWPC data.
- **Not deployed yet.** `wrangler.toml` still has placeholder KV/D1 ids and no Telegram secret has been set.
- **Checks green:** `pnpm check`, **20/20 tests**, `pnpm build`, `wrangler deploy --dry-run` (271 KiB / 49 KiB gzip).
- **One open input from the owner:** they mentioned "small bugs" but did not list them. Ask for the list before deploying; none are recorded here.
- **Docs:** 21-page full rationale, 2-page short version, 13-page astronomy/terminology primer, a 10-slide presentation with speaker notes, plus business rules and architecture.

## 2. Verification (last run)

| Check | Command | Result |
|---|---|---|
| Types (app + Worker) | `pnpm check` | pass |
| Unit tests | `pnpm test` | 20/20 |
| Production build | `pnpm build` | pass; shell ≈102 KB gzip, globe ≈583 KB gzip |
| Worker bundle | `wrangler deploy --dry-run` | 271 KiB / 49 KiB gzip |
| Catalog | live `/api/catalog` | 481 objects, 7 groups |
| SOCRATES | live `/api/conjunctions?catnr=25544` | 100 rows parsed; docked pairs excluded; 3 future STARLINK-5023 approaches |
| Space weather | live `/api/spaceweather` | Kp, R/S/G scales and SWPC alerts |
| Alerts | `POST /api/watch` + local scheduled | D1 dedupe + due-window logic verified |
| UI | Playwright screenshots | desktop, mobile, risk panel |

Seed: `worker/seed.json`, generated 2026-12-07T00:29:36Z, 481 objects
(`stations:18, visual:107, weather:75, gps-ops:32, science:42, geo:87, debris:120`).

## 3. What is done

### Product

- [x] Curated catalog (7 groups, uniform sampling, NORAD dedupe, TLE age).
- [x] Live SGP4 propagation at 5.5 Hz in a dedicated Web Worker.
- [x] 3D globe with a custom GPU point cloud, orbit, ground track, footprint, geofence, hover and click.
- [x] Telemetry panel: altitude, speed, period, inclination, eccentricity, class, sunlit/eclipse, epoch/age.
- [x] Pass planner: 12 h, 90 s sampling, bisection/ternary refinement, visible/overhead, click-to-jump.
- [x] Time scrubber −1 h…+12 h with full recomputation.
- [x] Risk panel: Kp gauge, 7-day series, R/S/G scales, SWPC alerts, SOCRATES conjunctions.
- [x] SOCRATES docked/co-located classification and future-TCA filtering.
- [x] Alert scheduling in D1, 15-minute notifier, Telegram delivery, dedupe, in-app feed.
- [x] Atomic replacement of a watch's pending pass schedule (`env.DB.batch`), so zone edits/presets do not leave stale alerts and the route stays under the free-tier query budget.
- [x] Quick-location presets for Bolivian cities (Potosí by default) and a local clock beside the UTC mission clock.
- [x] Day/night globe texture switch in the globe HUD and Settings.
- [x] Pausable alerts: per-browser pause in Settings and deploy-wide `TELEGRAM_NOTIFICATIONS_ENABLED`.
- [x] Settings: language, Telegram detect/test, auto-schedule, sources, reset (also deletes the server watch and its pending alerts).
- [x] Kessler scenario (600 fragments, illustrative).
- [x] ES/EN typed i18n, responsive down to 390 px, CSP/security headers.
- [x] Seed catalog, migrations, admin refresh, health endpoint, edge caching.

### Engineering

- [x] Strict TypeScript for app and Worker; separate tsconfigs.
- [x] 20 Vitest tests covering orbital math, parsers, pass prediction and D1 alert batching.
- [x] Two-worker isolation for fluid rendering.
- [x] CelesTrak rate-limit handling (CSV, 6 h, carry-forward, seed).
- [x] Business rules source of truth (17 rules, FR/NFR, API, thresholds).
- [x] Full/short/primer documents in HTML and PDF.
- [x] 10-slide academic presentation in Bolivian Spanish with speaker notes (PPTX, PDF and DeckCraft source).
- [x] Git history with scoped commits.

## 4. What is pending

### P0 — Deploy (blocked on Cloudflare credentials)

> **Full runbook:** [`DEPLOYMENT.md`](DEPLOYMENT.md). It is the maintained copy/paste guide for
> bindings, migrations, secrets, Telegram and verification.

1. `wrangler login`.
2. `wrangler kv namespace create ORBIT` → copy the id into `wrangler.toml`.
3. `wrangler d1 create orbital-watch` → copy `database_id` into `wrangler.toml`.
4. `pnpm db:migrate` (remote).
5. `wrangler secret put ADMIN_TOKEN`.
6. Create the Telegram bot with **@BotFather** → `wrangler secret put TELEGRAM_BOT_TOKEN`.
7. Set `TELEGRAM_BOT_USERNAME` in `wrangler.toml` (without `@`).
8. Optional: `wrangler secret put TELEGRAM_CHAT_ID` for a global fallback.
9. `pnpm deploy`.
10. Post-deploy checks (see §7).

### P0 — Owner input

- The owner mentioned **"small bugs"** but did not list them. Ask for the list and fix before or immediately after deploy.

### P1 — Quality

- Add **API route tests** (watch validation, dedupe, due window) — currently tested at the pure-function level.
- Add a **Playwright smoke test** (boot, select ISS, scan passes, open risk).
- Add ESLint + Prettier config; run once over the whole repo in a dedicated commit.
- Add a CI workflow (`check`, `test`, `build`, `dry-run`).
- Regenerate the three PDFs only when their HTML sources change (manual Chromium pipeline, see AGENTS.md).

### P2 — Product

- Multiple simultaneous zones (UI currently keeps one active zone).
- Web Push / email as alternative channels.
- PWA/offline shell.
- Historical replay of a real storm (Kp archive exists in SWPC).
- More catalog groups / operator filters.
- Admin page for watches/alerts (currently only the API + D1).
- Server-side planner if the project moves to Workers Paid (then the cron can plan without a browser visit).

## 5. Known limitations (by design)

| Limitation | Effect | Where documented |
|---|---|---|
| Element age | 1–3 km/day error in LEO | `BUSINESS_RULES.md` §15, UI TLE-age badge |
| SOCRATES is screening | Not an operational CDM; up to ~14 h old | §12, risk disclaimer |
| 481-object sample | Not the ~40 000 catalog | §7 BR-01, UI "481" |
| Kessler is illustrative | Linearised relative motion, not fragmentation | §14, DEMO badge |
| Closed-tab alerts need a prior visit | The browser must publish the schedule | §9 BR-09, AGENTS.md |
| No auth | Anyone can create zones in the demo | §9 BR-14, cap 200 + validation |
| Headless WebGL ~1 FPS | Screenshots are not performance evidence | AGENTS.md pitfall 9 |
| No lint/format config | Style is by convention | AGENTS.md conventions |

## 6. Local environment notes

- `.dev.vars` exists locally (gitignored) with `ADMIN_TOKEN=local-dev-admin`; it is **not** part of the repo.
- `.wrangler/state` holds the local KV/D1; safe to delete, but it removes local watches/alerts.
- The local catalog is populated in KV by the admin refresh; without it, the committed seed is served with `stale: true` (by design).
- Dev servers used during development: Vite `:5173`, Worker `:8787`, a throwaway `python3 -m http.server 8899` for the docs (not part of the repo).
- If `wrangler dev` returns 404 for `/` after a rebuild, restart it (asset manifest issue).

## 7. Deploy runbook (copy/paste)

> The maintained, verified runbook is [`DEPLOYMENT.md`](DEPLOYMENT.md). Keep both in sync; that
> file also documents the current free-tier limits and the `/api/watch` query budget.

```bash
# 0. from the repo root, clean tree
git status

wrangler login

# 1. bindings
wrangler kv namespace create ORBIT       # → id
wrangler d1 create orbital-watch         # → database_id

# 2. edit wrangler.toml: replace the two placeholder ids
#    [[kv_namespaces]] id = "..."
#    [[d1_databases]]  database_id = "..."

# 3. schema
pnpm db:migrate

# 4. first deploy (creates the Worker and prints the URL)
pnpm deploy

# 5. secrets
wrangler secret put ADMIN_TOKEN          # invent a long random value
wrangler secret put TELEGRAM_BOT_TOKEN   # from @BotFather

# 6. set TELEGRAM_BOT_USERNAME = "YourBot" in wrangler.toml, then:
wrangler deploy
```

Post-deploy verification:

```bash
BASE=https://orbital-watch.<your-subdomain>.workers.dev

curl "$BASE/api/health"
# expect: ok:true, dbOk:true, catalogObjects:~481, telegramConfigured:true,
#         telegramNotificationsEnabled:true

curl -X POST "$BASE/api/admin/refresh" -H "x-admin-token: <ADMIN_TOKEN>"
# expect: catalog.ok:true, weather:true

curl "$BASE/api/conjunctions?catnr=25544" | head -c 400
# expect: a report with dataCurrentAsOf and conjunctions
```

Then, in the browser:

1. Open the site; the globe shows ~481 objects and the catalog is not marked "DATOS EN CACHÉ" after the refresh.
2. **Settings → Telegram → Detect chat** (send `/start` to the bot first) → **Send test**.
3. Set a zone (default Potosí), wait for the pass scan, confirm "N alertas programadas".
4. `wrangler tail` while the cron runs; or wait for a scheduled pass and confirm the Telegram message.
5. `curl "$BASE/api/alerts?limit=5"` shows `sentAt` on delivered rows.

## 8. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| CelesTrak rate-limits / 403 | medium | catalog stale | 6 h cadence, CSV, carry-forward, seed, stale badge |
| CelesTrak changes SOCRATES HTML | medium | risk panel breaks | parser tests + fixtures; cache; isolate parser in `shared/socrates.ts` |
| SWPC endpoint changes | low | weather missing | cache + graceful null; isolate in `shared/spaceweather.ts` |
| Free-tier limits in a demo | low | throttling | static assets, planner/notifier split, measured budget |
| Telegram not configured | medium | no push | in-app feed + settings guidance + health flag |
| Placeholder ids deployed as-is | medium | deploy/runtime failure | dry-run + runbook + health check |
| Project overclaims accuracy | medium | credibility | TLE age, dates, disclaimers, business rules |
| Edge cache serves an old shape | low | UI mismatch | version query/KV keys; documented pitfall |

## 9. Roadmap

| Horizon | Items |
|---|---|
| **Now** | Deploy; Telegram; fix owner-reported bugs; regenerate screenshots with fresh data. |
| **Next** | API tests, E2E smoke, ESLint/Prettier, CI, multiple zones, PWA. |
| **Later** | Web Push/email, historical storm replay, admin UI, operator filters, paid-tier server planner/Durable Objects, more catalog groups. |

## 10. Changelog (summary)

| Commit | What |
|---|---|
| `ef4eec4` | Initial product: catalog, SGP4, globe, passes, risk, D1/cron/Telegram, tests, rules |
| `aeb221c` | Solution rationale (21-page PDF/HTML); docked-conjunction fix; production FPS hidden; dead proximity RPC removed |
| `18e3d6a` | 2-page short version; 13-page astronomy/terminology primer |
| `8c91856` | Primer closing footer style |
| `9655809` | Handoff docs: `AGENTS.md`, `ARCHITECTURE.md`, `PROJECT_STATUS.md` |
| `1017976` | Status changelog for the handoff commit |
| `d536f48` | Batched alert scheduling; stale pass alerts replaced on zone change; reset deletes the server watch |
| `b5d5a95` | Potosí default, quick-location presets, local clock beside UTC |
| `90783b5` | 10-slide presentation in Bolivian Spanish with speaker notes |
| `e480bd0` | Deployment/Telegram runbook; docs updated for the new behaviour |

## 11. For the next agent

1. Read [`../AGENTS.md`](../AGENTS.md), then [`ARCHITECTURE.md`](ARCHITECTURE.md).
2. Run `pnpm check && pnpm test` before touching anything.
3. Ask the owner for the pending "small bugs" list; do not invent fixes while the list is unknown.
4. Deploy using §7 only after the owner provides Cloudflare access; never commit `.dev.vars` or `.wrangler`.
5. If you change a rule, threshold, route or architecture decision, update `BUSINESS_RULES.md` / `ARCHITECTURE.md` and this status file.
6. Keep the product honest: screening is not a collision warning, the catalog is a sample, and Kessler is illustrative.
