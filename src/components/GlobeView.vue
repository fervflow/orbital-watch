<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Moon, Sun } from '@lucide/vue'
import Globe, { type GlobeInstance } from 'globe.gl'
import * as THREE from 'three'
import { circlePolygon, footprintAngleDeg } from '@shared/geo'
import { cloudAltitudeBand } from '@shared/kessler'
import { createSatrec, groundTrack, orbitPath, stateAt } from '@shared/orbital'
import type { ObjectKind } from '@shared/types'
import { app, nightTexture, selectObject, zone } from '@/composables/useApp'
import { useCatalog } from '@/composables/useCatalog'
import { orbitRealtime } from '@/composables/useOrbit'
import { t } from '@/lib/i18n'
import { GROUP_COLORS } from '@/lib/palette'
import { formatNumber } from '@/lib/format'

// Two bundled NASA Blue Marble renders: the dim day map and the night-lights
// map, which reads better for geography. Only the selected one is fetched.
const TEXTURES = {
  day: '/textures/earth-dark.jpg',
  night: '/textures/earth-night.jpg',
} as const

interface GlobePoint {
  id: number
  name: string
  kind: ObjectKind
  lat: number
  lon: number
  alt: number
  altKm: number
  speed: number
  sunlit: boolean
  color: string
  size: number
  selected: boolean
}

interface GlobeWithCoords extends GlobeInstance {
  getCoords(lat: number, lng: number, altitude?: number): THREE.Vector3
}

const props = defineProps<{ positions: Float32Array | null; fps: number }>()
const isDev = import.meta.env.DEV

const host = ref<HTMLElement | null>(null)
const globe = shallowRef<GlobeInstance | null>(null)
const { catalog } = useCatalog()

const hover = ref<{ x: number; y: number; name: string; altKm: number; speed: number; kind: ObjectKind } | null>(null)

let points: GlobePoint[] = []
let indexById = new Map<number, number>()
let worldPositions = new Float32Array(0)
let footprintTimer: number | null = null
let kesslerTimer: number | null = null
let resizeObserver: ResizeObserver | null = null
let pointerDown: { x: number; y: number } | null = null
let hoverFrame = 0

const swarm = shallowRef<THREE.Points | null>(null)
const swarmGeometry = shallowRef<THREE.BufferGeometry | null>(null)
const debris = shallowRef<THREE.Points | null>(null)
const debrisGeometry = shallowRef<THREE.BufferGeometry | null>(null)

const selected = computed(() => catalog.value?.objects.find((object) => object.id === app.selectedId) ?? null)
const selectedPoint = computed(() => {
  if (app.selectedId === null) return null
  const index = indexById.get(app.selectedId)
  return index === undefined ? null : points[index] ?? null
})

const zoneRadiusDeg = computed(() => Math.max(0.25, zone.value.radiusKm / 111.32))

const legend = computed(() => [
  { label: t('group.crewed'), color: GROUP_COLORS.crewed },
  { label: t('group.payload'), color: GROUP_COLORS.payload },
  { label: t('group.navigation'), color: GROUP_COLORS.navigation },
  { label: t('group.debris'), color: GROUP_COLORS.debris },
])

const VERTEX_SHADER = `
attribute float aSize;
attribute vec3 aColor;
uniform float uPixelRatio;
varying vec3 vColor;
void main() {
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPixelRatio * (600.0 / -mvPosition.z), 1.0, 26.0 * uPixelRatio);
  gl_Position = projectionMatrix * mvPosition;
}
`

const FRAGMENT_SHADER = `
varying vec3 vColor;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv);
  if (d > 0.5) discard;
  float alpha = smoothstep(0.5, 0.06, d);
  gl_FragColor = vec4(vColor, alpha);
}
`

const swarmMaterial = new THREE.ShaderMaterial({
  uniforms: { uPixelRatio: { value: 1 } },
  vertexShader: VERTEX_SHADER,
  fragmentShader: FRAGMENT_SHADER,
  transparent: true,
  depthWrite: false,
  depthTest: true,
  blending: THREE.AdditiveBlending,
})

function colorFor(point: GlobePoint): THREE.Color {
  return new THREE.Color(point.selected ? '#ffffff' : GROUP_COLORS[point.kind])
}

function sizeFor(point: GlobePoint): number {
  if (point.selected) return 7.4
  if (point.kind === 'debris') return 2.1
  if (point.kind === 'geo') return 3.4
  return 3.1
}

