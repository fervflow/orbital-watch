/// <reference lib="webworker" />
import { cloudAt, createDebrisCloud, type DebrisCloud } from '@shared/kessler'
import { createSatrec, distanceKm, maxReachDeg, orbitalPeriodMin, stateAt, type SatRec } from '@shared/orbital'
import { predictPasses } from '@shared/passes'
import type { Pass, SatObject, SatState, Zone } from '@shared/types'

interface Registration {
  object: SatObject
  rec: SatRec | null
}

type Request =
  | { id: number; type: 'init'; objects: SatObject[] }
  | { id: number; type: 'tick'; t: number }
  | { id: number; type: 'passes'; t: number; zone: Zone; horizonHours: number; stepSeconds: number; minElevation: number; includeDebris: boolean }
  | { id: number; type: 'proximity'; t: number; thresholdKm: number }
  | { id: number; type: 'kesslerInit'; satId: number; t: number; count: number; seed: number }
  | { id: number; type: 'kesslerFrame'; satId: number; elapsed: number }

const ctx = self as unknown as {
  postMessage: (message: unknown, transfer?: Transferable[]) => void
  addEventListener: (type: 'message', listener: (event: MessageEvent<Request>) => void) => void
}

let registry: Registration[] = []
const clouds = new Map<number, DebrisCloud>()

function reply(id: number, payload: Record<string, unknown>, transfer: Transferable[] = []) {
  ctx.postMessage({ id, ok: true, ...payload }, transfer)
}

function fail(id: number, error: string) {
  ctx.postMessage({ id, ok: false, error })
}

function initialize(objects: SatObject[]) {
  const next: Registration[] = []
  for (const object of objects) {
    try {
      next.push({ object, rec: createSatrec(object.omm) })
    } catch {
      // Keep a placeholder so registry indices stay aligned with the client's
      // catalog array; the tick writes NaN for this object.
      next.push({ object, rec: null })
    }
  }
  registry = next
  return registry.length
}

ctx.addEventListener('message', (event) => {
  const message = event.data
  try {
    switch (message.type) {
      case 'init': {
        reply(message.id, { count: initialize(message.objects) })
        return
      }

      case 'tick': {
        const date = new Date(message.t)
        const buffer = new Float32Array(registry.length * 5)
        for (let index = 0; index < registry.length; index += 1) {
          const registration = registry[index] as Registration
          const state = registration.rec ? stateAt(registration.rec, date) : null
          const offset = index * 5
          if (!state) {
            buffer[offset] = Number.NaN
            continue
          }
          buffer[offset] = state.lat
          buffer[offset + 1] = state.lon
          buffer[offset + 2] = state.altKm
          buffer[offset + 3] = state.speedKmS
          buffer[offset + 4] = state.sunlit ? 1 : 0
        }
        reply(message.id, { t: message.t, count: registry.length, buffer }, [buffer.buffer])
        return
      }

      case 'passes': {
        const zone = message.zone
        const from = new Date(message.t)
        const candidates: (Registration & { rec: SatRec })[] = []
        for (const entry of registry) {
          if (!entry.rec) continue
          if (!message.includeDebris && entry.object.kind === 'debris') continue
          if (orbitalPeriodMin(entry.object.omm) >= 800) continue
          if (maxReachDeg(entry.object.omm) < Math.abs(zone.lat) - 1) continue
          candidates.push(entry as Registration & { rec: SatRec })
        }

        const passes: Pass[] = []
        for (let index = 0; index < candidates.length; index += 1) {
          const entry = candidates[index] as Registration & { rec: SatRec }
          const found = predictPasses(entry.rec, zone, from, {
            horizonHours: message.horizonHours,
            stepSeconds: message.stepSeconds,
            minElevation: message.minElevation,
            name: entry.object.name,
            maxPasses: 4,
          })
          passes.push(...found)
          if (index % 25 === 0) {
            ctx.postMessage({ id: message.id, ok: true, type: 'progress', done: index + 1, total: candidates.length })
          }
          if (passes.length > 240) break
        }

        passes.sort((a, b) => a.rise - b.rise)
        reply(message.id, { passes: passes.slice(0, 90), scanned: candidates.length })
        return
      }

      case 'proximity': {
        const date = new Date(message.t)
        const states: { entry: Registration; state: SatState }[] = []
        for (const entry of registry) {
          if (!entry.rec) continue
          const state = stateAt(entry.rec, date)
          if (state) states.push({ entry, state })
        }

        const pairs: { a: number; b: number; aName: string; bName: string; km: number }[] = []
        for (let i = 0; i < states.length; i += 1) {
          const left = states[i] as { entry: Registration; state: SatState }
          for (let j = i + 1; j < states.length; j += 1) {
            const right = states[j] as { entry: Registration; state: SatState }
            const km = distanceKm(left.state.eci, right.state.eci)
            if (km <= message.thresholdKm) {
              pairs.push({
                a: left.entry.object.id,
                b: right.entry.object.id,
                aName: left.entry.object.name,
                bName: right.entry.object.name,
                km,
              })
            }
          }
        }
        pairs.sort((a, b) => a.km - b.km)
        reply(message.id, { pairs: pairs.slice(0, 20), evaluated: states.length })
        return
      }

      case 'kesslerInit': {
        const entry = registry.find((item) => item.object.id === message.satId)
        if (!entry?.rec) {
          fail(message.id, 'object not found')
          return
        }
        const cloud = createDebrisCloud(entry.rec, entry.object.omm, new Date(message.t), message.count, message.seed)
        if (!cloud) {
          fail(message.id, 'propagation failed at the fragmentation epoch')
          return
        }
        clouds.set(message.satId, cloud)
        reply(message.id, { count: cloud.fragments.length, name: entry.object.name })
        return
      }

      case 'kesslerFrame': {
        const cloud = clouds.get(message.satId)
        if (!cloud) {
          fail(message.id, 'cloud not initialised')
          return
        }
        const frame = cloudAt(cloud, message.elapsed)
        reply(message.id, { frame, count: cloud.fragments.length }, [frame.buffer])
        return
      }
    }
  } catch (error) {
    fail(message.id, error instanceof Error ? error.message : String(error))
  }
})
