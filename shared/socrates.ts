import type { Conjunction, ConjunctionReport } from './types'

export const SOCRATES_BASE = 'https://celestrak.org/socrates/table-socrates.php'

export function socratesUrl(catnr: number, max = 100): string {
  return `${SOCRATES_BASE}?CATNR=${catnr},&ORDER=TCA&MAX=${max}`
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
}

function decodeEntities(value: string): string {
  return value.replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;|&apos;/g, (match) => ENTITIES[match] ?? match)
}

function cleanCell(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function cleanName(value: string): string {
  return value.replace(/\s*\[[^\]]*\]\s*$/, '').trim()
}

function parseTimestamp(value: string): string | null {
  const match = value.match(/(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2}(?:\.\d+)?)/)
  if (!match) return null
  const iso = `${match[1]}T${match[2]}Z`
  return Number.isNaN(Date.parse(iso)) ? null : iso
}

interface RowPair {
  first: string[]
  second: string[]
}

function extractRowPairs(html: string): RowPair[] {
  const tableStart = html.search(/<table[^>]*class="?center outline"?/i)
  const scope = tableStart >= 0 ? html.slice(tableStart) : html
  const rows = scope.split(/<tr\b/i).slice(1)

  const parsedRows: string[][] = []
  for (const chunk of rows) {
    const end = chunk.indexOf('</tr>')
    const row = end >= 0 ? chunk.slice(0, end) : chunk
    const cells = row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi)
    // Header rows use <th>; they are dropped here.
    if (!cells || cells.length < 6) continue
    parsedRows.push(cells.map(cleanCell))
  }

  const pairs: RowPair[] = []
  for (let i = 0; i + 1 < parsedRows.length; i += 2) {
    const first = parsedRows[i]
    const second = parsedRows[i + 1]
    if (first && second && first.length >= 7 && second.length >= 6) pairs.push({ first, second })
  }
  return pairs
}

/**
 * Parses CelesTrak's SOCRATES Plus results page.
 *
 * Each conjunction spans two table rows. The first row carries the primary
 * object plus TCA / minimum range / relative speed; the second carries the
 * secondary object plus maximum probability and dilution threshold.
 */
export function parseSocrates(html: string, catnr: number, now = new Date()): ConjunctionReport {
  const currentAsOf = html.match(/Data current as of\s*([^<]+)/i)?.[1]?.trim() ?? null
  const threshold = Number(html.match(/Computation Threshold:\s*([\d.]+)\s*km/i)?.[1] ?? Number.NaN)

  const conjunctions: Conjunction[] = []
  for (const { first, second } of extractRowPairs(html)) {
    const tca = parseTimestamp(first[4] ?? '')
    const cat1 = Number(first[1])
    const cat2 = Number(second[1])
    if (!tca || !Number.isFinite(cat1) || !Number.isFinite(cat2)) continue

    conjunctions.push({
      cat1,
      name1: cleanName(first[2] ?? ''),
      dse1: Number(first[3]) || 0,
      cat2,
      name2: cleanName(second[2] ?? ''),
      dse2: Number(second[3]) || 0,
      tca,
      rangeKm: Number(first[5]) || 0,
      relSpeedKms: Number(first[6]) || 0,
      maxProb: Number(second[4]) || 0,
      dilutionKm: Number(second[5]) || 0,
    })
  }

  conjunctions.sort((a, b) => Date.parse(a.tca) - Date.parse(b.tca))

  return {
    catnr,
    fetchedAt: now.toISOString(),
    dataCurrentAsOf: currentAsOf,
    thresholdKm: Number.isFinite(threshold) ? threshold : 5,
    conjunctions,
    sourceUrl: socratesUrl(catnr),
  }
}

/**
 * Docked or co-located vehicles (a capsule attached to a station) show up in
 * SOCRATES as a near-zero range with ~100% probability. They are not a
 * conjunction risk: flag them separately so the UI never screams "collision".
 */
export function isDockedConjunction(rangeKm: number, maxProb: number): boolean {
  return rangeKm <= 2 && maxProb >= 0.5
}

export function conjunctionSeverity(rangeKm: number, maxProb: number): 'info' | 'warning' | 'critical' {
  if (isDockedConjunction(rangeKm, maxProb)) return 'info'
  if (rangeKm <= 0.5 || maxProb >= 0.01) return 'critical'
  if (rangeKm <= 2 || maxProb >= 0.001) return 'warning'
  return 'info'
}
