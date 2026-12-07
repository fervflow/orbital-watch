/**
 * Shared domain types. Imported by both the browser bundle and the Worker,
 * so nothing here may reference DOM or Workers globals.
 */

export const GROUP_IDS = ['stations', 'visual', 'weather', 'gps-ops', 'science', 'geo', 'debris'] as const
export type GroupId = (typeof GROUP_IDS)[number]

export type ObjectKind = 'crewed' | 'payload' | 'navigation' | 'weather' | 'science' | 'geo' | 'debris'

export type Severity = 'info' | 'warning' | 'critical'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface LatLon {
  lat: number
  lon: number
}

export interface GeoPoint extends LatLon {
  altKm: number
}

/** Parsed OMM (Orbit Mean-Elements Message) as published by CelesTrak. */
export interface Omm {
  OBJECT_NAME: string
  OBJECT_ID: string
  EPOCH: string
  MEAN_MOTION: number
  ECCENTRICITY: number
  INCLINATION: number
  RA_OF_ASC_NODE: number
  ARG_OF_PERICENTER: number
  MEAN_ANOMALY: number
  EPHEMERIS_TYPE: number
  CLASSIFICATION_TYPE: string
  NORAD_CAT_ID: number
  ELEMENT_SET_NO: number
  REV_AT_EPOCH: number
  BSTAR: number
  MEAN_MOTION_DOT: number
  MEAN_MOTION_DDOT: number
}

export interface SatObject {
  id: number
  name: string
  group: GroupId
  kind: ObjectKind
  omm: Omm
}

export interface CatalogGroupMeta {
  id: GroupId
  count: number
  /** Element epoch of the freshest object in this group, ISO-8601. */
  newestEpoch: string | null
}

export interface Catalog {
  generatedAt: string
  source: 'celestrak'
  attribution: string
  objects: SatObject[]
  groups: CatalogGroupMeta[]
}

export interface SatState {
  lat: number
  lon: number
  altKm: number
  speedKmS: number
  /** 0 = fully lit, 1 = umbra. */
  shadow: number
  sunlit: boolean
  eci: Vec3
}

export interface LookAngles {
  azimuth: number
  elevation: number
  rangeKm: number
}

export interface Zone {
  id: string
  name: string
  lat: number
  lon: number
  radiusKm: number
  /** Minimum elevation (degrees) for a pass to count as usable. */
  minElevation: number
}

export interface Pass {
  satId: number
  name: string
  /** Epoch milliseconds (UTC). */
  rise: number
  peak: number
  set: number
  maxElevation: number
  minRangeKm: number
  riseAzimuth: number
  peakAzimuth: number
  setAzimuth: number
  /** True when the satellite is sunlit at culmination. */
  visible: boolean
  /** True when the sub-satellite point is inside the zone at culmination. */
  overhead: boolean
}

export interface KpSample {
  time: string
  kp: number
}

export interface StormScale {
  level: number
  text: string
}

export interface SpaceWeatherScales {
  date: string
  R: StormScale
  S: StormScale
  G: StormScale
}

export interface SwAlert {
  id: string
  issuedAt: string
  code: string
  message: string
  severity: Severity
}

export interface SpaceWeather {
  fetchedAt: string
  kp: KpSample[]
  forecast: KpSample[]
  scales: SpaceWeatherScales
  alerts: SwAlert[]
}

export interface Conjunction {
  cat1: number
  name1: string
  dse1: number
  cat2: number
  name2: string
  dse2: number
  /** ISO-8601 UTC. */
  tca: string
  rangeKm: number
  relSpeedKms: number
  maxProb: number
  dilutionKm: number
}

export interface ConjunctionReport {
  catnr: number
  fetchedAt: string
  dataCurrentAsOf: string | null
  thresholdKm: number
  conjunctions: Conjunction[]
  sourceUrl: string
}

export type AlertKind = 'pass' | 'conjunction' | 'spaceweather'

export interface AlertRecord {
  id: string
  kind: AlertKind
  severity: Severity
  title: string
  body: string
  satId: number | null
  satName: string | null
  watchId: string | null
  watchName: string | null
  /** Event time (pass culmination, TCA, storm onset). ISO-8601. */
  at: string | null
  createdAt: string
  sentAt: string | null
}

export interface Watch {
  id: string
  name: string
  lat: number
  lon: number
  radiusKm: number
  minElevation: number
  chatId: string | null
  createdAt: string
}

export interface TelegramChat {
  id: string
  title: string
  username: string | null
}

export interface CatalogResponse {
  catalog: Catalog
  servedAt: string
  stale: boolean
}

export interface ApiError {
  error: string
  detail?: string
}
