import { computed } from 'vue'
import { useCatalog } from './useCatalog'
import { useSimulation } from './useSimulation'
import { app } from './useApp'
import { orbitalClass, meanAltitudeKm, orbitalPeriodMin } from '@shared/orbital'

export interface Telemetry {
  lat: number
  lon: number
  altKm: number
  speedKmS: number
  sunlit: boolean
}

export function useTelemetry() {
  const { catalog } = useCatalog()
  const { positions } = useSimulation()

  const selected = computed(() => catalog.value?.objects.find((object) => object.id === app.selectedId) ?? null)

  const telemetry = computed<Telemetry | null>(() => {
    const objects = catalog.value?.objects
    const buffer = positions.value
    if (!objects || !buffer || app.selectedId === null) return null
    const index = objects.findIndex((object) => object.id === app.selectedId)
    if (index < 0) return null
    const offset = index * 5
    const lat = buffer[offset]
    if (lat === undefined || Number.isNaN(lat)) return null
    return {
      lat,
      lon: buffer[offset + 1] as number,
      altKm: buffer[offset + 2] as number,
      speedKmS: buffer[offset + 3] as number,
      sunlit: buffer[offset + 4] === 1,
    }
  })

  const derived = computed(() => {
    const object = selected.value
    if (!object) return null
    return {
      orbitClass: orbitalClass(object.omm),
      meanAltitude: meanAltitudeKm(object.omm),
      period: orbitalPeriodMin(object.omm),
      epoch: object.omm.EPOCH,
      inclination: object.omm.INCLINATION,
      eccentricity: object.omm.ECCENTRICITY,
    }
  })

  return { selected, telemetry, derived }
}
