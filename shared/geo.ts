import type { LatLon } from './types'

export const EARTH_RADIUS_KM = 6371.0088
export const EARTH_MU = 398600.4418

export const toRad = (deg: number): number => (deg * Math.PI) / 180
export const toDeg = (rad: number): number => (rad * 180) / Math.PI

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Initial great-circle bearing from `a` to `b`, degrees clockwise from north. */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const dLon = toRad(b.lon - a.lon)
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

/** Point reached from `origin` along `bearingDeg` after `distanceKm`. */
export function destinationPoint(origin: LatLon, bearing: number, distanceKm: number): LatLon {
  const angular = distanceKm / EARTH_RADIUS_KM
  const lat1 = toRad(origin.lat)
  const lon1 = toRad(origin.lon)
  const brg = toRad(bearing)
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(brg))
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brg) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    )
  return { lat: toDeg(lat2), lon: normalizeLon(toDeg(lon2)) }
}

/** Angular radius (degrees) of the Earth-visible footprint of a satellite at `altKm`. */
export function footprintAngleDeg(altKm: number): number {
  const ratio = EARTH_RADIUS_KM / (EARTH_RADIUS_KM + Math.max(0, altKm))
  return toDeg(Math.acos(clamp(ratio, -1, 1)))
}

/** Polygon approximation of a geofence: [[lat, lon], ...]. */
export function circlePolygon(center: LatLon, radiusKm: number, steps = 128): [number, number][] {
  const points: [number, number][] = []
  for (let i = 0; i < steps; i += 1) {
    const p = destinationPoint(center, (i / steps) * 360, radiusKm)
    points.push([p.lat, p.lon])
  }
  return points
}

export function normalizeLon(lon: number): number {
  let value = lon
  while (value > 180) value -= 360
  while (value < -180) value += 360
  return value
}

export function splitAtAntimeridian<T extends LatLon>(points: T[]): T[][] {
  const segments: T[][] = []
  let current: T[] = []
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i] as T
    if (i > 0) {
      const previous = points[i - 1] as T
      if (Math.abs(point.lon - previous.lon) > 180) {
        if (current.length > 1) segments.push(current)
        current = []
      }
    }
    current.push(point)
  }
  if (current.length > 1) segments.push(current)
  return segments
}

export function formatLat(lat: number): string {
  const hemisphere = lat >= 0 ? 'N' : 'S'
  return `${Math.abs(lat).toFixed(3)}° ${hemisphere}`
}

export function formatLon(lon: number): string {
  const hemisphere = lon >= 0 ? 'E' : 'W'
  return `${Math.abs(lon).toFixed(3)}° ${hemisphere}`
}
