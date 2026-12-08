import { ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { api } from '@/lib/api'
import type { Pass, Watch } from '@shared/types'
import { alertsPaused, autoSchedule, chatId, watchId, zone } from './useApp'
import { usePasses } from './usePasses'

const status = ref<'idle' | 'syncing' | 'synced' | 'error'>('idle')
const scheduled = ref(0)
const lastSyncAt = ref<number | null>(null)
const error = ref<string | null>(null)

let started = false
let seq = 0

async function syncNow(passes: Pass[]): Promise<void> {
  if (alertsPaused.value) return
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

async function stopSchedule(): Promise<void> {
  seq += 1
  scheduled.value = 0
  lastSyncAt.value = null
  status.value = 'idle'
  error.value = null
  try {
    await api.deleteWatch(watchId.value)
  } catch {
    // Offline or already deleted: the local state is still paused.
  }
}

export function useNotifier() {
  const { passes } = usePasses()
  if (!started) {
    started = true
    watch(alertsPaused, (paused) => {
      if (paused) void stopSchedule()
    }, { immediate: true })
    watch(autoSchedule, (enabled) => {
      if (!enabled) void stopSchedule()
    })
    const run = useDebounceFn(() => {
      if (!alertsPaused.value && autoSchedule.value) void syncNow(passes.value)
    }, 1200)
    watch([passes, chatId, autoSchedule, () => zone.value.name, alertsPaused], run)
  }
  return { status, scheduled, lastSyncAt, error, syncNow: () => syncNow(passes.value) }
}
