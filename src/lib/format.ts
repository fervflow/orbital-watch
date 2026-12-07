import type { Locale } from './i18n'

export function pad2(value: number): string {
  return String(Math.floor(value)).padStart(2, '0')
}

export function formatUtcClock(date: Date | number): string {
  const value = typeof date === 'number' ? new Date(date) : date
  return `${pad2(value.getUTCHours())}:${pad2(value.getUTCMinutes())}:${pad2(value.getUTCSeconds())}`
}

export function formatUtcTime(date: Date | number | string): string {
  const value = typeof date === 'number' || typeof date === 'string' ? new Date(date) : date
  return `${pad2(value.getUTCHours())}:${pad2(value.getUTCMinutes())}`
}

export function formatLocalClock(date: Date | number): string {
  const value = typeof date === 'number' ? new Date(date) : date
  return `${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}`
}

export function formatLocalTime(date: Date | number | string): string {
  const value = typeof date === 'number' || typeof date === 'string' ? new Date(date) : date
  return `${pad2(value.getHours())}:${pad2(value.getMinutes())}`
}

/** Browser-local offset from UTC, e.g. UTC−4 or UTC+5:30. */
export function formatLocalOffset(date: Date | number = new Date()): string {
  const value = typeof date === 'number' ? new Date(date) : date
  const offset = -value.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '−'
  const absolute = Math.abs(offset)
  const hours = Math.floor(absolute / 60)
  const minutes = absolute % 60
  return minutes === 0 ? `UTC${sign}${hours}` : `UTC${sign}${hours}:${pad2(minutes)}`
}

export function formatUtcDate(date: Date | number | string, locale: Locale): string {
  const value = typeof date === 'number' || typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-BO' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(value)
}

export function formatOffset(minutes: number): string {
  const sign = minutes >= 0 ? '+' : '−'
  const absolute = Math.abs(Math.round(minutes))
  const hours = Math.floor(absolute / 60)
  const rest = absolute % 60
  return hours > 0 ? `${sign}${hours}h ${pad2(rest)}m` : `${sign}${rest}m`
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0 ? `${minutes}m ${pad2(seconds)}s` : `${seconds}s`
}

export function formatRelative(target: number, now: number, locale: Locale): string {
  const diffMinutes = Math.round((target - now) / 60_000)
  const formatter = new Intl.RelativeTimeFormat(locale === 'es' ? 'es' : 'en', { numeric: 'auto' })
  if (Math.abs(diffMinutes) < 60) return formatter.format(diffMinutes, 'minute')
  const diffHours = Math.round(diffMinutes / 60)
  if (Math.abs(diffHours) < 48) return formatter.format(diffHours, 'hour')
  return formatter.format(Math.round(diffHours / 24), 'day')
}

export function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

export function compass(azimuth: number): string {
  const sectors = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
  return sectors[Math.round((((azimuth % 360) + 360) % 360) / 22.5) % 16] as string
}

export function tleAgeDays(epochIso: string, now = Date.now()): number {
  const epoch = Date.parse(epochIso)
  if (Number.isNaN(epoch)) return 0
  return Math.max(0, (now - epoch) / 86_400_000)
}

