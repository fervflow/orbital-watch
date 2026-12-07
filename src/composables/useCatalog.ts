import { shallowRef, ref } from 'vue'
import { api } from '@/lib/api'
import type { Catalog } from '@shared/types'

const CACHE_KEY = 'ow:catalog:v3'
const CACHE_TTL_MS = 12 * 3_600_000

interface CachedCatalog {
  savedAt: number
  catalog: Catalog
}

const catalog = shallowRef<Catalog | null>(null)
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const error = ref<string | null>(null)
const stale = ref(false)
const servedAt = ref<string | null>(null)
let started = false
let inflight: Promise<void> | null = null

function readCache(): Catalog | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedCatalog
    if (!parsed.catalog?.objects?.length) return null
    if (Date.now() - parsed.savedAt > CACHE_TTL_MS * 2) return null
    return parsed.catalog
  } catch {
    return null
  }
}

function writeCache(value: Catalog): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), catalog: value } satisfies CachedCatalog))
  } catch {
    // Quota exceeded: the app still works from memory.
  }
}

async function load(): Promise<void> {
  if (inflight) return inflight
  inflight = (async () => {
    if (!catalog.value) {
      const cached = readCache()
      if (cached) {
        catalog.value = cached
        status.value = 'ready'
        stale.value = true
      }
    }
    if (!catalog.value) status.value = 'loading'

    try {
      const response = await api.catalog()
      catalog.value = response.catalog
      servedAt.value = response.servedAt
      stale.value = response.stale
      status.value = 'ready'
      error.value = null
      writeCache(response.catalog)
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'catalog request failed'
      if (!catalog.value) status.value = 'error'
    } finally {
      inflight = null
    }
  })()
  return inflight
}

export function useCatalog() {
  if (!started) {
    started = true
    void load()
  }
  return { catalog, status, error, stale, servedAt, refresh: load }
}
