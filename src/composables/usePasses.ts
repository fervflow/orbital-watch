import { ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { orbitCompute } from './useOrbit'
import { zone } from './useApp'
import { useCatalog } from './useCatalog'
import { isSpentStage } from '@shared/naming'
import type { Pass } from '@shared/types'

const HORIZON_HOURS = 12
const STEP_SECONDS = 90

const passes = ref<Pass[]>([])
const scanning = ref(false)
const error = ref<string | null>(null)
const lastScanAt = ref<number | null>(null)
const scannedCount = ref(0)

let requestSeq = 0
let started = false

async function scan(): Promise<void> {
  const catalog = useCatalog().catalog.value
  if (!catalog?.objects.length) return
  const seq = (requestSeq += 1)
  scanning.value = true
  error.value = null
  try {
    await orbitCompute.ensureReady(catalog.objects)
    const result = await orbitCompute.passes({
      t: Date.now(),
      zone: zone.value,
      horizonHours: HORIZON_HOURS,
      stepSeconds: STEP_SECONDS,
      minElevation: zone.value.minElevation,
      includeDebris: false,
    })
    if (seq !== requestSeq) return
    passes.value = result.passes.filter((pass) => !isSpentStage(pass.name))
    scannedCount.value = result.scanned
    lastScanAt.value = Date.now()
  } catch (cause) {
    if (seq === requestSeq) error.value = cause instanceof Error ? cause.message : 'pass scan failed'
  } finally {
    if (seq === requestSeq) scanning.value = false
  }
}

export function usePasses() {
  if (!started) {
    started = true
    const run = useDebounceFn(() => void scan(), 500)
    watch(
      () => [zone.value.lat, zone.value.lon, zone.value.radiusKm, zone.value.minElevation, useCatalog().catalog.value?.generatedAt],
      run,
      { immediate: true },
    )
  }
  return { passes, scanning, error, lastScanAt, scannedCount, scan }
}

export { HORIZON_HOURS }