function disposeSwarm() {
  const instance = globe.value
  if (swarm.value && instance) instance.scene().remove(swarm.value)
  swarmGeometry.value?.dispose()
  swarm.value = null
  swarmGeometry.value = null
}

function buildSwarm() {
  const instance = globe.value as GlobeWithCoords | null
  const objects = catalog.value?.objects ?? []
  if (!instance) return

  disposeSwarm()

  const when = new Date(Date.now() + app.offsetMinutes * 60_000)
  points = objects.map((object) => {
    let lat = 0
    let lon = 0
    let altKm = 0
    let speed = 0
    let sunlit = true
    try {
      const state = stateAt(createSatrec(object.omm), when)
      if (state) {
        lat = state.lat
        lon = state.lon
        altKm = state.altKm
        speed = state.speedKmS
        sunlit = state.sunlit
      }
    } catch {
      // The worker overwrites this point on the next tick.
    }
    return {
      id: object.id,
      name: object.name,
      kind: object.kind,
      lat,
      lon,
      alt: Math.max(0.004, altKm / 6371.0088),
      altKm,
      speed,
      sunlit,
      color: GROUP_COLORS[object.kind],
      size: 2.6,
      selected: object.id === app.selectedId,
    }
  })
  indexById = new Map(points.map((point, index) => [point.id, index]))

  const count = points.length
  worldPositions = new Float32Array(count * 3)
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const sizes = new Float32Array(count)

  for (let index = 0; index < count; index += 1) {
    const point = points[index] as GlobePoint
    const coords = instance.getCoords(point.lat, point.lon, point.alt)
    positions[index * 3] = coords.x
    positions[index * 3 + 1] = coords.y
    positions[index * 3 + 2] = coords.z
    worldPositions[index * 3] = coords.x
    worldPositions[index * 3 + 1] = coords.y
    worldPositions[index * 3 + 2] = coords.z
    const color = colorFor(point)
    colors[index * 3] = color.r
    colors[index * 3 + 1] = color.g
    colors[index * 3 + 2] = color.b
    sizes[index] = sizeFor(point)
  }

  const positionAttribute = new THREE.BufferAttribute(positions, 3)
  positionAttribute.setUsage(THREE.DynamicDrawUsage)
  const colorAttribute = new THREE.BufferAttribute(colors, 3)
  colorAttribute.setUsage(THREE.DynamicDrawUsage)
  const sizeAttribute = new THREE.BufferAttribute(sizes, 1)
  sizeAttribute.setUsage(THREE.DynamicDrawUsage)

  geometry.setAttribute('position', positionAttribute)
  geometry.setAttribute('aColor', colorAttribute)
  geometry.setAttribute('aSize', sizeAttribute)

  const cloud = new THREE.Points(geometry, swarmMaterial)
  cloud.frustumCulled = false
  cloud.renderOrder = 2
  instance.scene().add(cloud)

  swarmGeometry.value = geometry
  swarm.value = cloud
  swarmMaterial.uniforms.uPixelRatio!.value = instance.renderer().getPixelRatio()
}

function applyPositions(buffer: Float32Array) {
  const instance = globe.value as GlobeWithCoords | null
  const geometry = swarmGeometry.value
  if (!instance || !geometry || points.length === 0) return

  const positionAttribute = geometry.getAttribute('position') as THREE.BufferAttribute
  const colorAttribute = geometry.getAttribute('aColor') as THREE.BufferAttribute
  const sizeAttribute = geometry.getAttribute('aSize') as THREE.BufferAttribute
  const count = Math.min(points.length, Math.floor(buffer.length / 5))

  for (let index = 0; index < count; index += 1) {
    const point = points[index] as GlobePoint
    const offset = index * 5
    const lat = buffer[offset] as number
    if (Number.isNaN(lat)) continue
    point.lat = lat
    point.lon = buffer[offset + 1] as number
    point.altKm = buffer[offset + 2] as number
    point.alt = Math.max(0.004, point.altKm / 6371.0088)
    point.speed = buffer[offset + 3] as number
    point.sunlit = buffer[offset + 4] === 1
    point.selected = point.id === app.selectedId

    const coords = instance.getCoords(point.lat, point.lon, point.alt)
    positionAttribute.setXYZ(index, coords.x, coords.y, coords.z)
    worldPositions[index * 3] = coords.x
    worldPositions[index * 3 + 1] = coords.y
    worldPositions[index * 3 + 2] = coords.z

    const color = colorFor(point)
    colorAttribute.setXYZ(index, color.r, color.g, color.b)
    sizeAttribute.setX(index, sizeFor(point))
  }

  positionAttribute.needsUpdate = true
  colorAttribute.needsUpdate = true
  sizeAttribute.needsUpdate = true
}

