import type { Catalog, CatalogGroupMeta, GroupId, ObjectKind, Omm, SatObject } from './types'

export interface GroupConfig {
  id: GroupId
  /** CelesTrak GROUP value, see celestrak.org/NORAD/elements */
  path: string
  kind: ObjectKind
  /** Maximum number of objects kept from this group (deterministic even sampling). */
  limit: number
}

/**
 * Curated catalog. Small groups are taken whole; large ones are sampled evenly
 * so the whole payload stays inside the free Worker CPU budget and the browser
 * can propagate everything at interactive rates.
 */
export const GROUP_CONFIG: GroupConfig[] = [
  { id: 'stations', path: 'stations', kind: 'crewed', limit: 40 },
  { id: 'visual', path: 'visual', kind: 'payload', limit: 110 },
  { id: 'weather', path: 'weather', kind: 'weather', limit: 80 },
  { id: 'gps-ops', path: 'gps-ops', kind: 'navigation', limit: 40 },
  { id: 'science', path: 'science', kind: 'science', limit: 50 },
  { id: 'geo', path: 'geo', kind: 'geo', limit: 90 },
  { id: 'debris', path: 'cosmos-2251-debris', kind: 'debris', limit: 120 },
]

export const CELESTRAK_BASE = 'https://celestrak.org/NORAD/elements/gp.php'

export const CELESTRAK_ATTRIBUTION =
  'Orbital elements: CelesTrak (celestrak.org), derived from US Space Force GP data. Not for navigation or collision avoidance.'

export type GroupFetcher = (url: string) => Promise<string | null>

const REQUIRED_HEADERS = [
  'OBJECT_NAME',
  'OBJECT_ID',
  'EPOCH',
  'MEAN_MOTION',
  'ECCENTRICITY',
  'INCLINATION',
  'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER',
  'MEAN_ANOMALY',
  'EPHEMERIS_TYPE',
  'CLASSIFICATION_TYPE',
  'NORAD_CAT_ID',
  'ELEMENT_SET_NO',
  'REV_AT_EPOCH',
  'BSTAR',
  'MEAN_MOTION_DOT',
  'MEAN_MOTION_DDOT',
] as const

