import { MAX_WATCHES } from '../../shared/constants'
import { compositeSeverity } from '../../shared/spaceweather'
import type { AlertRecord, Pass, SpaceWeatherScales, Watch } from '../../shared/types'

const MINUTE = 60_000
const MAX_TEXT = 160

export function asNumber(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (value < min || value > max) return null
  return value
}

export function asText(value: unknown, maxLength = MAX_TEXT): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().replace(/\s+/g, ' ')
  if (trimmed.length === 0 || trimmed.length > maxLength) return null
  return trimmed
}

export function asId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return /^[A-Za-z0-9_-]{4,64}$/.test(value) ? value : null
}

export function asChatId(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value)
  return /^-?\d{5,20}$/.test(text) ? text : null
}

export function sanitizeWatch(input: unknown, now = new Date()): Watch | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const id = asId(raw.id)
  const name = asText(raw.name, 48)
  const lat = asNumber(raw.lat, -90, 90)
  const lon = asNumber(raw.lon, -180, 180)
  const radiusKm = asNumber(raw.radiusKm, 5, 2000)
  const minElevation = asNumber(raw.minElevation, 0, 80)
  if (!id || !name || lat === null || lon === null || radiusKm === null || minElevation === null) return null

  const chatId = raw.chatId === undefined ? null : asChatId(raw.chatId)
  if (raw.chatId !== undefined && raw.chatId !== null && raw.chatId !== '' && chatId === null) return null

  return {
    id,
    name,
    lat,
    lon,
    radiusKm,
    minElevation,
    chatId,
    createdAt: asText(raw.createdAt, 32) ?? now.toISOString(),
  }
}

export function isoMinute(milliseconds: number): string {
  return new Date(Math.round(milliseconds / MINUTE) * MINUTE).toISOString()
}

export function sanitizePasses(input: unknown, now = new Date()): Pass[] {
  if (!Array.isArray(input)) return []
  const lower = now.getTime() - 5 * MINUTE
  const upper = now.getTime() + 7 * 24 * 60 * MINUTE
  const passes: Pass[] = []

  for (const raw of input.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue
    const value = raw as Record<string, unknown>
    const satId = asNumber(value.satId, 1, 400_000)
    const name = asText(value.name, 64)
    const peak = asNumber(value.peak, lower, upper)
    const rise = asNumber(value.rise, 0, upper)
    const set = asNumber(value.set, 0, upper)
    const maxElevation = asNumber(value.maxElevation, 0, 90)
    if (satId === null || !name || peak === null || rise === null || set === null || maxElevation === null) continue

    passes.push({
      satId,
      name,
      rise,
      peak,
      set,
      maxElevation,
      minRangeKm: asNumber(value.minRangeKm, 0, 100_000) ?? 0,
      riseAzimuth: asNumber(value.riseAzimuth, 0, 360) ?? 0,
      peakAzimuth: asNumber(value.peakAzimuth, 0, 360) ?? 0,
      setAzimuth: asNumber(value.setAzimuth, 0, 360) ?? 0,
      visible: value.visible === true,
      overhead: value.overhead === true,
    })
    if (passes.length >= 60) break
  }

  return passes.sort((a, b) => a.peak - b.peak)
}

export function passAlert(pass: Pass, watch: Watch, now = new Date()): AlertRecord {
  const at = isoMinute(pass.peak)
  return {
    id: `${watch.id}:${pass.satId}:${at}`,
    kind: 'pass',
    severity: 'info',
    title: `${pass.name} → ${watch.name}`,
    body: `${Math.round(pass.maxElevation)}° · ${at.slice(11, 16)} UTC`,
    satId: pass.satId,
    satName: pass.name,
    watchId: watch.id,
    watchName: watch.name,
    at,
    createdAt: now.toISOString(),
    sentAt: null,
  }
}

function dominantScale(scales: SpaceWeatherScales): { code: 'G' | 'R' | 'S'; level: number; text: string } {
  const entries: { code: 'G' | 'R' | 'S'; level: number; text: string }[] = [
    { code: 'G', level: scales.G.level, text: scales.G.text },
    { code: 'R', level: scales.R.level, text: scales.R.text },
    { code: 'S', level: scales.S.level, text: scales.S.text },
  ]
  return entries.sort((a, b) => b.level - a.level)[0] as { code: 'G' | 'R' | 'S'; level: number; text: string }
}

export function stormAlert(scales: SpaceWeatherScales, now = new Date()): AlertRecord | null {
  const level = Math.max(scales.R.level, scales.S.level, scales.G.level)
  if (level < 1) return null

  const dominant = dominantScale(scales)
  const bucketHour = Math.floor(now.getUTCHours() / 3) * 3
  const at = `${scales.date}T${String(bucketHour).padStart(2, '0')}:00:00.000Z`
  const severity = compositeSeverity(scales)
  const label =
    dominant.code === 'G'
      ? `Geomagnetic storm G${dominant.level}`
      : dominant.code === 'R'
        ? `Radio blackout R${dominant.level}`
        : `Solar radiation storm S${dominant.level}`

  return {
    id: `sw:${scales.date}:${bucketHour}:${scales.R.level}${scales.S.level}${scales.G.level}`,
    kind: 'spaceweather',
    severity,
    title: label,
    body: `${dominant.text}. Expect HF/GNSS degradation and increased drag in low Earth orbit.`,
    satId: null,
    satName: null,
    watchId: null,
    watchName: null,
    at,
    createdAt: now.toISOString(),
    sentAt: null,
  }
}

export function watchLimitReached(count: number): boolean {
  return count >= MAX_WATCHES
}