function refreshColors() {
  const geometry = swarmGeometry.value
  if (!geometry) return
  const colorAttribute = geometry.getAttribute('aColor') as THREE.BufferAttribute
  const sizeAttribute = geometry.getAttribute('aSize') as THREE.BufferAttribute
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index] as GlobePoint
    point.selected = point.id === app.selectedId
    const color = colorFor(point)
    colorAttribute.setXYZ(index, color.r, color.g, color.b)
    sizeAttribute.setX(index, sizeFor(point))
  }
  colorAttribute.needsUpdate = true
  sizeAttribute.needsUpdate = true
}

function rebuildPaths() {
  const instance = globe.value
  if (!instance) return
  const object = selected.value
  if (!object) {
    instance.pathsData([])
    return
  }

  const when = new Date(Date.now() + app.offsetMinutes * 60_000)
  const rec = createSatrec(object.omm)
  const orbit = orbitPath(rec, when, 100, 30)
  const track = groundTrack(rec, when, 100, 30).map((point) => [point.lat, point.lon, 0.0018] as [number, number, number])

  const paths: { points: [number, number, number][]; color: string; kind: string }[] = [
    { points: orbit, color: '#8b9dff', kind: 'orbit' },
    { points: track, color: '#3fe0ff', kind: 'track' },
  ]

  const index = indexById.get(object.id)
  const point = index === undefined ? null : points[index]
  if (point && Number.isFinite(point.lat)) {
    const angularRadius = footprintAngleDeg(point.altKm)
    if (angularRadius > 0.2) {
      const circle = circlePolygon({ lat: point.lat, lon: point.lon }, (angularRadius * Math.PI * 6371.0088) / 180, 96)
      paths.push({
        points: circle.map(([lat, lon]) => [lat, lon, 0.0016] as [number, number, number]),
        color: 'rgba(63,224,255,0.32)',
        kind: 'footprint',
      })
    }
  }

  const zoneCircle = circlePolygon({ lat: zone.value.lat, lon: zone.value.lon }, zone.value.radiusKm, 64)
  paths.push({
    points: zoneCircle.map(([lat, lon]) => [lat, lon, 0.0022] as [number, number, number]),
    color: '#fbbf24',
    kind: 'zone',
  })

  instance.pathsData(paths)
}

function focusSelection() {
  const point = selectedPoint.value
  const instance = globe.value
  if (!point || !instance) return
  instance.pointOfView({ lat: point.lat, lng: point.lon, altitude: 2.05 }, 1200)
}

function syncAutoRotate() {
  const controls = globe.value?.controls()
  if (!controls) return
  controls.autoRotate = app.selectedId === null && !app.kessler
}

function updateZoneLayers() {
  const instance = globe.value
  if (!instance) return
  instance.ringsData([
    {
      lat: zone.value.lat,
      lng: zone.value.lon,
      maxR: Math.max(2.4, zoneRadiusDeg.value * 2.5),
      propagationSpeed: 0.9,
      repeatPeriod: 1900,
    },
  ])
  instance.labelsData([
    {
      lat: zone.value.lat,
      lng: zone.value.lon,
      text: zone.value.name,
      size: 0.85,
      color: '#d9ecff',
      dotRadius: 0.16,
      altitude: 0.012,
    },
  ])
}

function nearestPoint(clientX: number, clientY: number): GlobePoint | null {
  const instance = globe.value
  const element = host.value
  if (!instance || !element) return null
  const rect = element.getBoundingClientRect()
  const x = clientX - rect.left
  const y = clientY - rect.top
  const camera = instance.camera()
  const horizonSquared = 100 * 100

  const width = element.clientWidth
  const height = element.clientHeight
  const scratch = new THREE.Vector3()

  let best: GlobePoint | null = null
  let bestDistance = 18 * 18

  for (let index = 0; index < points.length; index += 1) {
    const point = points[index] as GlobePoint
    if (!Number.isFinite(point.lat)) continue

    const wx = worldPositions[index * 3] as number
    const wy = worldPositions[index * 3 + 1] as number
    const wz = worldPositions[index * 3 + 2] as number
    if (wx * camera.position.x + wy * camera.position.y + wz * camera.position.z < horizonSquared) continue

    scratch.set(wx, wy, wz).project(camera)
    const sx = (scratch.x * 0.5 + 0.5) * width
    const sy = (-scratch.y * 0.5 + 0.5) * height
    const dx = sx - x
    const dy = sy - y
    // When a payload and a debris object overlap on screen, the payload wins.
    const distance = dx * dx + dy * dy + (point.kind === 'debris' ? 70 : 0)
    if (distance < bestDistance) {
      bestDistance = distance
      best = point
    }
  }
  return best
}

