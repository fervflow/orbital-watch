import { reactive } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { DEFAULT_ZONE } from '@shared/constants'
import type { ObjectKind, Zone } from '@shared/types'

export type FilterId = 'all' | ObjectKind
export type RightTab = 'track' | 'passes' | 'risk' | 'alerts'

export interface KesslerState {
  satId: number
  name: string
  count: number
  elapsed: number
  playing: boolean
  band: { min: number; max: number } | null
  affected: number
}

function makeWatchId(): string {
  const raw =
    globalThis.crypto?.randomUUID?.() ??
    `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  return raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)
}

export const zone = useLocalStorage<Zone>('ow:zone', { ...DEFAULT_ZONE })
export const watchId = useLocalStorage<string>('ow:watch-id', makeWatchId())
export const chatId = useLocalStorage<string>('ow:chat', '')
export const autoSchedule = useLocalStorage<boolean>('ow:auto-schedule', true)
export const alertsPaused = useLocalStorage<boolean>('ow:alerts-paused', false)
export const nightTexture = useLocalStorage<boolean>('ow:night-texture', false)

export const app = reactive({
  selectedId: null as number | null,
  filter: 'all' as FilterId,
  query: '',
  tab: 'track' as RightTab,
  zonePickMode: false,
  offsetMinutes: 0,
  settingsOpen: false,
  mobileSheetOpen: false,
  kessler: null as KesslerState | null,
})

export function selectObject(id: number | null): void {
  app.selectedId = id
  if (id !== null) app.tab = 'track'
}

export function setTab(tab: RightTab): void {
  app.tab = tab
}

export function goLive(): void {
  app.offsetMinutes = 0
}

export function jumpTo(timestamp: number): void {
  app.offsetMinutes = Math.round((timestamp - Date.now()) / 60_000)
}

export function useApp() {
  return { app, zone, chatId, autoSchedule, alertsPaused, watchId, nightTexture }
}
