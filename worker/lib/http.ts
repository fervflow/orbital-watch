const USER_AGENT = 'OrbitalWatch/1.0 (educational satellite-awareness project)'

export function jsonResponse(data: unknown, init: ResponseInit & { cacheSeconds?: number } = {}): Response {
  const headers = new Headers(init.headers)
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'strict-origin-when-cross-origin')
  if (init.cacheSeconds !== undefined) {
    headers.set('cache-control', `public, max-age=${init.cacheSeconds}, s-maxage=${init.cacheSeconds}`)
  } else {
    headers.set('cache-control', 'no-store')
  }
  return new Response(JSON.stringify(data), { ...init, headers })
}

export function errorResponse(status: number, error: string, detail?: string): Response {
  return jsonResponse(detail ? { error, detail } : { error }, { status })
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T
  } catch {
    return null
  }
}

export async function fetchText(url: string, timeoutMs = 20_000): Promise<string> {
  const response = await fetch(url, {
    headers: {
      'user-agent': USER_AGENT,
      accept: 'text/csv,text/plain,text/html,application/json;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`Upstream ${response.status} for ${url}`)
  return response.text()
}

export async function fetchJson(url: string, timeoutMs = 15_000): Promise<unknown> {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`Upstream ${response.status} for ${url}`)
  return response.json()
}

/**
 * Edge cache in front of an expensive route. Cache API storage is free and
 * per-colo, so repeated views never reach KV or the upstream provider.
 */
export async function edgeCache(
  request: Request,
  ctx: ExecutionContext,
  ttlSeconds: number,
  load: () => Promise<Response>,
): Promise<Response> {
  if (request.method !== 'GET') return load()
  const cache = caches.default
  const hit = await cache.match(request)
  if (hit) {
    const response = new Response(hit.body, hit)
    response.headers.set('x-edge-cache', 'HIT')
    return response
  }

  const response = await load()
  if (response.ok) {
    const stored = response.clone()
    const headers = new Headers(stored.headers)
    headers.set('cache-control', `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`)
    ctx.waitUntil(cache.put(request, new Response(stored.body, { status: stored.status, headers })))
  }
  return response
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}
