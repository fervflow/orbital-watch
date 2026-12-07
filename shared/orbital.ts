import * as satellite from 'satellite.js'
import { EARTH_MU, EARTH_RADIUS_KM, footprintAngleDeg, toRad } from './geo'
import type { GeoPoint, LookAngles, Omm, SatState } from './types'

export type SatRec = satellite.SatRec

const SECONDS_PER_DAY = 86_400

export function createSatrec(omm: Omm): SatRec {
  return satellite.json2satrec(omm as unknown as satellite.OMMJsonObject)
}

/** Mean semi-major axis altitude in km, derived from mean motion. */
export function meanAltitudeKm(omm: Omm): number {
  const n = (omm.MEAN_MOTION * 2 * Math.PI) / SECONDS_PER_DAY
  if (!Number.isFinite(n) || n <= 0) return 0
  const a = Math.cbrt(EARTH_MU / (n * n))
  return a - EARTH_RADIUS_KM
}

export function orbitalPeriodMin(omm: Omm): number {
  return 1440 / omm.MEAN_MOTION
}

/**
 * Highest absolute latitude a satellite can reach, including the ground
 * footprint. Used to prune the pass-prediction search space cheaply.
 */
export function maxReachDeg(omm: Omm): number {
  const altitude = Math.max(0, meanAltitudeKm(omm))
  return Math.min(90, omm.INCLINATION + footprintAngleDeg(altitude))
}

export function orbitalClass(omm: Omm): 'LEO' | 'MEO' | 'GEO' | 'HEO' {
  const period = orbitalPeriodMin(omm)
  if (period < 128) return 'LEO'
  if (period < 1600) return 'MEO'
  if (Math.abs(period - 1436) < 120 && omm.INCLINATION < 15) return 'GEO'
  return 'HEO'
}

export function stateAt(rec: SatRec, date: Date): SatState | null {
  const pv = satellite.propagate(rec, date)
  if (!pv?.position || !pv.velocity) return null
  const gmst = satellite.gstime(date)
  const geo = satellite.eciToGeodetic(pv.position, gmst)
  const { x, y, z } = pv.position
  const speed = Math.sqrt(pv.velocity.x ** 2 + pv.velocity.y ** 2 + pv.velocity.z ** 2)
  const shadow = shadowAt(date, pv.position)

  return {
    lat: satellite.degreesLat(geo.latitude),
    lon: satellite.degreesLong(geo.longitude),
    altKm: geo.height,
    speedKmS: speed,
    shadow,
    sunlit: shadow < 0.5,
    eci: { x, y, z },
  }
}

export function shadowAt(date: Date, eciKm: { x: number; y: number; z: number }): number {
  const jd = satellite.jday(date)
  const sun = satellite.sunPos(jd)
  return satellite.shadowFraction(sun.rsun, eciKm)
}

export interface Observer {
  lat: number
  lon: number
  altKm?: number
}

function toGeodeticObserver(observer: Observer) {
  return {
    latitude: toRad(observer.lat),
    longitude: toRad(observer.lon),
    height: observer.altKm ?? 0,
  }
}

export function lookAnglesAt(rec: SatRec, date: Date, observer: Observer): LookAngles | null {
  const pv = satellite.propagate(rec, date)
  if (!pv?.position) return null
  const gmst = satellite.gstime(date)
  const ecf = satellite.eciToEcf(pv.position, gmst)
  const look = satellite.ecfToLookAngles(toGeodeticObserver(observer), ecf)
  return {
    azimuth: satellite.radiansToDegrees(look.azimuth),
    elevation: satellite.radiansToDegrees(look.elevation),
    rangeKm: look.rangeSat,
  }
}

export interface Observation {
  state: SatState
  look: LookAngles
}

/**
 * Propagates once and returns both the sub-satellite state and the look angles
 * from an observer. Pass prediction calls this in a hot loop, so the single
 * propagation matters.
 */
export function observeAt(rec: SatRec, date: Date, observer: Observer): Observation | null {
  const pv = satellite.propagate(rec, date)
  if (!pv?.position || !pv.velocity) return null
  const gmst = satellite.gstime(date)
  const geo = satellite.eciToGeodetic(pv.position, gmst)
  const ecf = satellite.eciToEcf(pv.position, gmst)
  const look = satellite.ecfToLookAngles(toGeodeticObserver(observer), ecf)
  const { x, y, z } = pv.position
  const shadow = shadowAt(date, pv.position)

  return {
    state: {
      lat: satellite.degreesLat(geo.latitude),
      lon: satellite.degreesLong(geo.longitude),
      altKm: geo.height,
      speedKmS: Math.sqrt(pv.velocity.x ** 2 + pv.velocity.y ** 2 + pv.velocity.z ** 2),
      shadow,
      sunlit: shadow < 0.5,
      eci: { x, y, z },
    },
    look: {
      azimuth: satellite.radiansToDegrees(look.azimuth),
      elevation: satellite.radiansToDegrees(look.elevation),
      rangeKm: look.rangeSat,
    },
  }
}

/** Sub-satellite ground track for the given window, centred on `date`. */
export function groundTrack(rec: SatRec, date: Date, minutes = 100, stepSeconds = 30): GeoPoint[] {
  const points: GeoPoint[] = []
  const halfWindow = (minutes * 60) / 2
  for (let offset = -halfWindow; offset <= halfWindow; offset += stepSeconds) {
    const state = stateAt(rec, new Date(date.getTime() + offset * 1000))
    if (state) points.push({ lat: state.lat, lon: state.lon, altKm: state.altKm })
  }
  return points
}

/** Orbit polyline in globe.gl's [lat, lon, altitudeFraction] form. */
export function orbitPath(rec: SatRec, date: Date, minutes = 100, stepSeconds = 30): [number, number, number][] {
  const halfWindow = (minutes * 60) / 2
  const points: [number, number, number][] = []
  for (let offset = -halfWindow; offset <= halfWindow; offset += stepSeconds) {
    const state = stateAt(rec, new Date(date.getTime() + offset * 1000))
    if (state) points.push([state.lat, state.lon, Math.max(0.004, state.altKm / EARTH_RADIUS_KM)])
  }
  return points
}


export function distanceKm(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
