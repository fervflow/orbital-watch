import { APP_VERSION, DATA_SOURCES, DEFAULT_ZONE, MAX_WATCHES } from '../shared/constants'
import type { CatalogResponse, SpaceWeather } from '../shared/types'
import { scheduled } from './cron'
import type { Env } from './env'
import { readCatalog, refreshCatalog } from './lib/catalog'
import {
  countWatches,
  deleteWatch,
  findWatch,
  listAlerts,
  replaceWatchPassAlerts,
  upsertWatch,
} from './lib/db'
import { edgeCache, errorResponse, jsonResponse, readJson } from './lib/http'
import { getConjunctions } from './lib/socrates'
import { getSpaceWeather } from './lib/spaceweather'
import { detectChats, sendTelegram, telegramConfigured, telegramNotificationsEnabled } from './lib/telegram'
import { asChatId, passAlert, sanitizePasses, sanitizeWatch } from './lib/validate'

const API_PREFIX = '/api/'

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers)
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'strict-origin-when-cross-origin')
  headers.set('permissions-policy', 'geolocation=(self), camera=(), microphone=()')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function methodNotAllowed(allowed: string[]): Response {
  return jsonResponse({ error: 'method_not_allowed' }, { status: 405, headers: { allow: allowed.join(', ') } })
}

async function handleApi(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = url
  const method = request.method

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        allow: 'GET, POST, DELETE, OPTIONS',
        'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
        'access-control-allow-headers': 'content-type, x-admin-token',
      },
    })
  }

  if (pathname === '/api/health') {
    if (method !== 'GET') return methodNotAllowed(['GET'])
    let dbOk = false
    try {
      await env.DB.prepare('SELECT 1').first()
      dbOk = true
    } catch {
      dbOk = false
    }
    const { catalog, stale } = await readCatalog(env)
    return jsonResponse({
      ok: dbOk,
      version: APP_VERSION,
      dbOk,
      telegramConfigured: telegramConfigured(env),
      telegramNotificationsEnabled: telegramNotificationsEnabled(env),
      catalogObjects: catalog.objects.length,
      catalogGeneratedAt: catalog.generatedAt,
      catalogStale: stale,
      now: new Date().toISOString(),
    })
  }

  if (pathname === '/api/config') {
    if (method !== 'GET') return methodNotAllowed(['GET'])
    return jsonResponse(
      {
        appName: env.APP_NAME || 'Orbital Watch',
        version: APP_VERSION,
        telegram: {
          configured: telegramConfigured(env),
          notificationsEnabled: telegramNotificationsEnabled(env),
          botUsername: env.TELEGRAM_BOT_USERNAME || null,
        },
        defaults: { zone: DEFAULT_ZONE },
        sources: DATA_SOURCES,
        limits: { maxWatches: MAX_WATCHES, scheduledPasses: 60 },
      },
      { cacheSeconds: 300 },
    )
  }

  if (pathname === '/api/catalog') {
    if (method !== 'GET') return methodNotAllowed(['GET'])
    return edgeCache(request, ctx, 300, async () => {
      const { catalog, stale } = await readCatalog(env)
      const payload: CatalogResponse = { catalog, servedAt: new Date().toISOString(), stale }
      return jsonResponse(payload, { cacheSeconds: 300 })
    })
  }

  if (pathname === '/api/spaceweather') {
    if (method !== 'GET') return methodNotAllowed(['GET'])
    return edgeCache(request, ctx, 120, async () => {
      const weather: SpaceWeather | null = await getSpaceWeather(env)
      return jsonResponse({ weather }, { cacheSeconds: 120 })
    })
  }

  if (pathname === '/api/conjunctions') {
    if (method !== 'GET') return methodNotAllowed(['GET'])
    const catnr = Number(url.searchParams.get('catnr'))
    if (!Number.isInteger(catnr) || catnr < 1 || catnr > 400_000) {
      return errorResponse(400, 'invalid_catnr', 'catnr must be an integer between 1 and 400000')
    }
    return edgeCache(request, ctx, 600, async () => {
      const report = await getConjunctions(env, catnr)
      if (!report) return errorResponse(502, 'socrates_unavailable')
      return jsonResponse({ report }, { cacheSeconds: 600 })
    })
  }

  if (pathname === '/api/alerts') {
    if (method !== 'GET') return methodNotAllowed(['GET'])
    const requested = Number(url.searchParams.get('limit') ?? 50)
    const limit = Number.isFinite(requested) ? Math.min(100, Math.max(1, Math.trunc(requested))) : 50
    const alerts = await listAlerts(env, limit)
    return jsonResponse({ alerts })
  }

  if (pathname === '/api/watch') {
    if (method !== 'POST') return methodNotAllowed(['POST'])
    const body = await readJson<{ watch?: unknown; passes?: unknown }>(request)
    const watch = sanitizeWatch(body?.watch)
    if (!watch) return errorResponse(400, 'invalid_watch', 'watch payload failed validation')

    const existing = await findWatch(env, watch.id)
    if (!existing && (await countWatches(env)) >= MAX_WATCHES) {
      return errorResponse(429, 'watch_limit_reached', `at most ${MAX_WATCHES} watches are supported`)
    }

    await upsertWatch(env, watch)
    const passes = sanitizePasses(body?.passes)
    const scheduled = await replaceWatchPassAlerts(env, watch.id, passes.map((pass) => passAlert(pass, watch)))
    return jsonResponse({ watch, scheduled, evaluated: passes.length })
  }

  const watchMatch = pathname.match(/^\/api\/watch\/([A-Za-z0-9_-]{4,64})$/)
  if (watchMatch) {
    if (method !== 'DELETE') return methodNotAllowed(['DELETE'])
    await deleteWatch(env, watchMatch[1] as string)
    return jsonResponse({ ok: true })
  }

  if (pathname === '/api/telegram/detect') {
    if (method !== 'POST') return methodNotAllowed(['POST'])
    const chats = await detectChats(env)
    return jsonResponse({ configured: telegramConfigured(env), chats })
  }

  if (pathname === '/api/telegram/test') {
    if (method !== 'POST') return methodNotAllowed(['POST'])
    const body = await readJson<{ chatId?: unknown }>(request)
    const chatId = asChatId(body?.chatId)
    if (!chatId) return errorResponse(400, 'invalid_chat_id')
    if (!telegramConfigured(env)) return errorResponse(503, 'telegram_not_configured')
    const ok = await sendTelegram(
      env,
      chatId,
      '✅ <b>Orbital Watch</b> is linked to this chat. Pass and space-weather alerts will arrive here.',
    )
    return jsonResponse({ ok })
  }

  if (pathname === '/api/admin/refresh') {
    if (method !== 'POST') return methodNotAllowed(['POST'])
    const token = request.headers.get('x-admin-token') ?? url.searchParams.get('token')
    if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) return errorResponse(401, 'unauthorized')
    const catalog = await refreshCatalog(env)
    const weather = await getSpaceWeather(env)
    return jsonResponse({ catalog, weather: Boolean(weather) })
  }

  return errorResponse(404, 'not_found', `no route for ${pathname}`)
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (!url.pathname.startsWith(API_PREFIX)) {
      return env.ASSETS.fetch(request)
    }

    try {
      return withSecurityHeaders(await handleApi(request, url, env, ctx))
    } catch (error) {
      const detail = error instanceof Error ? error.message : undefined
      return withSecurityHeaders(errorResponse(500, 'internal_error', detail))
    }
  },
  scheduled,
} satisfies ExportedHandler<Env>
