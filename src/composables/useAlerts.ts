import { ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { api } from '@/lib/api'
import type { AlertRecord } from '@shared/types'

const alerts = ref<AlertRecord[]>([])
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const fresh = ref<AlertRecord[]>([])
const seen = new Set<string>()
let started = false
let primed = false

async function load(): Promise<void> {
  if (status.value === 'idle') status.value = 'loading'
  try {
    const response = await api.alerts(60)
    alerts.value = response.alerts
    status.value = 'ready'

    const newcomers = response.alerts.filter((alert) => !seen.has(alert.id))
    for (const alert of response.alerts) seen.add(alert.id)
    if (primed && newcomers.length > 0) {
      fresh.value = newcomers.slice(0, 3)
      window.setTimeout(() => {
        fresh.value = []
      }, 6500)
    }
    primed = true
  } catch {
    status.value = alerts.value.length ? 'ready' : 'error'
  }
}

export function useAlerts() {
  if (!started) {
    started = true
    void load()
    useIntervalFn(load, 60_000)
  }
  return { alerts, status, fresh, refresh: load }
}
