import * as satellite from 'satellite.js'
import { EARTH_RADIUS_KM } from './geo'
import { stateAt, type SatRec } from './orbital'
import type { Omm, Vec3 } from './types'

/**
 * Clohessy–Wiltshire ("Hill's equations") debris cloud.
 *
 * This is a deliberate simplification: after a fragmentation event the cloud
 * is seeded with small velocity perturbations around the parent state and
 * propagated with linearised relative motion in the LVLH frame. It reproduces
 * the characteristic along-track shear and radial oscillation of a real debris
 * cloud over a couple of orbits, at a cost that a browser can animate.
 *
 * It is NOT a fragmentation model (no ejecta mass/energy distribution, no
 * attitude, no drag) and must never be presented as a collision prediction.
 */

export interface FragmentSeed {
  vx: number
  vy: number
  vz: number
}

export interface DebrisCloud {
  epochMs: number
  /** Reference ECI state at the fragmentation epoch. */
  r: Vec3
  v: Vec3
  gmst: number
  /** Mean motion, rad/s. */
  n: number
  fragments: FragmentSeed[]
  radiusKm: number
}

/** Deterministic PRNG so a demo replays identically. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createDebrisCloud(
  rec: SatRec,
  omm: Omm,
  date: Date,
  count = 600,
  seed = 20261206,
): DebrisCloud | null {
  const pv = satellite.propagate(rec, date)
  if (!pv?.position || !pv.velocity) return null

  const r = pv.position
  const v = pv.velocity
  const random = mulberry32(seed)
  const n = (omm.MEAN_MOTION * 2 * Math.PI) / 86_400

  const fragments: FragmentSeed[] = []
  for (let i = 0; i < count; i += 1) {
    // Speed distribution skews to low-energy fragments, with a few fast ones.
    const magnitude = 0.012 + 0.16 * random() ** 1.7
    const theta = random() * Math.PI * 2
    const cosPhi = random() * 2 - 1
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi))
    fragments.push({
      vx: magnitude * sinPhi * Math.cos(theta),
      vy: magnitude * sinPhi * Math.sin(theta),
      vz: magnitude * cosPhi,
    })
  }

  return {
    epochMs: date.getTime(),
    r: { x: r.x, y: r.y, z: r.z },
    v: { x: v.x, y: v.y, z: v.z },
    gmst: satellite.gstime(date),
    n,
    fragments,
    radiusKm: EARTH_RADIUS_KM,
  }
}

/**
 * Returns a flat Float32Array of [lat, lon, altKm] triples for every fragment.
 */
export function cloudAt(cloud: DebrisCloud, elapsedSeconds: number): Float32Array {
  const output = new Float32Array(cloud.fragments.length * 3)
  const date = new Date(cloud.epochMs + elapsedSeconds * 1000)
  const gmst = satellite.gstime(date)
  const theta = cloud.n * elapsedSeconds
  const sinT = Math.sin(theta)
  const cosT = Math.cos(theta)
  const n = cloud.n

  // LVLH basis: radial, along-track, cross-track.
  const rMag = Math.hypot(cloud.r.x, cloud.r.y, cloud.r.z)
  const rh = { x: cloud.r.x / rMag, y: cloud.r.y / rMag, z: cloud.r.z / rMag }
  const hRaw = {
    x: cloud.r.y * cloud.v.z - cloud.r.z * cloud.v.y,
    y: cloud.r.z * cloud.v.x - cloud.r.x * cloud.v.z,
    z: cloud.r.x * cloud.v.y - cloud.r.y * cloud.v.x,
  }
  const hMag = Math.hypot(hRaw.x, hRaw.y, hRaw.z)
  const hh = { x: hRaw.x / hMag, y: hRaw.y / hMag, z: hRaw.z / hMag }
  const yh = {
    x: hh.y * rh.z - hh.z * rh.y,
    y: hh.z * rh.x - hh.x * rh.z,
    z: hh.x * rh.y - hh.y * rh.x,
  }

  // Common CW terms for zero initial offset.
  const radialFromVx = sinT / n
  const radialFromVy = (2 * (1 - cosT)) / n
  const alongFromVx = -(2 * (1 - cosT)) / n
  const alongFromVy = (4 * sinT - 3 * theta) / n
  const crossFromVz = sinT / n

  for (let i = 0; i < cloud.fragments.length; i += 1) {
    const fragment = cloud.fragments[i] as FragmentSeed
    const x = fragment.vx * radialFromVx + fragment.vy * radialFromVy
    const y = fragment.vx * alongFromVx + fragment.vy * alongFromVy
    const z = fragment.vz * crossFromVz

    const eci = {
      x: cloud.r.x + rh.x * x + yh.x * y + hh.x * z,
      y: cloud.r.y + rh.y * x + yh.y * y + hh.y * z,
      z: cloud.r.z + rh.z * x + yh.z * y + hh.z * z,
    }

    const geo = satellite.eciToGeodetic(eci, gmst)
    output[i * 3] = satellite.degreesLat(geo.latitude)
    output[i * 3 + 1] = satellite.degreesLong(geo.longitude)
    output[i * 3 + 2] = geo.height
  }

  return output
}

/** Altitude band occupied by the cloud, useful for the impact read-out. */
export function cloudAltitudeBand(positions: Float32Array): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (let i = 2; i < positions.length; i += 3) {
    const altitude = positions[i] as number
    if (altitude < min) min = altitude
    if (altitude > max) max = altitude
  }
  return { min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 0 }
}

/** Preview helper: the parent satellite state used to seed the cloud. */
export function parentState(rec: SatRec, date: Date) {
  return stateAt(rec, date)
}
