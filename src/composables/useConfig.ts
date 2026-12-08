import { computed, ref } from 'vue'
import { api, type AppConfig } from '@/lib/api'

const config = ref<AppConfig | null>(null)
const error = ref<string | null>(null)
let started = false

async function load(): Promise<void> {
  try {
    config.value = await api.config()
    error.value = null
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'config request failed'
  }
}

export function useConfig() {
  if (!started) {
    started = true
    void load()
  }
  return {
    config,
    error,
    telegramReady: computed(() => config.value?.telegram.configured ?? false),
    notificationsEnabled: computed(() => config.value?.telegram.notificationsEnabled ?? true),
    botUsername: computed(() => config.value?.telegram.botUsername ?? null),
    refresh: load,
  }
}