/** RFC 4180 CSV parser. Handles quoted commas, escaped quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] as string
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') inQuotes = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function toNumber(value: string | undefined): number {
  const parsed = Number((value ?? '').trim())
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

function normalizeEpoch(value: string): string {
  const trimmed = value.trim().replace(' ', 'T')
  if (!trimmed) return trimmed
  return /[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed) ? trimmed : `${trimmed}Z`
}

function cleanName(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export function csvToOmmRows(text: string): Omm[] {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''))
  const header = rows[0]
  if (!header) return []

  const index = new Map<string, number>()
  header.forEach((name, position) => index.set(name.trim(), position))
  for (const required of REQUIRED_HEADERS) {
    if (!index.has(required)) throw new Error(`CelesTrak CSV is missing column ${required}`)
  }

  const records: Omm[] = []
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r]
    if (!row || row.length < header.length) continue
    const value = (key: string): string => row[index.get(key) ?? -1] ?? ''

    const omm: Omm = {
      OBJECT_NAME: cleanName(value('OBJECT_NAME')),
      OBJECT_ID: value('OBJECT_ID').trim(),
      EPOCH: normalizeEpoch(value('EPOCH')),
      MEAN_MOTION: toNumber(value('MEAN_MOTION')),
      ECCENTRICITY: toNumber(value('ECCENTRICITY')),
      INCLINATION: toNumber(value('INCLINATION')),
      RA_OF_ASC_NODE: toNumber(value('RA_OF_ASC_NODE')),
      ARG_OF_PERICENTER: toNumber(value('ARG_OF_PERICENTER')),
      MEAN_ANOMALY: toNumber(value('MEAN_ANOMALY')),
      EPHEMERIS_TYPE: toNumber(value('EPHEMERIS_TYPE')),
      CLASSIFICATION_TYPE: value('CLASSIFICATION_TYPE').trim() || 'U',
      NORAD_CAT_ID: toNumber(value('NORAD_CAT_ID')),
      ELEMENT_SET_NO: toNumber(value('ELEMENT_SET_NO')),
      REV_AT_EPOCH: toNumber(value('REV_AT_EPOCH')),
      BSTAR: toNumber(value('BSTAR')),
      MEAN_MOTION_DOT: toNumber(value('MEAN_MOTION_DOT')),
      MEAN_MOTION_DDOT: toNumber(value('MEAN_MOTION_DDOT')),
    }

    if (!omm.OBJECT_NAME) continue
    if (!Number.isFinite(omm.NORAD_CAT_ID) || omm.NORAD_CAT_ID <= 0) continue
    if (!Number.isFinite(omm.MEAN_MOTION) || omm.MEAN_MOTION <= 0) continue
    if (!Number.isFinite(omm.INCLINATION)) continue
    if (!/^\d{4}-\d{2}-\d{2}T/.test(omm.EPOCH) || Number.isNaN(Date.parse(omm.EPOCH))) continue

    records.push(omm)
  }
  return records
}

export function sampleEvenly<T>(items: T[], limit: number): T[] {
  if (limit <= 0 || items.length <= limit) return items
  const step = items.length / limit
  const sampled: T[] = []
  for (let i = 0; i < limit; i += 1) sampled.push(items[Math.floor(i * step)] as T)
  return sampled
}

export function celestrakUrl(group: string): string {
  return `${CELESTRAK_BASE}?GROUP=${encodeURIComponent(group)}&FORMAT=csv`
}

export async function buildCatalog(
  fetcher: GroupFetcher,
  options: { groups?: GroupConfig[]; now?: Date; previous?: Catalog } = {},
): Promise<Catalog> {
  const groups = options.groups ?? GROUP_CONFIG
  const seen = new Map<number, SatObject>()
  const meta: CatalogGroupMeta[] = []
  const carried: string[] = []

  for (const group of groups) {
    let rows: Omm[] = []
    try {
      const text = await fetcher(celestrakUrl(group.path))
      if (text) rows = csvToOmmRows(text)
    } catch {
      rows = []
    }

    // A failed or blocked group keeps the previous element sets instead of
    // collapsing the catalog. CelesTrak answers 403 when polled faster than its
    // two-hour update cadence, so this is expected rather than exceptional.
    if (rows.length === 0 && options.previous) {
      const previousObjects = options.previous.objects.filter((object) => object.group === group.id)
      if (previousObjects.length > 0) {
        carried.push(group.id)
        rows = previousObjects.map((object) => object.omm)
      }
    }

    const sampled = sampleEvenly(rows, group.limit)
    let newest = 0
    let count = 0

    for (const omm of sampled) {
      const epoch = Date.parse(omm.EPOCH)
      if (epoch > newest) newest = epoch
      if (seen.has(omm.NORAD_CAT_ID)) continue
      seen.set(omm.NORAD_CAT_ID, {
        id: omm.NORAD_CAT_ID,
        name: omm.OBJECT_NAME,
        group: group.id,
        kind: group.kind,
        omm,
      })
      count += 1
    }

    meta.push({
      id: group.id,
      count,
      newestEpoch: newest > 0 ? new Date(newest).toISOString() : null,
    })
  }

  const objects = [...seen.values()].sort((a, b) => {
    const groupDelta = GROUP_CONFIG.findIndex((g) => g.id === a.group) - GROUP_CONFIG.findIndex((g) => g.id === b.group)
    return groupDelta !== 0 ? groupDelta : a.name.localeCompare(b.name)
  })

  return {
    generatedAt: (options.now ?? new Date()).toISOString(),
    source: 'celestrak',
    attribution: `${CELESTRAK_ATTRIBUTION}${carried.length > 0 ? ` Carried over stale groups: ${carried.join(', ')}.` : ''}`,
    objects,
    groups: meta,
  }
}
