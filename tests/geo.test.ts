import { describe, expect, it } from 'vitest'
import { bearingDeg, circlePolygon, destinationPoint, footprintAngleDeg, haversineKm, normalizeLon } from '@shared/geo'

describe('geo', () => {
  it('measures a known great-circle distance', () => {
    // Santa Cruz de la Sierra → La Paz, roughly 545 km.
    const distance = haversineKm({ lat: -17.7833, lon: -63.1821 }, { lat: -16.4897, lon: -68.1193 })
    expect(distance).toBeGreaterThan(520)
    expect(distance).toBeLessThan(560)
  })

  it('round-trips a destination point', () => {
    const origin = { lat: -17.7833, lon: -63.1821 }
    const target = destinationPoint(origin, 45, 100)
    const back = haversineKm(origin, target)
    expect(back).toBeCloseTo(100, 0)
    expect(bearingDeg(origin, target)).toBeCloseTo(45, 0)
  })

  it('normalises longitudes across the antimeridian', () => {
    expect(normalizeLon(190)).toBeCloseTo(-170)
    expect(normalizeLon(-190)).toBeCloseTo(170)
  })

  it('approximates the visible footprint of a LEO satellite', () => {
    // ~20.7° for a 400 km orbit.
    expect(footprintAngleDeg(400)).toBeGreaterThan(19)
    expect(footprintAngleDeg(400)).toBeLessThan(22)
  })

  it('builds a closed-ish geofence polygon', () => {
    const polygon = circlePolygon({ lat: 0, lon: 0 }, 500, 36)
    expect(polygon).toHaveLength(36)
    for (const [lat, lon] of polygon) {
      expect(Number.isFinite(lat)).toBe(true)
      expect(Number.isFinite(lon)).toBe(true)
    }
  })
})