function onPointerDown(event: PointerEvent) {
  pointerDown = { x: event.clientX, y: event.clientY }
}

function onPointerUp(event: PointerEvent) {
  if (!pointerDown) return
  const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y)
  pointerDown = null
  if (moved > 6) return

  const hit = nearestPoint(event.clientX, event.clientY)
  if (hit) {
    selectObject(hit.id)
    return
  }
  if (app.zonePickMode) {
    const element = host.value
    const instance = globe.value
    if (!element || !instance) return
    const rect = element.getBoundingClientRect()
    const coords = instance.toGlobeCoords(event.clientX - rect.left, event.clientY - rect.top)
    if (coords) {
      zone.value = { ...zone.value, lat: coords.lat, lon: coords.lng }
      app.zonePickMode = false
    }
  }
}

function onPointerMove(event: PointerEvent) {
  if (hoverFrame) return
  const { clientX, clientY } = event
  hoverFrame = requestAnimationFrame(() => {
    hoverFrame = 0
    const element = host.value
    if (!element) return
    const hit = nearestPoint(clientX, clientY)
    if (!hit) {
      hover.value = null
      element.style.cursor = app.zonePickMode ? 'crosshair' : ''
      return
    }
    const rect = element.getBoundingClientRect()
    hover.value = {
      x: clientX - rect.left + 14,
      y: clientY - rect.top + 14,
      name: hit.name,
      altKm: hit.altKm,
      speed: hit.speed,
      kind: hit.kind,
    }
    element.style.cursor = 'pointer'
  })
}

function onPointerLeave() {
  hover.value = null
}

