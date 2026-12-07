import { ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { api } from '@/lib/api'
import type { ConjunctionReport } from '@shared/types'

const cache = new Map<number, ConjunctionReport>()
const report = ref<ConjunctionReport | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
let current: number | null = null

async function load(catnr: number, force = false): Promise<void> {
  current = catnr
  const cached = cache.get(catnr)
  if (cached && !force) {
    report.value = cached
    error.value = null
    return
  }

  loading.value = true
  error.value = null
  try {
    const response = await api.conjunctions(catnr)
    if (current !== catnr) return
    cache.set(catnr, response.report)
    report.value = response.report
  } catch (cause) {
    if (current === catnr) {
      report.value = null
      error.value = cause instanceof Error ? cause.message : 'conjunction request failed'
    }
  } finally {
    if (current === catnr) loading.value = false
  }
}

export function useConjunctions() {
  useIntervalFn(() => {
    if (current !== null) void load(current, true)
  }, 10 * 60_000)

  return { report, loading, error, load }
}
