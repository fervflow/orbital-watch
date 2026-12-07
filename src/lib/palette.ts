import type { GroupId, ObjectKind, Severity } from '@shared/types'

export const GROUP_COLORS: Record<ObjectKind, string> = {
  crewed: '#67e8f9',
  payload: '#38bdf8',
  navigation: '#a3e635',
  weather: '#fbbf24',
  science: '#c084fc',
  geo: '#f472b6',
  debris: '#94a8c0',
}

export const GROUP_LABEL_KEY: Record<ObjectKind, string> = {
  crewed: 'group.crewed',
  payload: 'group.payload',
  navigation: 'group.navigation',
  weather: 'group.weather',
  science: 'group.science',
  geo: 'group.geo',
  debris: 'group.debris',
}

export const GROUP_ORDER: GroupId[] = ['stations', 'visual', 'weather', 'gps-ops', 'science', 'geo', 'debris']

export const SEVERITY_COLORS: Record<Severity, string> = {
  info: '#38bdf8',
  warning: '#fbbf24',
  critical: '#fb7185',
}

export const SEVERITY_CLASS: Record<Severity, string> = {
  info: 'text-sky-300 border-sky-400/30 bg-sky-400/10',
  warning: 'text-amber-300 border-amber-400/30 bg-amber-400/10',
  critical: 'text-rose-300 border-rose-400/30 bg-rose-400/10',
}

export const ACCENT = '#3fe0ff'

export function kpColor(kp: number): string {
  if (kp >= 7) return '#fb7185'
  if (kp >= 5) return '#fbbf24'
  if (kp >= 4) return '#a3e635'
  return '#38bdf8'
}

export function objectColor(kind: ObjectKind, selected = false): string {
  return selected ? '#ffffff' : GROUP_COLORS[kind]
}
