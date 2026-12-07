import { ref } from 'vue'
import type { Pass, SatObject, Zone } from '@shared/types'

export interface ProximityPair {
  a: number
  b: number
  aName: string
  bName: string
  km: number
}

interface Pending {
  resolve: (value: never) => void
  reject: (reason: Error) => void
}

interface WorkerMessage {
  id: number
  ok: boolean
  type?: string
  error?: string
  done?: number
  total?: number
  count?: number
  buffer?: Float32Array
  passes?: Pass[]
  scanned?: number
  pairs?: ProximityPair[]
  evaluated?: number
  frame?: Float32Array
}

/**
 * Thin typed RPC over a module worker. Two instances are used: one dedicated
 * to the per-frame propagation (must never stall) and one for heavy scans.
 */
class OrbitClient {
  private worker: Worker | null = null
  private sequence = 0
  private pending = new Map<number, Pending>()
  readonly progress = ref<{ done: number; total: number } | null>(null)

  private ensure(): Worker {
    if (this.worker) return this.worker
    const worker = new Worker(new URL('../workers/orbit.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data
      if (message.type === 'progress') {
        this.progress.value = { done: message.done ?? 0, total: message.total ?? 0 }
        return
      }
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.ok) pending.resolve(message as never)
      else pending.reject(new Error(message.error ?? 'worker error'))
    }
    worker.onerror = (event) => {
      for (const pending of this.pending.values()) pending.reject(new Error(event.message))
      this.pending.clear()
    }
    this.worker = worker
    return worker
  }

  private call<T>(message: Record<string, unknown>): Promise<T> {
    const id = (this.sequence += 1)
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: never) => void, reject })
      this.ensure().postMessage({ ...message, id })
    })
  }

  private ready = false

  async init(objects: SatObject[]): Promise<{ count: number }> {
    const result = await this.call<{ count: number }>({ type: 'init', objects })
    this.ready = true
    return result
  }

  async ensureReady(objects: SatObject[]): Promise<void> {
    if (!this.ready) await this.init(objects)
  }

  tick(t: number): Promise<{ buffer: Float32Array; count: number; t: number }> {
    return this.call({ type: 'tick', t })
  }

  passes(input: {
    t: number
    zone: Zone
    horizonHours: number
    stepSeconds: number
    minElevation: number
    includeDebris: boolean
  }): Promise<{ passes: Pass[]; scanned: number }> {
    this.progress.value = { done: 0, total: 0 }
    return this.call({
      type: 'passes',
      ...input,
      // Vue reactive objects are proxies and cannot be structured-cloned.
      zone: { ...input.zone },
    })
  }

  proximity(t: number, thresholdKm: number): Promise<{ pairs: ProximityPair[]; evaluated: number }> {
    return this.call({ type: 'proximity', t, thresholdKm })
  }

  kesslerInit(satId: number, t: number, count: number, seed: number): Promise<{ count: number; name: string }> {
    return this.call({ type: 'kesslerInit', satId, t, count, seed })
  }

  kesslerFrame(satId: number, elapsed: number): Promise<{ frame: Float32Array; count: number }> {
    return this.call({ type: 'kesslerFrame', satId, elapsed })
  }
}

export const orbitRealtime = new OrbitClient()
export const orbitCompute = new OrbitClient()
