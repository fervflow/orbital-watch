<script setup lang="ts">
import { computed, ref } from 'vue'
import { Crosshair, MapPin, Radar, Send, ArrowRight, Eye, CircleDot } from '@lucide/vue'
import { clamp } from '@shared/geo'
import { app, chatId, jumpTo, selectObject, zone } from '@/composables/useApp'
import { orbitCompute } from '@/composables/useOrbit'
import { useNotifier } from '@/composables/useNotifier'
import { usePasses } from '@/composables/usePasses'
import { useCatalog } from '@/composables/useCatalog'
import { t, useI18n } from '@/lib/i18n'
import { compass, formatDuration, formatNumber, formatUtcDate, formatUtcTime } from '@/lib/format'
import { ZONE_PRESETS, type ZonePreset } from '@/lib/zones'
import { GROUP_COLORS } from '@/lib/palette'
import Badge from './ui/Badge.vue'
import Button from './ui/Button.vue'
import Field from './ui/Field.vue'
import Input from './ui/Input.vue'
import Range from './ui/Range.vue'
import Skeleton from './ui/Skeleton.vue'

const { locale } = useI18n()
const { passes, scanning, error, lastScanAt, scannedCount, scan } = usePasses()
const { status: notifierStatus, scheduled } = useNotifier()
const { catalog } = useCatalog()
const progress = orbitCompute.progress
const progressDone = computed(() => progress.value?.done ?? 0)
const progressTotal = computed(() => progress.value?.total ?? 0)

const visibleCount = ref(8)

const kindById = computed(() => new Map((catalog.value?.objects ?? []).map((object) => [object.id, object.kind])))

const upcoming = computed(() => {
  const cutoff = Date.now() - 60_000
  return passes.value.filter((pass) => pass.set > cutoff).sort((a, b) => a.peak - b.peak)
})

function colorFor(satId: number): string {
  const kind = kindById.value.get(satId)
  return kind ? GROUP_COLORS[kind] : '#3fe0ff'
}

function showDate(index: number): boolean {
  if (index === 0) return true
  const current = shown.value[index]
  const previous = shown.value[index - 1]
  if (!current || !previous) return true
  return new Date(current.peak).toISOString().slice(0, 10) !== new Date(previous.peak).toISOString().slice(0, 10)
}

const shown = computed(() => upcoming.value.slice(0, visibleCount.value))

function updateCoord(axis: 'lat' | 'lon', event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return
  if (axis === 'lat') zone.value = { ...zone.value, lat: clamp(value, -90, 90) }
  else zone.value = { ...zone.value, lon: clamp(value, -180, 180) }
}

function updateName(event: Event) {
  const value = (event.target as HTMLInputElement).value.trim()
  zone.value = { ...zone.value, name: value.slice(0, 48) || 'Zone' }
}

function applyPreset(preset: ZonePreset) {
  zone.value = { ...zone.value, name: preset.name, lat: preset.lat, lon: preset.lon }
}

function isPresetActive(preset: ZonePreset): boolean {
  return Math.abs(zone.value.lat - preset.lat) < 0.01 && Math.abs(zone.value.lon - preset.lon) < 0.01
}

