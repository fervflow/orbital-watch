import { haversineKm } from './geo'
import { observeAt, type SatRec } from './orbital'
import type { Pass, Zone } from './types'

export interface PassPredictionOptions {
  horizonHours?: number
  stepSeconds?: number
  minElevation?: number
  maxPasses?: number
  /** Display name attached to each pass (defaults to an empty string). */
  name?: string
}

interface DraftPass {
  rise: number
  peak: number
  peakElevation: number
  set: number
}

const MAX_PEAK_REFINEMENTS = 18

/**
 * Predicts passes over a geofence by sampling elevation and refining the
 * rise/set crossings with bisection and the culmination with ternary search.
 *
 * Accuracy is bounded by SGP4 + element age, not by this routine: crossings
 * are resolved to roughly one second.
 */
export function predictPasses(
  rec: SatRec,
  zone: Zone,
  from: Date,
  options: PassPredictionOptions = {},
): Pass[] {
  const horizonHours = options.horizonHours ?? 12
  const stepSeconds = options.stepSeconds ?? 90
  const minElevation = options.minElevation ?? zone.minElevation ?? 10
  const maxPasses = options.maxPasses ?? 30
  const stepMs = stepSeconds * 1000
  const start = from.getTime()
  const end = start + horizonHours * 3_600_000

  const observationAt = (time: number) => observeAt(rec, new Date(time), zone)
  const elevationAt = (time: number): number => observationAt(time)?.look.elevation ?? -90

  const above = (time: number): boolean => elevationAt(time) >= minElevation

  const refineCrossing = (low: number, high: number): number => {
    let a = low
    let b = high
    const stateAtLow = above(a)
    for (let i = 0; i < 24; i += 1) {
      const mid = (a + b) / 2
      if (above(mid) === stateAtLow) a = mid
      else b = mid
    }
    return (a + b) / 2
  }

  const refinePeak = (around: number): { time: number; elevation: number } => {
    let low = Math.max(start, around - stepMs)
    let high = Math.min(end, around + stepMs)
    for (let i = 0; i < MAX_PEAK_REFINEMENTS; i += 1) {
      const third = (high - low) / 3
      const m1 = low + third
      const m2 = high - third
      if (elevationAt(m1) < elevationAt(m2)) low = m1
      else high = m2
    }
    const time = (low + high) / 2
    return { time, elevation: elevationAt(time) }
  }

  const finalize = (draft: DraftPass): Pass | null => {
    const peakRefined = refinePeak(draft.peak)
    const rise = observationAt(draft.rise)
    const peak = observationAt(peakRefined.time)
    const set = observationAt(draft.set)
    if (!rise || !peak || !set) return null

    return {
      satId: Number(rec.satnum),
      name: options.name ?? '',
      rise: draft.rise,
      peak: peakRefined.time,
      set: draft.set,
      maxElevation: peakRefined.elevation,
      minRangeKm: peak.look.rangeKm,
      riseAzimuth: rise.look.azimuth,
      peakAzimuth: peak.look.azimuth,
      setAzimuth: set.look.azimuth,
      visible: peak.state.sunlit,
      overhead: haversineKm({ lat: peak.state.lat, lon: peak.state.lon }, zone) <= zone.radiusKm,
    }
  }

  const passes: Pass[] = []
  let previousTime = start
  let previousElevation = elevationAt(previousTime)
  let inPass = false
  let draft: DraftPass = { rise: 0, peak: 0, peakElevation: -90, set: 0 }

  for (let time = start + stepMs; time <= end; time += stepMs) {
    const elevation = elevationAt(time)

    if (!inPass && previousElevation < minElevation && elevation >= minElevation) {
      inPass = true
      draft = {
        rise: refineCrossing(previousTime, time),
        peak: time,
        peakElevation: elevation,
        set: 0,
      }
    } else if (inPass) {
      if (elevation > draft.peakElevation) {
        draft.peakElevation = elevation
        draft.peak = time
      }
      if (previousElevation >= minElevation && elevation < minElevation) {
        draft.set = refineCrossing(previousTime, time)
        const pass = finalize(draft)
        if (pass) passes.push(pass)
        inPass = false
        if (passes.length >= maxPasses) break
      }
    }

    previousTime = time
    previousElevation = elevation
  }

  // A pass that is still in progress when the horizon closes is reported with
  // the horizon as its set time rather than dropped.
  if (inPass) {
    draft.set = end
    const pass = finalize(draft)
    if (pass && passes.length < maxPasses) passes.push(pass)
  }

  return passes.sort((a, b) => a.rise - b.rise)
}

/** Convenience: the next pass within a short rolling window. */
export function nextPass(
  rec: SatRec,
  zone: Zone,
  from: Date,
  windowMinutes = 20,
  minElevation = zone.minElevation,
): Pass | null {
  const passes = predictPasses(rec, zone, from, {
    horizonHours: windowMinutes / 60,
    stepSeconds: 30,
    minElevation,
    maxPasses: 1,
  })
  return passes[0] ?? null
}
