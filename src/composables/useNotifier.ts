import { ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { api } from '@/lib/api'
import type { Pass, Watch } from '@shared/types'
import { autoSchedule, chatId, watchId, zone } from './useApp'
import { usePasses } from './usePasses'

const status = ref<'idle' | 'syncing' | 'synced' | 'error'>('idle')
const scheduled = ref(0)
const lastSyncAt = ref<number | null>(null)
const error = ref<string | null>(null)

let started = false
let seq = 0

async function syncNow(passes: Pass[]): Promise<void> {
  const upcoming = passes.filter((pass) => pass.peak > Date.now() - 60_000).slice(0, 60)
  if (upcoming.length === 0) return

  const current = (seq += 1)
  status.value = 'syncing'
  error.value = null

  const watchRecord: Watch = {
    id: watchId.value,
    name: zone.value.name,
    lat: zone.value.lat,
    lon: zone.value.lon,
    radiusKm: zone.value.radiusKm,
    minElevation: zone.value.minElevation,
    chatId: chatId.value.trim() || null,
    createdAt: new Date().toISOString(),
  }

  try {
    const result = await api.saveWatch(watchRecord, upcoming)
    if (current !== seq) return
    scheduled.value = upcoming.length
    lastSyncAt.value = Date.now()
    status.value = 'synced'
    void result
  } catch (cause) {
    if (current !== seq) return
    status.value = 'error'
    error.value = cause instanceof Error ? cause.message : 'schedule failed'
  }
}

export function useNotifier() {
  const { passes } = usePasses()
  if (!started) {
    started = true
    const run = useDebounceFn(() => {
      if (autoSchedule.value) void syncNow(passes.value)
    }, 1200)
    watch([passes, chatId, autoSchedule, () => zone.value.name], run)
  }
  return { status, scheduled, lastSyncAt, error, syncNow: () => syncNow(passes.value) }
}
