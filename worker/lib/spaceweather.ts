import {
  SWPC_ENDPOINTS,
  parseForecast,
  parseKp,
  parseScales,
  parseSwpcAlerts,
  recentAlerts,
} from '../../shared/spaceweather'
import type { SpaceWeather } from '../../shared/types'
import { WEATHER_CACHE_SECONDS } from '../../shared/constants'
import type { Env } from '../env'
import { fetchJson } from './http'

const KEY = 'swpc:v2'
const FRESH_MS = 4 * 60_000

export async function getSpaceWeather(env: Env): Promise<SpaceWeather | null> {
  let cached: SpaceWeather | null = null
  try {
    cached = (await env.ORBIT.get(KEY, 'json')) as SpaceWeather | null
    if (cached && Date.now() - Date.parse(cached.fetchedAt) < FRESH_MS) return cached
  } catch {
    cached = null
  }

  try {
    const [scalesRaw, kpRaw, forecastRaw, alertsRaw] = await Promise.all([
      fetchJson(SWPC_ENDPOINTS.scales),
      fetchJson(SWPC_ENDPOINTS.kp),
      fetchJson(SWPC_ENDPOINTS.forecast),
      fetchJson(SWPC_ENDPOINTS.alerts),
    ])

    const weather: SpaceWeather = {
      fetchedAt: new Date().toISOString(),
      kp: parseKp(kpRaw).slice(-56),
      forecast: parseForecast(forecastRaw).slice(0, 24),
      scales: parseScales(scalesRaw),
      alerts: recentAlerts(parseSwpcAlerts(alertsRaw), 48).slice(0, 16),
    }

    try {
      await env.ORBIT.put(KEY, JSON.stringify(weather), { expirationTtl: WEATHER_CACHE_SECONDS })
    } catch {
      // Non-fatal.
    }
    return weather
  } catch {
    return cached
  }
}
