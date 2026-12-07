import type { Zone } from './types'

export const APP_VERSION = '1.0.0'

export const DEFAULT_ZONE: Zone = {
  id: 'santa-cruz',
  name: 'Santa Cruz de la Sierra',
  lat: -17.7833,
  lon: -63.1821,
  radiusKm: 50,
  minElevation: 10,
}

/** Passes scheduled by the browser for the notifier; keeps D1 writes bounded. */
export const MAX_SCHEDULED_PASSES = 60
/** How far ahead the notifier looks for due alerts. */
export const ALERT_LOOKAHEAD_MINUTES = 15
export const SOCRATES_CACHE_SECONDS = 12 * 3600
export const CATALOG_CACHE_SECONDS = 6 * 3600
export const WEATHER_CACHE_SECONDS = 5 * 60
export const MAX_WATCHES = 200

export const DATA_SOURCES = {
  elements: 'CelesTrak GP (OMM)',
  conjunctions: 'CelesTrak SOCRATES Plus',
  spaceWeather: 'NOAA SWPC',
  imagery: 'NASA Blue Marble (public domain)',
} as const
