import { describe, expect, it } from 'vitest'
import issOmm from './fixtures/iss-omm.json'
import { createSatrec, stateAt } from '@shared/orbital'
import { predictPasses } from '@shared/passes'
import type { Omm, Zone } from '@shared/types'

const omm = issOmm as Omm

describe('pass prediction', () => {
  it('finds an overhead pass when the observer sits under the satellite', () => {
    const rec = createSatrec(omm)
    const when = new Date('2026-12-06T21:00:00Z')
    const state = stateAt(rec, when)
    expect(state).not.toBeNull()
    if (!state) return

    const zone: Zone = {
      id: 'test',
      name: 'Under the ISS',
      lat: state.lat,
      lon: state.lon,
      radiusKm: 50,
      minElevation: 0,
    }

    const passes = predictPasses(rec, zone, new Date(when.getTime() - 3 * 3_600_000), {
      horizonHours: 6,
      stepSeconds: 60,
      minElevation: 0,
      name: omm.OBJECT_NAME,
    })

    expect(passes.length).toBeGreaterThan(0)
    const overhead = passes.find((pass) => pass.peak >= when.getTime() - 15 * 60_000 && pass.peak <= when.getTime() + 15 * 60_000)
    expect(overhead).toBeDefined()
    expect(overhead?.maxElevation).toBeGreaterThan(85)
    expect(overhead?.name).toBe(omm.OBJECT_NAME)
    expect(overhead?.overhead).toBe(true)
  })

  it('orders rise < peak < set and keeps azimuths in range', () => {
    const rec = createSatrec(omm)
    const zone: Zone = { id: 'z', name: 'SCZ', lat: -17.7833, lon: -63.1821, radiusKm: 50, minElevation: 10 }
    const passes = predictPasses(rec, zone, new Date('2026-12-06T20:00:00Z'), {
      horizonHours: 12,
      stepSeconds: 90,
    })

    for (const pass of passes) {
      expect(pass.rise).toBeLessThan(pass.peak)
      expect(pass.peak).toBeLessThan(pass.set)
      expect(pass.maxElevation).toBeGreaterThanOrEqual(10)
      for (const azimuth of [pass.riseAzimuth, pass.peakAzimuth, pass.setAzimuth]) {
        expect(azimuth).toBeGreaterThanOrEqual(0)
        expect(azimuth).toBeLessThanOrEqual(360)
      }
    }
  })
})
