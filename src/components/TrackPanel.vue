<script setup lang="ts">
import { computed } from 'vue'
import { Activity, Crosshair, FlaskConical, Radar, Radio, Satellite, Sun, Moon } from '@lucide/vue'
import { app, setTab } from '@/composables/useApp'
import { useTelemetry } from '@/composables/useTelemetry'
import { t, useI18n, type MessageKey } from '@/lib/i18n'
import { formatLat, formatLon } from '@shared/geo'
import { formatNumber, formatUtcDate, formatUtcTime, tleAgeDays } from '@/lib/format'
import { GROUP_COLORS, GROUP_LABEL_KEY } from '@/lib/palette'
import Badge from './ui/Badge.vue'
import Button from './ui/Button.vue'
import Stat from './ui/Stat.vue'

const { locale } = useI18n()
const { selected, telemetry, derived } = useTelemetry()

const age = computed(() => (derived.value ? tleAgeDays(derived.value.epoch) : 0))
const ageTone = computed(() => (age.value > 7 ? 'crit' : age.value > 3 ? 'warn' : 'ok'))
const kindLabel = computed(() => (selected.value ? t(GROUP_LABEL_KEY[selected.value.kind] as MessageKey) : ''))
const kindColor = computed(() => (selected.value ? GROUP_COLORS[selected.value.kind] : '#3fe0ff'))

function simulate() {
  if (!selected.value) return
  app.kessler = {
    satId: selected.value.id,
    name: selected.value.name,
    count: 600,
    elapsed: 0,
    playing: true,
    band: null,
    affected: 0,
  }
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <template v-if="!selected">
      <div class="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <div class="relative grid h-24 w-24 place-items-center">
          <span class="absolute inset-0 rounded-full border border-line-2/70" />
          <span class="absolute inset-4 rounded-full border border-line-2/50" />
          <span class="absolute inset-8 rounded-full border border-accent/20" />
          <svg viewBox="0 0 100 100" class="absolute inset-0 h-full w-full animate-[spin_26s_linear_infinite]">
            <circle cx="50" cy="4" r="2.4" fill="#3fe0ff" />
          </svg>
          <Satellite class="h-6 w-6 text-muted" />
        </div>
        <div>
          <p class="text-sm font-medium text-ink">{{ t('track.emptyTitle') }}</p>
          <p class="mx-auto mt-1.5 max-w-[240px] text-[11px] leading-relaxed text-muted">{{ t('track.emptyBody') }}</p>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="scroll-thin flex-1 overflow-y-auto">
        <div class="border-b border-line/70 p-4">
          <div class="mb-2 flex items-center gap-2">
            <span class="h-2 w-2 rounded-full" :style="{ background: kindColor, boxShadow: `0 0 10px ${kindColor}` }" />
            <Badge tone="muted">{{ kindLabel }}</Badge>
            <Badge :tone="telemetry?.sunlit ? 'ok' : 'warn'">
              <Sun v-if="telemetry?.sunlit" class="h-2.5 w-2.5" />
              <Moon v-else class="h-2.5 w-2.5" />
              {{ telemetry?.sunlit ? t('track.sunlit') : t('track.eclipse') }}
            </Badge>
          </div>
          <h3 class="text-lg font-semibold leading-tight tracking-tight text-ink">{{ selected.name }}</h3>
          <p class="data-value mt-1 text-[10px] text-muted">
            {{ t('track.norad') }} {{ selected.id }} · {{ selected.omm.OBJECT_ID || '—' }}
          </p>
        </div>

        <div class="border-b border-line/70 p-4">
          <div class="mb-2 flex items-center justify-between">
            <span class="hud-label">{{ t('track.livePosition') }}</span>
            <span class="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-ok">
              <span class="live-dot" /> LIVE
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-[6px] border border-line/70 bg-void/40 px-2.5 py-2">
              <p class="mono-tiny mb-0.5">{{ t('track.lat') }}</p>
              <p class="data-value text-[12px] text-ink">{{ telemetry ? formatLat(telemetry.lat) : '—' }}</p>
            </div>
            <div class="rounded-[6px] border border-line/70 bg-void/40 px-2.5 py-2">
              <p class="mono-tiny mb-0.5">{{ t('track.lon') }}</p>
              <p class="data-value text-[12px] text-ink">{{ telemetry ? formatLon(telemetry.lon) : '—' }}</p>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-x-4 gap-y-4 border-b border-line/70 p-4">
          <Stat :label="t('track.altitude')" :value="telemetry ? formatNumber(telemetry.altKm, 1) : '—'" unit="km" tone="accent" />
          <Stat :label="t('track.speed')" :value="telemetry ? formatNumber(telemetry.speedKmS, 2) : '—'" unit="km/s" />
          <Stat :label="t('track.period')" :value="derived ? formatNumber(derived.period, 1) : '—'" unit="min" />
          <Stat :label="t('track.inclination')" :value="derived ? formatNumber(derived.inclination, 2) : '—'" unit="°" />
          <Stat :label="t('track.eccentricity')" :value="derived ? formatNumber(derived.eccentricity, 5) : '—'" />
          <Stat :label="t('track.class')" :value="derived?.orbitClass ?? '—'" />
        </div>

        <div class="space-y-2 border-b border-line/70 p-4">
          <div class="flex items-center justify-between gap-2">
            <span class="hud-label">{{ t('track.age') }}</span>
            <Badge :tone="ageTone">{{ formatNumber(age, 2) }} d</Badge>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="hud-label">{{ t('track.epoch') }}</span>
            <span class="data-value text-[10px] text-ink-dim">
              {{ formatUtcDate(derived?.epoch ?? '', locale) }} · {{ formatUtcTime(derived?.epoch ?? '') }}
            </span>
          </div>
        </div>

        <div class="p-4">
          <p class="hud-label mb-2">{{ t('track.actions') }}</p>
          <div class="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" class="justify-start" @click="setTab('passes')">
              <Radar class="h-3.5 w-3.5" />
              {{ t('track.showPasses') }}
            </Button>
            <Button variant="outline" size="sm" class="justify-start" @click="setTab('risk')">
              <Activity class="h-3.5 w-3.5" />
              {{ t('track.conjunctions') }}
            </Button>
            <Button variant="danger" size="sm" class="col-span-2 justify-start" @click="simulate">
              <FlaskConical class="h-3.5 w-3.5" />
              {{ t('track.simulate') }}
            </Button>
          </div>
        </div>
      </div>

      <div class="flex shrink-0 items-center justify-between border-t border-line/70 px-4 py-2">
        <span class="flex items-center gap-1.5 mono-tiny">
          <Crosshair class="h-3 w-3" />
          {{ selected.omm.OBJECT_NAME }}
        </span>
        <span class="flex items-center gap-1 mono-tiny">
          <Radio class="h-3 w-3" /> SGP4
        </span>
      </div>
    </template>
  </div>
</template>
