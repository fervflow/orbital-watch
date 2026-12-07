import { DEFAULT_ZONE } from '@shared/constants'
import type { Zone } from '@shared/types'

/** A named point the operator can select without typing coordinates. */
export type ZonePreset = Pick<Zone, 'name' | 'lat' | 'lon'>

/**
 * The default (Potosí) comes first. The rest are the main Bolivian cities so
 * the examiner can move the geofence without knowing decimal coordinates.
 */
export const ZONE_PRESETS: ZonePreset[] = [
  { name: DEFAULT_ZONE.name, lat: DEFAULT_ZONE.lat, lon: DEFAULT_ZONE.lon },
  { name: 'Sucre', lat: -19.0333, lon: -65.2627 },
  { name: 'Oruro', lat: -17.9647, lon: -67.1108 },
  { name: 'Cochabamba', lat: -17.3895, lon: -66.1568 },
  { name: 'La Paz', lat: -16.4897, lon: -68.1193 },
  { name: 'Santa Cruz de la Sierra', lat: -17.7833, lon: -63.1821 },
]