async function ensureDebrisLayer() {
  const instance = globe.value as GlobeWithCoords | null
  const state = app.kessler
  if (!instance || !state || debris.value) return

  const created = await orbitRealtime.kesslerInit(
    state.satId,
    Date.now() + app.offsetMinutes * 60_000,
    state.count,
    20261206,
  )
  if (!app.kessler || app.kessler.satId !== state.satId) return
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array(created.count * 3)
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.PointsMaterial({
    color: new THREE.Color('#ffb27a'),
    size: 1.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const cloud = new THREE.Points(geometry, material)
  cloud.frustumCulled = false
  instance.scene().add(cloud)
  debris.value = cloud
  debrisGeometry.value = geometry
}

function removeDebrisLayer() {
  const cloud = debris.value
  const instance = globe.value
  if (cloud && instance) {
    instance.scene().remove(cloud)
    cloud.geometry.dispose()
    ;(cloud.material as THREE.Material).dispose()
  }
  debris.value = null
  debrisGeometry.value = null
}

async function pumpKessler() {
  const state = app.kessler
  const instance = globe.value as GlobeWithCoords | null
  const geometry = debrisGeometry.value
  if (!state?.playing || !instance || !geometry) return

  state.elapsed += 0.18 * 60
  const { frame } = await orbitRealtime.kesslerFrame(state.satId, state.elapsed)
  const attribute = geometry.getAttribute('position') as THREE.BufferAttribute
  const count = Math.min(attribute.count, Math.floor(frame.length / 3))

  for (let index = 0; index < count; index += 1) {
    const lat = frame[index * 3] as number
    const lon = frame[index * 3 + 1] as number
    const altitude = frame[index * 3 + 2] as number
    const coords = instance.getCoords(lat, lon, Math.max(0.004, altitude / 6371.0088))
    attribute.setXYZ(index, coords.x, coords.y, coords.z)
  }
  attribute.needsUpdate = true

  if (state.band === null || Math.random() < 0.12) {
    const band = cloudAltitudeBand(frame)
    state.band = { min: band.min, max: band.max }
  }
}

onMounted(() => {
  const element = host.value
  if (!element) return

  const instance = new Globe(element, { animateIn: false })
    .globeImageUrl(nightTexture.value ? TEXTURES.night : TEXTURES.day)
    .backgroundColor('rgba(0,0,0,0)')
    .showAtmosphere(true)
    .atmosphereColor('#3fa9ff')
    .atmosphereAltitude(0.15)
    .showGraticules(true)
    .pathPoints('points')
    .pathPointAlt((point) => (point as [number, number, number])[2])
    .pathColor('color')
    .pathStroke((path) => ((path as { kind: string }).kind === 'orbit' ? 0.55 : 1.1))
    .pathDashLength(0.28)
    .pathDashGap(0.12)
    .pathDashAnimateTime(16000)
    .pathTransitionDuration(0)
    .ringColor(() => '#3fe0ff')
    .ringMaxRadius('maxR')
    .ringPropagationSpeed('propagationSpeed')
    .ringRepeatPeriod('repeatPeriod')
    .labelText('text')
    .labelSize('size')
    .labelColor('color')
    .labelDotRadius('dotRadius')
    .labelAltitude('altitude')

  instance.width(element.clientWidth).height(element.clientHeight)
  instance.pointOfView({ lat: zone.value.lat, lng: zone.value.lon, altitude: 2.3 }, 0)

  const material = instance.globeMaterial() as THREE.MeshPhongMaterial
  material.emissive = new THREE.Color('#0a1c2e')
  // City lights already carry their own glow; dimming the emissive keeps them
  // from washing out. The day map needs the boost to stay readable.
  material.emissiveIntensity = nightTexture.value ? 0.5 : 0.9
  material.specular = new THREE.Color('#12314a')
  material.shininess = 9

  const controls = instance.controls()
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.rotateSpeed = 0.55
  controls.zoomSpeed = 0.7
  controls.minDistance = 130
  controls.maxDistance = 620
  controls.autoRotate = true
  controls.autoRotateSpeed = 0.32

  globe.value = instance
  buildSwarm()
  updateZoneLayers()
  rebuildPaths()

  element.addEventListener('pointerdown', onPointerDown)
  element.addEventListener('pointerup', onPointerUp)
  element.addEventListener('pointermove', onPointerMove)
  element.addEventListener('pointerleave', onPointerLeave)

  resizeObserver = new ResizeObserver(() => {
    instance.width(element.clientWidth).height(element.clientHeight)
    swarmMaterial.uniforms.uPixelRatio!.value = instance.renderer().getPixelRatio()
  })
  resizeObserver.observe(element)

  footprintTimer = window.setInterval(rebuildPaths, 1500)
  kesslerTimer = window.setInterval(() => void pumpKessler(), 180)
})

onBeforeUnmount(() => {
  const element = host.value
  if (element) {
    element.removeEventListener('pointerdown', onPointerDown)
    element.removeEventListener('pointerup', onPointerUp)
    element.removeEventListener('pointermove', onPointerMove)
    element.removeEventListener('pointerleave', onPointerLeave)
  }
  if (hoverFrame) cancelAnimationFrame(hoverFrame)
  if (resizeObserver) resizeObserver.disconnect()
  if (footprintTimer) window.clearInterval(footprintTimer)
  if (kesslerTimer) window.clearInterval(kesslerTimer)
  removeDebrisLayer()
  disposeSwarm()
  globe.value?._destructor()
  globe.value = null
})

watch(
  () => catalog.value?.generatedAt,
  () => {
    buildSwarm()
    rebuildPaths()
  },
)

watch(
  () => props.positions,
  (buffer) => {
    if (buffer) applyPositions(buffer)
  },
)

watch(
  () => app.selectedId,
  () => {
    refreshColors()
    rebuildPaths()
    focusSelection()
    syncAutoRotate()
  },
)

watch(
  () => nightTexture.value,
  (night) => {
    const instance = globe.value
    if (!instance) return
    instance.globeImageUrl(night ? TEXTURES.night : TEXTURES.day)
    const material = instance.globeMaterial() as THREE.MeshPhongMaterial
    material.emissiveIntensity = night ? 0.5 : 0.9
  },
)

watch(
  () => [zone.value.lat, zone.value.lon, zone.value.radiusKm, zone.value.name],
  () => {
    updateZoneLayers()
    rebuildPaths()
  },
)

watch(
  () => [app.offsetMinutes, app.selectedId],
  () => rebuildPaths(),
)

watch(
  () => app.kessler?.satId ?? null,
  async (satId) => {
    if (satId === null) removeDebrisLayer()
    else await ensureDebrisLayer()
    syncAutoRotate()
  },
)

watch(
  () => app.zonePickMode,
  (picking) => {
    if (host.value) host.value.style.cursor = picking ? 'crosshair' : ''
  },
)
</script>

<template>
  <div class="relative h-full w-full overflow-hidden rounded-[12px] border border-line/60 bg-abyss/40 corner-frame">
    <div ref="host" class="globe-host absolute inset-0" />

    <div class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,transparent_40%,rgba(4,6,11,0.66)_100%)]" />

    <div class="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
      <div class="flex items-start justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-2 rounded-[6px] border border-line/70 bg-void/60 px-2.5 py-1.5 backdrop-blur">
            <span class="live-dot" />
            <span class="mono-tiny text-ink-dim">{{ app.offsetMinutes === 0 ? t('common.live') : t('common.simulated') }}</span>
            <template v-if="isDev">
              <span class="h-3 w-px bg-line-2" />
              <span class="data-value text-[10px] text-accent">{{ formatNumber(props.fps, 0) }} FPS</span>
            </template>
            <span class="h-3 w-px bg-line-2" />
            <span class="data-value text-[10px] text-ink-dim">{{ catalog?.objects.length ?? 0 }} OBJ</span>
          </div>

          <button
            type="button"
            role="switch"
            :aria-checked="nightTexture"
            :title="t(nightTexture ? 'globe.day' : 'globe.night')"
            class="pointer-events-auto flex items-center gap-1.5 rounded-[6px] border px-2 py-1.5 backdrop-blur transition-colors"
            :class="nightTexture
              ? 'border-accent/50 bg-accent/10 text-accent'
              : 'border-line/70 bg-void/60 text-ink-dim hover:border-line-2'"
            @click="nightTexture = !nightTexture"
          >
            <Moon v-if="!nightTexture" class="h-3 w-3" />
            <Sun v-else class="h-3 w-3" />
            <span class="mono-tiny whitespace-nowrap">{{ t(nightTexture ? 'globe.day' : 'globe.night') }}</span>
          </button>
        </div>

        <div v-if="selectedPoint" class="max-w-[46%] rounded-[6px] border border-line/70 bg-void/60 px-2.5 py-1.5 text-right backdrop-blur">
          <p class="mono-tiny">{{ t('nav.track') }}</p>
          <p class="truncate text-[11px] font-medium text-ink">{{ selectedPoint.name }}</p>
          <p class="data-value text-[9px] text-muted">
            {{ formatNumber(selectedPoint.altKm, 0) }} km · {{ formatNumber(selectedPoint.speed, 2) }} km/s
          </p>
        </div>
      </div>

      <div class="flex items-end justify-between gap-3">
        <div class="hidden items-center gap-3 rounded-[6px] border border-line/60 bg-void/55 px-2.5 py-1.5 backdrop-blur md:flex">
          <span v-for="item in legend" :key="item.label" class="flex items-center gap-1.5">
            <span class="h-1.5 w-1.5 rounded-full" :style="{ background: item.color, boxShadow: `0 0 6px ${item.color}` }" />
            <span class="mono-tiny whitespace-nowrap">{{ item.label }}</span>
          </span>
          <span class="flex items-center gap-1.5">
            <span class="h-1.5 w-3 rounded-full bg-warn" />
            <span class="mono-tiny">{{ t('globe.zone') }}</span>
          </span>
        </div>

        <p class="mono-tiny hidden text-right text-muted/80 sm:block">{{ t('globe.hint') }}</p>
      </div>
    </div>

    <div
      v-if="hover"
      class="pointer-events-none absolute z-10 rounded-[6px] border border-line-2 bg-void/95 px-2.5 py-1.5 shadow-[0_16px_40px_-16px_#000] backdrop-blur"
      :style="{ left: `${hover.x}px`, top: `${hover.y}px` }"
    >
      <p class="text-[10px] font-medium uppercase tracking-[0.12em] text-ink">{{ hover.name }}</p>
      <p class="data-value mt-0.5 text-[9px] text-muted">
        {{ formatNumber(hover.altKm, 0) }} km · {{ formatNumber(hover.speed, 2) }} km/s
      </p>
    </div>

    <div
      v-if="app.zonePickMode"
      class="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full border border-accent/40 bg-void/80 px-3 py-1.5 text-[10px] text-accent backdrop-blur"
    >
      {{ t('passes.picking') }}
    </div>

    <div
      v-if="app.kessler"
      class="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full border border-warn/40 bg-void/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-warn backdrop-blur"
    >
      Kessler · T+{{ Math.floor(app.kessler.elapsed / 60) }}m
    </div>
  </div>
</template>
