# Deployment and Telegram setup — Orbital Watch

**Last verified:** 2026-12-07 · Wrangler **4.171.0** · Node **22.12+** · pnpm **12.26.0**

This is the single source of truth for taking Orbital Watch from a local clone to a public
`*.workers.dev` URL with working Telegram alerts. The README, `PROJECT_STATUS.md` and
`AGENTS.md` link here; keep this file current when a command, binding or platform limit changes.

Commands and flags were verified with `npx wrangler <command> --help` on the date above.
Cloudflare and Telegram limits were checked against the official pages listed in
[Sources](#sources). Re-check them before relying on the numbers; platform limits change.

The `jq` pipes below are optional; drop them to see the raw JSON.

---

## Read this first: free-tier query budget

A browser can schedule **up to 60 pass alerts** per sync. Workers Free allows **50 D1 queries
per invocation**, so the route must not insert them one by one:

- `POST /api/watch` deletes the watch's pending pass alerts and inserts the new schedule with a
  single `env.DB.batch([...])` call (`replaceWatchPassAlerts` in `worker/lib/db.ts`). This also
  prevents alerts for a previous zone from surviving a zone edit or a city preset.
- The route therefore uses roughly 4 D1 queries per sync (find, count, upsert, batch) instead of
  around 63.
- `insertAlert` remains for single alerts such as space weather.
- The Potosí default hits the planner's 240-pass safety cap (it returns 90), so the client always
  schedules the full 60.

Keep bulk inserts batched. D1 counts a `batch()` as one query, while each `.run()` counts
separately. If you add another list-shaped write path, batch it too.

---

## 1. What you are configuring

| Name | Type | Where | Required | Purpose |
|---|---|---|---|---|
| `ORBIT` | KV namespace binding | `wrangler.toml` | yes | catalog, SOCRATES and SWPC cache |
| `DB` | D1 database binding | `wrangler.toml` | yes | `watches` and `alerts` |
| `ADMIN_TOKEN` | Worker secret | Cloudflare | yes, for manual refresh | protects `POST /api/admin/refresh` |
| `TELEGRAM_BOT_TOKEN` | Worker secret | Cloudflare | for Telegram | Bot API token from BotFather |
| `TELEGRAM_CHAT_ID` | Worker secret | Cloudflare | optional | global fallback chat |
| `TELEGRAM_NOTIFICATIONS_ENABLED` | plain var | `wrangler.toml` | no | `"false"` pauses automatic Telegram sends |
| `TELEGRAM_BOT_USERNAME` | plain var | `wrangler.toml` | recommended | shown in Settings as the bot link |
| `SOCRATES_STARS` | plain var | `wrangler.toml` | no | NORAD ids whose SOCRATES report the cron warms |
| `APP_NAME` | plain var | `wrangler.toml` | no | display name |

Local development uses `.dev.vars` (gitignored) instead of Cloudflare secrets. Never put a
token in `wrangler.toml`, in the SPA, or in git.

---

## 2. Prerequisites

- A Cloudflare account on the **Free** plan, with the email verified.
- Node.js 22.12 or newer and pnpm 12 (`corepack enable` is the easiest way to get the pinned
  version from `package.json`).
- A Telegram account; BotFather is a bot inside Telegram (mobile, desktop or web client).
- The repository cloned, and all commands run from the repository root.
- `npx wrangler --version` must print `4.171.0`; `npx` resolves the local devDependency.

---

## 3. Pre-flight checks (no Cloudflare account needed)

Do not start the cloud setup until these pass:

```bash
pnpm install
pnpm check
pnpm test
pnpm build
npx wrangler deploy --dry-run --outdir /tmp/ow
```

Expected: type-check clean, **20/20 tests**, a `dist/` build, and a dry-run bundle of roughly
271 KiB (49 KiB gzip). The dry-run validates the Worker config without uploading anything.

---

## 4. Log in to Cloudflare

```bash
npx wrangler login
npx wrangler whoami
```

`login` opens a browser OAuth flow on `localhost:8976`. On a headless machine, SSH session or
container, use the device flow instead:

```bash
npx wrangler login --device
```

For CI, set `CLOUDFLARE_API_TOKEN` to an API token that can edit Workers scripts, D1 and
Workers KV, and skip `login`. Interactive login is simpler for a one-off deploy.

---

## 5. Create the KV namespace

```bash
npx wrangler kv namespace create ORBIT
```

It prints a TOML snippet. Copy the 32-hex `id` (not the binding name) into
`wrangler.toml` in step 7. Run the command once; creating a second namespace with the same name
only creates a second, unused namespace.

Wrangler 4 also supports `--binding ORBIT --update-config`, but this repository's
`wrangler.toml` already contains the binding, so manual replacement is less surprising.

---

## 6. Create the D1 database

```bash
npx wrangler d1 create orbital-watch
```

Copy the printed `database_id` (a UUID) into `wrangler.toml`. The `database_name` must stay
`orbital-watch` to match the config.

Optional location hint for the Americas: add `--location wnam` (western North America) or
`--location enam` (eastern North America). It is only a hint and can be omitted.

---

## 7. Edit `wrangler.toml`

Replace both placeholder values. Keep the bindings exactly as shown; the Worker code refers to
`env.ORBIT` and `env.DB`.

```toml
[[kv_namespaces]]
binding = "ORBIT"
id = "<KV_ID_FROM_STEP_5>"

[[d1_databases]]
binding = "DB"
database_name = "orbital-watch"
database_id = "<D1_UUID_FROM_STEP_6>"
migrations_dir = "migrations"
```

The binding IDs are not secrets; they are safe to commit. Tokens are not.

Leave `TELEGRAM_BOT_USERNAME` empty for now; set it in step 11 after BotFather gives you the
username. The cron triggers and `[observability]` block are already correct:

```toml
[triggers]
crons = ["*/15 * * * *", "17 * * * *"]
```

---

## 8. Apply the schema to the remote D1 database

```bash
pnpm db:migrate
```

This runs `wrangler d1 migrations apply DB --remote` and prompts for confirmation. In a
non-interactive environment (CI), append `-y`:

```bash
npx wrangler d1 migrations apply DB --remote -y
```

Verify both the migration state and the tables:

```bash
npx wrangler d1 migrations list DB --remote
npx wrangler d1 execute DB --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

Expect `alerts`, `watches`, `d1_migrations` and the indexes from
`migrations/0001_init.sql`. If the tables are missing, the API will return 500 on every
`/api/watch` and `/api/alerts` call.

---

## 9. Deploy

```bash
pnpm deploy
```

`pnpm deploy` runs the production build and then `wrangler deploy`. The output ends with a URL
such as:

```text
https://orbital-watch.<your-subdomain>.workers.dev
```

The first deployment may ask you to register a `workers.dev` subdomain for the account; accept
the prompt. No custom domain is required.

If the deploy fails, run the dry-run from step 3 again and re-check that both IDs were replaced.

---

## 10. Set the Worker secrets

The first deploy creates the Worker. Set secrets afterwards; each `wrangler secret put` creates
and deploys a new version with the new binding (it does not build the SPA or change your source).

Generate a strong admin token and store it in a password manager:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx wrangler secret put ADMIN_TOKEN
```

Paste the token when prompted and press Enter. The value is not echoed.

```bash
npx wrangler secret list
```

Expected names after the Telegram steps: `ADMIN_TOKEN`, `TELEGRAM_BOT_TOKEN`, and optionally
`TELEGRAM_CHAT_ID`. Do not add these to `[vars]`; a plain var would be visible in the dashboard
and in the bundle.

`TELEGRAM_BOT_TOKEN` is set in step 11, after BotFather creates the bot.

---

## 11. Create and connect the Telegram bot

### 11.1 Create the bot

1. Open [@BotFather](https://t.me/botfather) in Telegram.
2. Send `/newbot`.
3. Choose a display name (for example `Orbital Watch`).
4. Choose a username ending in `bot` (for example `OrbitalWatchDemoBot`).
5. BotFather returns a token shaped like `4839574812:AAFD39kkdpWt3ywyRZergyOLMaJhac60qc`.
   Treat it as a password.

The token format and the `/newbot` flow are documented in the Telegram bot tutorial. The token
identifies the bot, not your Telegram account, and can be revoked at any time from BotFather.

### 11.2 Store the token as a Worker secret

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

Paste the token when prompted. `GET /api/health` exposes only `telegramConfigured: true/false`;
the token itself never reaches the browser.

### 11.3 Publish the bot username as a var

Edit `wrangler.toml`:

```toml
[vars]
APP_NAME = "Orbital Watch"
TELEGRAM_BOT_USERNAME = "OrbitalWatchDemoBot"   # no @
SOCRATES_STARS = "25544,48274,20580,33591,43013,40697"
```

Then redeploy so the var is uploaded:

```bash
npx wrangler deploy
```

This is optional but recommended: Settings uses it to show the correct bot link. Changing a
plain `[vars]` value requires a deploy; changing a secret does not.

### 11.4 Start the conversation

Open `https://t.me/<your_bot_username>` and press **Start** (or send `/start`).

This is mandatory. A bot cannot initiate a private conversation; `sendMessage` to a chat that
never contacted the bot fails with `chat not found` or `403 Forbidden`.

### 11.5 Find the chat id

**Recommended: in-app detection.** Open the deployed app, go to **Settings → Telegram**, and
press **Detect chat**. The button calls `POST /api/telegram/detect`, which reads the bot's
`getUpdates` feed and lists the chats that recently messaged it. Select yours; the numeric id
is filled in automatically.

**Manual fallback** (the token will appear in your shell history; prefer the in-app button):

```bash
TOKEN="<your bot token>"
curl -sS "https://api.telegram.org/bot$TOKEN/getUpdates" \
  | jq '.result[].message.chat | {id, title, username, first_name}'
```

Notes:

- Send `/start` again if the list is empty. Telegram only keeps updates for a limited window
  (about 24 hours).
- Private chats have positive ids; groups and channels have negative ids.
- If `getUpdates` returns `409 Conflict: can't use getUpdates method while webhook is active`,
  remove the webhook once: `curl -sS "https://api.telegram.org/bot$TOKEN/deleteWebhook"`.
  This project never sets a webhook, so this only happens if someone else did.

### 11.6 Link the chat and send a test

Paste the id into **Settings → Telegram → Chat ID** and press **Send test**. The button calls
`POST /api/telegram/test`; a message should arrive in Telegram within a second or two.

The chat id is stored per browser and sent to the server with the zone schedule
(`POST /api/watch`). It is not a global setting.

### 11.7 Groups and channels

- **Group:** add the bot to the group, then send `/start@<your_bot_username>` in the group.
  Detect the chat and use the negative id. With BotFather's default privacy mode, the bot only
  receives commands and mentions, which is enough for detection. Disable privacy mode from
  BotFather (`/setprivacy`) only if you need the bot to read ordinary group messages.
- **Channel:** add the bot as an administrator with permission to post. The detect endpoint
  also accepts `channel_post` updates.
- The application sends plain text with `parse_mode: "HTML"`; titles are HTML-escaped.

### 11.8 Optional global fallback

```bash
npx wrangler secret put TELEGRAM_CHAT_ID
```

This is a deployment-wide chat used by the cron for alerts that have no watch (space weather).
It is **not** a substitute for linking a chat in Settings: pass alerts are addressed to the chat
linked to their watch. The routing is:

| Alert | Chat selection | Notes |
|---|---|---|
| `pass` | `chat_id` stored on the watch (Settings) | no global fallback; remains pending if unlinked |
| `spaceweather` | every chat linked to a watch, plus `TELEGRAM_CHAT_ID` | at most 5 chats per cron run |
| `conjunction` | not produced by the current code | SOCRATES is display-only for now |

### 11.9 Local Telegram testing

For `pnpm dev`, create `.dev.vars` from the example:

```bash
cp .dev.vars.example .dev.vars
```

```dotenv
TELEGRAM_BOT_TOKEN=<your bot token>
TELEGRAM_CHAT_ID=
ADMIN_TOKEN=local-dev-admin
TELEGRAM_NOTIFICATIONS_ENABLED=true
```

`.dev.vars` is gitignored. The local Worker and the deployed Worker can use the same bot; the
detect endpoint uses `getUpdates`, not a webhook.

### 11.10 Stopping alerts

There are two independent controls:

- **This browser:** Settings → Telegram → **Pausar alertas**. It deletes this browser's pending
  alerts and stops scheduling new ones. The risk panel and the in-app feed keep working. Turn
  **Programar alertas en el servidor** back on (or unpause) to resume.
- **The whole deployment:** set `TELEGRAM_NOTIFICATIONS_ENABLED = "false"` in `wrangler.toml` and
  run `pnpm deploy`. The cron stops automatic Telegram sends for every watch; the in-app feed
  still records alerts. Set it back to `"true"` and redeploy to resume.

The deploy switch only affects automatic cron delivery. **Send test** and **Detect chat** still
work so the bot can be verified. There is deliberately no Telegram `/stop` command: the Worker
has no webhook or update poller, and a command would require one more moving part with its own
offset state. The deploy switch plus the Settings pause are deterministic and auditable.

`/api/health` reports both `telegramConfigured` and `telegramNotificationsEnabled`, so you can
confirm the deploy switch without opening the app.

---

## 12. Warm the cache and verify the deployment

### 12.1 Refresh the catalog

A fresh deployment serves the committed seed with `stale: true` until the first hourly cron or
a manual refresh. Refresh immediately:

```bash
BASE="https://orbital-watch.<your-subdomain>.workers.dev"
ADMIN_TOKEN="<the token from step 10>"

curl -sS -X POST "$BASE/api/admin/refresh" \
  -H "x-admin-token: $ADMIN_TOKEN" | jq
```

Expected: `catalog.ok: true` (or the catalog summary) and `weather: true`. A `401` means the
token is missing or wrong; a `500`/`502` points at KV, D1 or an upstream fetch.

### 12.2 Check the API

```bash
curl -sS "$BASE/api/health" | jq
curl -sS "$BASE/api/config" | jq
curl -sS "$BASE/api/catalog" | jq '{objects: (.catalog.objects|length), generatedAt: .catalog.generatedAt, stale}'
curl -sS "$BASE/api/spaceweather" | jq '.weather.scales'
curl -sS "$BASE/api/conjunctions?catnr=25544" | jq '.report.dataCurrentAsOf'
```

Expected:

- `health`: `ok: true`, `dbOk: true`, `catalogObjects` around 481, `telegramConfigured: true`
  (after step 11.2).
- `config`: `telegram.configured: true` and the bot username.
- `catalog`: `stale: false` after the refresh.
- `spaceweather`: R/S/G levels present.
- `conjunctions`: a cutoff date and a conjunction list (or an empty list).

`/api/health` is `no-store`, so it is the fastest way to confirm a secret took effect.
`/api/config` is served with a 300-second cache header; Settings may show Telegram as disabled
for up to five minutes after you set the secret.

### 12.3 Check the UI

Open the URL and confirm:

1. The globe shows objects moving and the catalog count is around 481.
2. The catalog is **not** marked `DATOS EN CACHÉ` after the refresh.
3. Selecting the ISS shows altitude near 420 km and speed near 7.66 km/s.
4. The orbit, ground track and footprint draw.
5. Passes for Potosí produce a list ordered by culmination; the quick-location row switches to
   Sucre, Oruro, Cochabamba, La Paz or Santa Cruz without typing coordinates.
6. Risk shows Kp, R/S/G and SOCRATES rows for the selected object.
7. Settings → Telegram → Detect chat → Send test delivers a message.
8. Passes → **Scan** → the notifier reports scheduled alerts.

Item 8 exercises the batched schedule replacement. If the notifier reports scheduled alerts, the
schedule reached D1; if not, check `wrangler tail` and the D1 troubleshooting rows.

### 12.4 Inspect D1

```bash
npx wrangler d1 execute DB --remote \
  --command "SELECT kind, severity, at, sent_at, title FROM alerts ORDER BY at ASC LIMIT 10;"

npx wrangler d1 execute DB --remote \
  --command "SELECT COUNT(*) AS total, SUM(sent_at IS NULL) AS pending FROM alerts;"

npx wrangler d1 execute DB --remote \
  --command "SELECT id, name, chat_id, created_at FROM watches;"
```

`sent_at IS NULL` means "not delivered yet", not "lost". The notifier only considers alerts in
the window `[now - 2 min, now + 15 min]`, so future rows stay pending by design.

### 12.5 Watch the cron

```bash
npx wrangler tail --format pretty
```

The Worker has two triggers:

- `*/15 * * * *` — deliver due alerts and warm the SOCRATES cache.
- `17 * * * *` — refresh the catalog when it is older than 6 hours.

There is no manual production endpoint that runs the notifier. To see it work, wait for a pass
within the 15-minute delivery window, or check the next quarter-hour boundary in `wrangler tail`.
Locally, the scheduled handler can be triggered with:

```bash
curl -sS http://localhost:8787/cdn-cgi/local/scheduled
```

---

## 13. Operations

### Update code

```bash
pnpm deploy
```

Secrets survive a deploy. Plain `[vars]` are replaced by the values in `wrangler.toml`. Do not
edit vars in the dashboard unless you also use `--keep-vars`; the next deploy would overwrite
them.

### Rotate secrets

```bash
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

For the bot token, revoke the old token in BotFather (`/revoke`) first if it may have leaked,
then update the secret.

### Remove a secret

```bash
npx wrangler secret delete TELEGRAM_CHAT_ID
```

### Delete the deployment

These commands are destructive and irreversible; they are included for cleanup, not for normal
operation.

```bash
npx wrangler delete orbital-watch
npx wrangler kv namespace delete --binding ORBIT
npx wrangler d1 delete DB
```

`wrangler delete` removes the Worker and its cron triggers. The KV namespace and D1 database
are separate resources and must be deleted explicitly. Export anything you need first.

---

## 14. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `wrangler` not found | using a global binary | use `npx wrangler` (local devDependency) |
| `You are not authenticated` | no OAuth session | `npx wrangler login` or `npx wrangler login --device` |
| Deploy fails mentioning a KV namespace | placeholder `id` in `wrangler.toml` | replace with the id from step 5 |
| Deploy fails mentioning D1 | placeholder `database_id` | replace with the UUID from step 6 |
| `/api/health` 500 | bindings or schema missing | `wrangler tail`, re-check IDs, apply migrations |
| `D1_ERROR: no such table: watches` | remote migrations not applied | `pnpm db:migrate` |
| `/` returns 404 under `wrangler dev` | asset manifest lost after a rebuild | restart `wrangler dev`; the files are fine |
| Catalog stays `stale: true` | admin refresh not run, or KV write failed | check the admin token; `wrangler tail`; retry once |
| CelesTrak returns `403` | fetching the same group more than once per 2 h | wait; the catalog carries the previous group forward |
| Settings still says Telegram disabled | `/api/config` 300 s cache or missing secret | check `/api/health`; wait five minutes |
| `chat not found` / `403` from Telegram | the chat never pressed `/start`, or the bot was removed | send `/start`; re-detect the chat |
| Detect chat returns an empty list | no recent update, or a webhook is set | send `/start` again; `deleteWebhook` if the API reports 409 |
| Send test fails with 503 | `TELEGRAM_BOT_TOKEN` is missing | set the secret and check `/api/health` |
| No pass alerts in D1 | schedule request failed or zone rejected | check `wrangler tail`; confirm the app reports scheduled alerts; review `POST /api/watch` validation |
| Alerts exist but are not delivered | no chat linked to the watch, cron not running, or outside the window | link the chat in Settings, check `sent_at`, `wrangler tail` |
| Group chat linked but nothing arrives; detect lists it anyway (older builds) | the basic group was migrated to a supergroup: same title, new id (`-100…`) | re-detect and pick the chat again — since `fix: detect filters undeliverable chats`, dead chats disappear from the list; verify with Send test |
| `Worker exceeded CPU limits` | an unusually expensive request | check `wrangler tail`; the free plan allows 10 ms per invocation |
| KV write limit hit | repeated admin refreshes | the free plan allows 1,000 writes/day; refresh once |

---

## 15. Current free-tier limits (checked 2026-12-07)

| Resource | Workers Free | Notes for this project |
|---|---|---|
| Worker requests | 100,000/day, resets at 00:00 UTC | the SPA is static; API calls are a small fraction |
| CPU per invocation | 10 ms | no SGP4 or pass planning in the Worker |
| Cron triggers | 5 per account | this project uses 2 |
| Static asset files | 20,000 per Worker version, 25 MiB each | the SPA is far below this |
| Worker size | 64 MiB uncompressed | the dry-run bundle is ~271 KiB |
| KV reads | 100,000/day | catalog, SOCRATES and SWPC checks |
| KV writes | 1,000/day | catalog and weather refreshes |
| KV storage | 1 GB | the catalog is a few tens of KB |
| D1 rows read | 5,000,000/day | well below the budget |
| D1 rows written | 100,000/day | 60 rows per scheduled zone, deduplicated |
| D1 storage | 5 GB total, 500 MB per database, 10 databases | the schema is tiny |
| **D1 queries per invocation** | **50** | `/api/watch` replaces the pending schedule in one batch; keep it that way |
| Subrequests per invocation | 50 | upstream fetches and D1 queries must fit |

---

## Appendix A — full command sequence

```bash
# 0. from the repository root, clean tree
git status

# 1. pre-flight
pnpm install
pnpm check
pnpm test
pnpm build
npx wrangler deploy --dry-run --outdir /tmp/ow

# 2. authenticate
npx wrangler login
npx wrangler whoami

# 3. bindings
npx wrangler kv namespace create ORBIT       # copy the id
npx wrangler d1 create orbital-watch         # copy the database_id

# 4. edit wrangler.toml: replace the two placeholder ids
#    [[kv_namespaces]] id = "..."
#    [[d1_databases]]  database_id = "..."

# 5. schema
pnpm db:migrate
npx wrangler d1 migrations list DB --remote

# 6. first deploy (creates the Worker and prints the URL)
pnpm deploy

# 7. secrets
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret list

# 8. bot username
#    edit wrangler.toml: TELEGRAM_BOT_USERNAME = "YourBot"
npx wrangler deploy

# 9. warm the cache
BASE="https://orbital-watch.<your-subdomain>.workers.dev"
curl -sS -X POST "$BASE/api/admin/refresh" -H "x-admin-token: <ADMIN_TOKEN>" | jq

# 10. verify
curl -sS "$BASE/api/health" | jq
curl -sS "$BASE/api/catalog" | jq '{objects: (.catalog.objects|length), stale}'

# 11. in the browser: Settings → Telegram → Detect chat → Send test
#     Passes → zone → Scan → confirm the notifier reports scheduled alerts
```

---

## Sources

Checked 2026-12-07. Cloudflare pages show their own `dateModified`; limits may change.

- Workers limits (CPU, requests, cron, static assets, subrequests):
  <https://developers.cloudflare.com/workers/platform/limits/> (modified 2026-11-25)
- D1 limits (rows, storage, databases, **50 queries/invocation on Free**):
  <https://developers.cloudflare.com/d1/platform/limits/> (modified 2026-11-30)
- D1 pricing (5M rows read/day, 100k rows written/day, 5 GB free):
  <https://developers.cloudflare.com/d1/platform/pricing/> (modified 2026-10-30)
- Workers KV limits (100k reads/day, 1k writes/day, 1 GB):
  <https://developers.cloudflare.com/kv/platform/limits/> (modified 2026-10-30)
- Worker secrets (`.dev.vars`, `wrangler secret put`, `--secrets-file`):
  <https://developers.cloudflare.com/workers/configuration/secrets/> (modified 2026-11-30)
- Telegram bot tutorial (token format, `/newbot`, bots cannot initiate chats):
  <https://core.telegram.org/bots/tutorial>
- Telegram bot features (commands, privacy mode, groups):
  <https://core.telegram.org/bots/features>
- Telegram Bot API (`getUpdates`, `sendMessage`, `deleteWebhook`):
  <https://core.telegram.org/bots/api>
- Wrangler 4.171.0 command help, verified locally with `npx wrangler <command> --help`.

---

## Related documents

- [`BUSINESS_RULES.md`](BUSINESS_RULES.md) — rules, thresholds, API contract and acceptance.
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — how the system works.
- [`PROJECT_STATUS.md`](PROJECT_STATUS.md) — current state, pending work and risk register.
- [`../AGENTS.md`](../AGENTS.md) — working contract for contributors and agents.
