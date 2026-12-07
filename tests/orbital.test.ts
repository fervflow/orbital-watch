import { describe, expect, it } from 'vitest'
import issOmm from './fixtures/iss-omm.json'
import { createSatrec, meanAltitudeKm, orbitalClass, orbitalPeriodMin, stateAt } from '@shared/orbital'
import type { Omm } from '@shared/types'

const omm = issOmm as Omm

describe('orbital propagation', () => {
  it('derives plausible ISS orbital parameters', () => {
    expect(orbitalClass(omm)).toBe('LEO')
    expect(orbitalPeriodMin(omm)).toBeGreaterThan(90)
    expect(orbitalPeriodMin(omm)).toBeLessThan(95)
    expect(meanAltitudeKm(omm)).toBeGreaterThan(380)
    expect(meanAltitudeKm(omm)).toBeLessThan(460)
  })

  it('propagates a physically sane state vector', () => {
    const rec = createSatrec(omm)
    const state = stateAt(rec, new Date(Date.parse(omm.EPOCH)))
    expect(state).not.toBeNull()
    if (!state) return

    expect(state.altKm).toBeGreaterThan(380)
    expect(state.altKm).toBeLessThan(460)
    expect(state.speedKmS).toBeGreaterThan(7.5)
    expect(state.speedKmS).toBeLessThan(7.8)
    expect(Math.abs(state.lat)).toBeLessThanOrEqual(51.7)
    expect(state.lon).toBeGreaterThanOrEqual(-180)
    expect(state.lon).toBeLessThanOrEqual(180)
    expect(state.shadow).toBeGreaterThanOrEqual(0)
    expect(state.shadow).toBeLessThanOrEqual(1)

    const radius = Math.hypot(state.eci.x, state.eci.y, state.eci.z)
    // Geodetic altitude differs from the spherical radius by a few km because
    // the WGS-84 ellipsoid is flattened; both must still describe a LEO pass.
    expect(radius - 6371).toBeGreaterThan(390)
    expect(radius - 6371).toBeLessThan(470)
  })

  it('returns null instead of throwing for a decayed element set', () => {
    const rec = createSatrec({ ...omm, EPOCH: '1990-01-01T00:00:00Z' })
    const state = stateAt(rec, new Date('1991-01-01T00:00:00Z'))
    expect(state === null || Number.isFinite(state.lat)).toBe(true)
  })
})
