import type { KpSample, Severity, SpaceWeatherScales, StormScale, SwAlert } from './types'

export const SWPC_BASE = 'https://services.swpc.noaa.gov'

export const SWPC_ENDPOINTS = {
  scales: `${SWPC_BASE}/products/noaa-scales.json`,
  kp: `${SWPC_BASE}/products/noaa-planetary-k-index.json`,
  forecast: `${SWPC_BASE}/products/noaa-planetary-k-index-forecast.json`,
  alerts: `${SWPC_BASE}/products/alerts.json`,
} as const

function toScale(raw: unknown): StormScale {
  const record = (raw ?? {}) as { Scale?: unknown; Text?: unknown }
  const level = Number(record.Scale)
  return {
    level: Number.isFinite(level) ? level : 0,
    text: typeof record.Text === 'string' ? record.Text : 'none',
  }
}

/** `noaa-scales.json` is keyed "0" (current) through "3" (day+3). */
export function parseScales(input: unknown): SpaceWeatherScales {
  const root = (input ?? {}) as Record<string, unknown>
  const current = (root['0'] ?? {}) as Record<string, unknown>
  return {
    date: typeof current.DateStamp === 'string' ? current.DateStamp : new Date().toISOString().slice(0, 10),
    R: toScale(current.R),
    S: toScale(current.S),
    G: toScale(current.G),
  }
}

function sampleFrom(value: string, kp: number): KpSample | null {
  const time = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`
  if (Number.isNaN(Date.parse(time)) || !Number.isFinite(kp)) return null
  return { time: new Date(time).toISOString(), kp }
}

/** Handles both the object form and the legacy array-of-arrays form. */
export function parseKp(input: unknown): KpSample[] {
  if (!Array.isArray(input)) return []
  const samples: KpSample[] = []

  if (Array.isArray(input[0])) {
    const rows = input as unknown[][]
    const header = rows[0]?.map((cell) => String(cell).toLowerCase()) ?? []
    const timeIndex = header.findIndex((cell) => cell.includes('time'))
    const kpIndex = header.findIndex((cell) => cell === 'kp' || cell.includes('kp'))
    for (const row of rows.slice(1)) {
      const sample = sampleFrom(String(row[timeIndex] ?? ''), Number(row[kpIndex]))
      if (sample) samples.push(sample)
    }
  } else {
    for (const raw of input as Record<string, unknown>[]) {
      const sample = sampleFrom(String(raw.time_tag ?? ''), Number(raw.Kp ?? raw.kp))
      if (sample) samples.push(sample)
    }
  }

  return samples.sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
}

export function parseForecast(input: unknown): KpSample[] {
  if (!Array.isArray(input)) return []
  const samples: KpSample[] = []
  for (const raw of input as Record<string, unknown>[]) {
    const sample = sampleFrom(String(raw.time_tag ?? ''), Number(raw.kp ?? raw.Kp))
    if (sample) samples.push(sample)
  }
  return samples.sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
}

export function alertCode(message: string): string {
  return message.match(/Space Weather Message Code:\s*(\S+)/i)?.[1] ?? 'SWPC'
}

export function classifyAlert(message: string): Severity {
  const upper = message.toUpperCase()
  if (/\b(G[3-9]|R[3-9]|S[3-9])\b/.test(upper)) return 'critical'
  if (upper.includes('EXTREME') || upper.includes('SEVERE')) return 'critical'
  if (/\b(G[12]|R[12]|S[12])\b/.test(upper)) return 'warning'
  if (upper.includes('WARNING') || upper.includes('ALERT') || upper.includes('WATCH')) return 'warning'
  return 'info'
}

export function parseSwpcAlerts(input: unknown): SwAlert[] {
  if (!Array.isArray(input)) return []
  const alerts: SwAlert[] = []
  for (const raw of input as Record<string, unknown>[]) {
    const message = typeof raw.message === 'string' ? raw.message : ''
    if (!message) continue
    const issuedRaw = String(raw.issue_datetime ?? '')
    const issued = issuedRaw.includes('T') ? issuedRaw : `${issuedRaw.replace(' ', 'T')}Z`
    const issuedAt = Number.isNaN(Date.parse(issued)) ? new Date().toISOString() : new Date(issued).toISOString()
    alerts.push({
      id: `${raw.product_id ?? 'SWPC'}-${issuedRaw}`,
      issuedAt,
      code: alertCode(message),
      message: message.trim(),
      severity: classifyAlert(message),
    })
  }
  return alerts.sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
}

/** Recent alerts only: the feed carries years of history. */
export function recentAlerts(alerts: SwAlert[], hours = 48, now = new Date()): SwAlert[] {
  const cutoff = now.getTime() - hours * 3_600_000
  return alerts.filter((alert) => Date.parse(alert.issuedAt) >= cutoff)
}

export function kpSeverity(kp: number): Severity {
  if (kp >= 7) return 'critical'
  if (kp >= 5) return 'warning'
  return 'info'
}

/** Aggregate geomagnetic scale (G) level for a run of Kp samples. */
export function gScaleFromKp(kp: number): number {
  if (kp >= 9) return 5
  if (kp >= 8) return 4
  if (kp >= 7) return 3
  if (kp >= 6) return 2
  if (kp >= 5) return 1
  return 0
}

export function compositeSeverity(scales: SpaceWeatherScales): Severity {
  const level = Math.max(scales.R.level, scales.S.level, scales.G.level)
  if (level >= 3) return 'critical'
  if (level >= 1) return 'warning'
  return 'info'
}