function jump(pass: (typeof upcoming.value)[number]) {
  selectObject(pass.satId)
  jumpTo(pass.peak)
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="scroll-thin flex-1 overflow-y-auto">
      <div class="space-y-3 border-b border-line/70 p-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h3 class="text-xs font-medium text-ink">{{ t('passes.title') }}</h3>
            <p class="mt-0.5 text-[10px] leading-snug text-muted">{{ t('passes.subtitle') }}</p>
          </div>
          <Badge tone="accent"><MapPin class="h-2.5 w-2.5" /> {{ formatNumber(zone.radiusKm, 0) }} km</Badge>
        </div>

        <div>
          <p class="hud-label mb-1.5">{{ t('passes.presets') }}</p>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="preset in ZONE_PRESETS"
              :key="preset.name"
              type="button"
              :title="preset.name"
              class="truncate rounded-[5px] border px-2 py-1.5 text-left text-[10px] transition-colors"
              :class="
                isPresetActive(preset)
                  ? 'border-accent/50 bg-accent/10 text-accent'
                  : 'border-line-2/70 text-muted hover:border-line-2 hover:text-ink-dim'
              "
              @click="applyPreset(preset)"
            >
              {{ preset.name }}
            </button>
          </div>
        </div>

        <Field :label="t('passes.zoneName')">
          <Input :model-value="zone.name" @change="updateName" />
        </Field>

        <div class="grid grid-cols-2 gap-2">
          <Field :label="t('passes.lat')">
            <Input :model-value="zone.lat" type="number" :step="0.0001" mono @change="updateCoord('lat', $event)" />
          </Field>
          <Field :label="t('passes.lon')">
            <Input :model-value="zone.lon" type="number" :step="0.0001" mono @change="updateCoord('lon', $event)" />
          </Field>
        </div>

        <Field :label="t('passes.radius')" :hint="`${formatNumber(zone.radiusKm, 0)} km`">
          <Range v-model="zone.radiusKm" :min="10" :max="500" :step="10" />
        </Field>

        <Field :label="t('passes.minElevation')" :hint="`${formatNumber(zone.minElevation, 0)}°`">
          <Range v-model="zone.minElevation" :min="0" :max="60" :step="1" />
        </Field>

        <div class="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            class="flex-1 justify-start"
            :class="app.zonePickMode && 'border-accent/60 text-accent'"
            @click="app.zonePickMode = !app.zonePickMode"
          >
            <Crosshair class="h-3.5 w-3.5" />
            {{ app.zonePickMode ? t('passes.picking') : t('passes.pick') }}
          </Button>
          <Button variant="primary" size="sm" class="flex-1 justify-start" :disabled="scanning" @click="scan()">
            <Radar class="h-3.5 w-3.5" :class="scanning && 'animate-pulse'" />
            {{ scanning ? t('passes.scanning') : t('passes.scan') }}
          </Button>
        </div>

        <div v-if="scanning" class="space-y-1.5">
          <div class="h-1 overflow-hidden rounded-full bg-line/80">
            <div
              class="h-full bg-accent/70 transition-[width] duration-300"
              :style="{ width: `${progressTotal ? (progressDone / progressTotal) * 100 : 6}%` }"
            />
          </div>
          <p class="mono-tiny">{{ t('passes.progress', { done: progressDone, total: progressTotal }) }}</p>
        </div>
        <p v-else-if="lastScanAt" class="mono-tiny">
          {{ t('common.updated') }} {{ formatUtcTime(lastScanAt) }} UTC · {{ scannedCount }} obj
        </p>
      </div>

      <div class="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-2.5">
        <div v-if="chatId" class="flex items-center gap-1.5 text-[10px] text-ok">
          <Send class="h-3 w-3" />
          <span>{{ t('passes.notifierOn', { n: scheduled }) }}</span>
          <span v-if="notifierStatus === 'syncing'" class="text-muted">· …</span>
        </div>
        <button
          v-else
          type="button"
          class="flex items-center gap-1.5 text-[10px] text-warn transition-opacity hover:opacity-80"
          @click="app.settingsOpen = true"
        >
          <Send class="h-3 w-3" />
          {{ t('passes.notifierOff') }}
        </button>
        <span class="mono-tiny">{{ t('alerts.count', { n: upcoming.length }) }}</span>
      </div>

      <div v-if="error" class="border-b border-line/70 px-4 py-2 text-[10px] text-crit">{{ error }}</div>

      <div v-if="scanning && upcoming.length === 0" class="space-y-2 p-3">
        <Skeleton v-for="index in 5" :key="index" class="h-14 w-full" />
      </div>

      <div v-else-if="upcoming.length === 0" class="p-6 text-center text-[11px] leading-relaxed text-muted">
        {{ t('passes.empty') }}
      </div>

      <ul v-else class="divide-y divide-line/50">
        <li v-for="(pass, index) in shown" :key="`${pass.satId}-${pass.rise}`">
          <button
            type="button"
            class="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
            @click="jump(pass)"
          >
            <div class="w-11 shrink-0 text-center">
              <p class="data-value text-[13px] leading-none text-ink">{{ formatUtcTime(pass.peak) }}</p>
              <p class="mono-tiny mt-1">{{ showDate(index) ? formatUtcDate(pass.peak, locale) : '\u00a0' }}</p>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span class="h-1.5 w-1.5 shrink-0 rounded-full" :style="{ background: colorFor(pass.satId) }" />
                <p class="truncate text-[11px] font-medium text-ink">{{ pass.name }}</p>
                <Eye v-if="pass.visible" class="h-2.5 w-2.5 shrink-0 text-ok" />
                <CircleDot v-if="pass.overhead" class="h-2.5 w-2.5 shrink-0 text-warn" />
              </div>
              <div class="mt-1 flex items-center gap-2">
                <div class="h-1 w-16 overflow-hidden rounded-full bg-line/80">
                  <div class="h-full rounded-full bg-accent/80" :style="{ width: `${(pass.maxElevation / 90) * 100}%` }" />
                </div>
                <span class="data-value text-[9px] text-muted">{{ formatNumber(pass.maxElevation, 0) }}°</span>
                <span class="mono-tiny">· {{ compass(pass.peakAzimuth) }}</span>
                <span class="mono-tiny">· {{ formatDuration(pass.set - pass.rise) }}</span>
              </div>
            </div>
            <ArrowRight class="h-3.5 w-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
          </button>
        </li>
      </ul>

      <div v-if="upcoming.length > shown.length" class="p-3">
        <Button variant="ghost" size="sm" class="w-full" @click="visibleCount += 12">
          {{ t('common.more') }}
        </Button>
      </div>
    </div>
  </div>
</template>
