import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { app } from './useApp'
import { orbitRealtime } from './useOrbit'

const TICK_INTERVAL_MS = 180

export const positions = shallowRef<Float32Array | null>(null)
export const simTime = ref(Date.now())
export const fps = ref(60)
export const samples = ref(0)

let running = false

export function startSimulation(): void {
  if (running) return
  running = true

  let frame = 0
  let lastPost = 0
  let inFlight = false
  let frames = 0
  let lastFpsAt = performance.now()

  const loop = (now: number) => {
    frame = requestAnimationFrame(loop)
    const t = Date.now() + app.offsetMinutes * 60_000
    simTime.value = t

    frames += 1
    if (now - lastFpsAt >= 1000) {
      fps.value = frames
      frames = 0
      lastFpsAt = now
    }

    if (now - lastPost < TICK_INTERVAL_MS || inFlight) return
    lastPost = now
    inFlight = true
    orbitRealtime
      .tick(t)
      .then((result) => {
        positions.value = result.buffer
        samples.value = result.count
      })
      .catch(() => {
        // A dropped frame is recoverable; the next tick retries.
      })
      .finally(() => {
        inFlight = false
      })
  }

  onMounted(() => {
    frame = requestAnimationFrame(loop)
  })
  onUnmounted(() => {
    cancelAnimationFrame(frame)
    running = false
  })
}

export function useSimulation() {
  return { positions, simTime, fps, samples }
}
