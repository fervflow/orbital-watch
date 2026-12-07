import seedCatalog from '../seed.json'
import { buildCatalog } from '../../shared/celestrak'
import type { Catalog } from '../../shared/types'
import type { Env } from '../env'
import { fetchText } from './http'

const CATALOG_KEY = 'catalog:v3'
const CATALOG_TTL_SECONDS = 60 * 60 * 24 * 14
const STALE_AFTER_MS = 12 * 3_600_000

const seed = seedCatalog as unknown as Catalog

export interface CatalogRead {
  catalog: Catalog
  stale: boolean
}

export async function readCatalog(env: Env): Promise<CatalogRead> {
  try {
    const stored = (await env.ORBIT.get(CATALOG_KEY, 'json')) as Catalog | null
    if (stored?.objects?.length) {
      const age = Date.now() - Date.parse(stored.generatedAt)
      return { catalog: stored, stale: !Number.isFinite(age) || age > STALE_AFTER_MS }
    }
  } catch {
    // KV is optional at development time; fall through to the bundled seed.
  }
  return { catalog: seed, stale: true }
}

export async function refreshCatalogIfStale(env: Env, maxAgeMs = 6 * 3_600_000): Promise<RefreshResult> {
  try {
    const current = (await env.ORBIT.get(CATALOG_KEY, 'json')) as Catalog | null
    const generatedAt = current ? Date.parse(current.generatedAt) : Number.NaN
    if (current && Number.isFinite(generatedAt) && Date.now() - generatedAt < maxAgeMs) {
      return { ok: true, objects: current.objects.length, generatedAt: current.generatedAt, detail: 'fresh' }
    }
  } catch {
    // Fall through to a full refresh.
  }
  return refreshCatalog(env)
}

export interface RefreshResult {
  ok: boolean
  objects: number
  generatedAt: string
  detail?: string
}

export async function refreshCatalog(env: Env): Promise<RefreshResult> {
  let previous: Catalog | null = null
  try {
    previous = (await env.ORBIT.get(CATALOG_KEY, 'json')) as Catalog | null
  } catch {
    previous = null
  }

  const catalog = await buildCatalog(
    async (url) => {
      try {
        return await fetchText(url, 25_000)
      } catch {
        // CelesTrak answers 403 when a group is polled faster than its 2h
        // cadence. buildCatalog carries the previous elements forward.
        return null
      }
    },
    { previous: previous ?? undefined },
  )

  if (catalog.objects.length === 0) {
    return { ok: false, objects: 0, generatedAt: catalog.generatedAt, detail: 'upstream returned no usable objects' }
  }

  await env.ORBIT.put(CATALOG_KEY, JSON.stringify(catalog), { expirationTtl: CATALOG_TTL_SECONDS })
  return { ok: true, objects: catalog.objects.length, generatedAt: catalog.generatedAt }
}
