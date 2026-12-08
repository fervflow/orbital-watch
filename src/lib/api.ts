import type {
  AlertRecord,
  CatalogResponse,
  ConjunctionReport,
  SpaceWeather,
  TelegramChat,
  Watch,
} from '@shared/types'

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { accept: 'application/json', ...(init?.headers ?? {}) },
  })
  if (!response.ok) {
    let detail = response.statusText
    try {
      const body = (await response.json()) as { error?: string; detail?: string }
      detail = body.detail ?? body.error ?? detail
    } catch {
      // Keep the status text.
    }
    throw new ApiRequestError(detail, response.status)
  }
  return (await response.json()) as T
}

export interface AppConfig {
  appName: string
  version: string
  telegram: { configured: boolean; notificationsEnabled: boolean; botUsername: string | null }
  defaults: { zone: import('@shared/types').Zone }
  sources: Record<string, string>
  limits: { maxWatches: number; scheduledPasses: number }
}

export interface HealthResponse {
  ok: boolean
  version: string
  dbOk: boolean
  telegramConfigured: boolean
  telegramNotificationsEnabled: boolean
  catalogObjects: number
  catalogGeneratedAt: string
  catalogStale: boolean
  now: string
}

export const api = {
  config: () => request<AppConfig>('/api/config'),
  health: () => request<HealthResponse>('/api/health'),
  catalog: () => request<CatalogResponse>('/api/catalog'),
  spaceWeather: () => request<{ weather: SpaceWeather | null }>('/api/spaceweather'),
  conjunctions: (catnr: number) =>
    request<{ report: ConjunctionReport }>(`/api/conjunctions?catnr=${catnr}&v=3`),
  alerts: (limit = 50) => request<{ alerts: AlertRecord[] }>(`/api/alerts?limit=${limit}`),
  saveWatch: (watch: Watch, passes: unknown[]) =>
    request<{ watch: Watch; scheduled: number; evaluated: number }>('/api/watch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ watch, passes }),
    }),
  deleteWatch: (id: string) => request<{ ok: boolean }>(`/api/watch/${id}`, { method: 'DELETE' }),
  detectChats: () => request<{ configured: boolean; chats: TelegramChat[] }>('/api/telegram/detect', { method: 'POST' }),
  testTelegram: (chatId: string) =>
    request<{ ok: boolean }>('/api/telegram/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chatId }),
    }),
}
