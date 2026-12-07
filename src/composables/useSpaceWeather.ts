import { computed, ref, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { api } from '@/lib/api'
import type { SpaceWeather } from '@shared/types'

const weather = ref<SpaceWeather | null>(null)
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
let started = false

async function load(): Promise<void> {
  if (status.value === 'idle') status.value = 'loading'
  try {
    const response = await api.spaceWeather()
    weather.value = response.weather
    status.value = response.weather ? 'ready' : 'error'
  } catch {
    status.value = weather.value ? 'ready' : 'error'
  }
}

export function useSpaceWeather() {
  if (!started) {
    started = true
    void load()
    useIntervalFn(load, 5 * 60_000)
  }

  const kpNow = computed(() => weather.value?.kp.at(-1)?.kp ?? null)
  const kpMax = computed(() => {
    const samples = weather.value?.kp ?? []
    const cutoff = Date.now() - 24 * 3_600_000
    const recent = samples.filter((sample) => Date.parse(sample.time) >= cutoff)
    return recent.length ? Math.max(...recent.map((sample) => sample.kp)) : null
  })
  const level = computed(() => {
    const scales = weather.value?.scales
    if (!scales) return 0
    return Math.max(scales.R.level, scales.S.level, scales.G.level)
  })

  watch(weather, () => {
    if (status.value !== 'ready' && weather.value) status.value = 'ready'
  })

  return { weather, status, kpNow, kpMax, level, refresh: load }
}
