import { socratesUrl, parseSocrates } from '../../shared/socrates'
import type { ConjunctionReport } from '../../shared/types'
import { SOCRATES_CACHE_SECONDS } from '../../shared/constants'
import type { Env } from '../env'
import { fetchText } from './http'

export async function getConjunctions(env: Env, catnr: number): Promise<ConjunctionReport | null> {
  const key = `soc:v2:${catnr}`

  try {
    const cached = (await env.ORBIT.get(key, 'json')) as ConjunctionReport | null
    if (cached) return cached
  } catch {
    // Cache miss is recoverable; continue to the upstream fetch.
  }

  let html: string
  try {
    html = await fetchText(socratesUrl(catnr), 25_000)
  } catch {
    return null
  }

  const report = parseSocrates(html, catnr)
  if (report.dataCurrentAsOf || report.conjunctions.length > 0) {
    try {
      await env.ORBIT.put(key, JSON.stringify(report), { expirationTtl: SOCRATES_CACHE_SECONDS })
    } catch {
      // Serving the fresh report still works without a cache write.
    }
  }
  return report
}
