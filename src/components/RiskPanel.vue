<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertTriangle, ExternalLink, ShieldCheck } from '@lucide/vue'
import { compositeSeverity } from '@shared/spaceweather'
import { isDockedConjunction } from '@shared/socrates'
import { setTab } from '@/composables/useApp'
import { useConjunctions } from '@/composables/useConjunctions'
import { useSpaceWeather } from '@/composables/useSpaceWeather'
import { useTelemetry } from '@/composables/useTelemetry'
import { t, useI18n } from '@/lib/i18n'
import { formatNumber, formatUtcDate, formatUtcTime } from '@/lib/format'
import { kpColor, SEVERITY_CLASS, SEVERITY_COLORS } from '@/lib/palette'
import Badge from './ui/Badge.vue'
import Button from './ui/Button.vue'
import Skeleton from './ui/Skeleton.vue'

const { locale } = useI18n()
const { weather, status, kpNow, kpMax, level, refresh } = useSpaceWeather()
const { selected } = useTelemetry()
const { report, loading: conjunctionsLoading, error: conjunctionsError, load } = useConjunctions()

const showAllAlerts = ref(false)
const showAllConjunctions = ref(false)

watch(
  () => selected.value?.id ?? null,
  (id) => {
    if (id !== null) void load(id)
  },
  { immediate: true },
)

const scales = computed(() => {
  const value = weather.value?.scales
  return [
    { code: 'G', label: t('risk.gScale'), level: value?.G.level ?? 0, color: '#fbbf24' },
    { code: 'R', label: t('risk.rScale'), level: value?.R.level ?? 0, color: '#fb7185' },
    { code: 'S', label: t('risk.sScale'), level: value?.S.level ?? 0, color: '#c084fc' },
  ]
})

const overall = computed(() => (weather.value ? compositeSeverity(weather.value.scales) : 'info'))

const gaugeDash = computed(() => {
  const ratio = Math.min(1, Math.max(0, (kpNow.value ?? 0) / 9))
  return { offset: 157 * (1 - ratio) }
})

const sparkline = computed(() => {
  const samples = (weather.value?.kp ?? []).slice(-48)
  const forecast = (weather.value?.forecast ?? []).slice(0, 8)
  const all = [...samples, ...forecast]
  if (all.length < 2) return { line: '', forecastLine: '', points: [] as { x: number; y: number }[] }
  const width = 200
  const height = 40
  const step = width / Math.max(1, all.length - 1)
  const project = (kp: number, index: number) => ({
    x: index * step,
    y: height - (Math.min(9, Math.max(0, kp)) / 9) * (height - 4) - 2,
  })
  const observed = all.slice(0, samples.length).map((sample, index) => project(sample.kp, index))
  const future = all.slice(samples.length - 1).map((sample, index) => project(sample.kp, samples.length - 1 + index))
  return {
    line: observed.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '),
    forecastLine: future.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '),
    points: observed,
  }
})

const alerts = computed(() => {
  const list = weather.value?.alerts ?? []
  return showAllAlerts.value ? list : list.slice(0, 3)
})

const dockedCount = computed(() => {
  const nowMs = Date.now()
  return (report.value?.conjunctions ?? []).filter(
    (conjunction) => Date.parse(conjunction.tca) > nowMs && isDockedConjunction(conjunction.rangeKm, conjunction.maxProb),
  ).length
})

const futureConjunctions = computed(() => {
  const nowMs = Date.now()
  return (report.value?.conjunctions ?? []).filter(
    (conjunction) => Date.parse(conjunction.tca) > nowMs && !isDockedConjunction(conjunction.rangeKm, conjunction.maxProb),
  )
})

const conjunctions = computed(() => {
  const list = futureConjunctions.value
  return showAllConjunctions.value ? list : list.slice(0, 5)
})

function alertSummary(message: string): string {
  const lines = message
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return lines.find((line) => /^(ALERT|WARNING|WATCH|SUMMARY):/i.test(line)) ?? lines[0] ?? message
}

function probability(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—'
  return value >= 0.001 ? `${(value * 100).toFixed(2)}%` : value.toExponential(1)
}
</script>

<template>
  <div class="scroll-thin flex h-full min-h-0 flex-col overflow-y-auto">
    <div class="border-b border-line/70 p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h3 class="text-xs font-medium text-ink">{{ t('risk.spaceWeather') }}</h3>
          <p class="mt-0.5 text-[10px] text-muted">{{ t('risk.subtitle') }}</p>
        </div>
        <Badge :tone="overall === 'critical' ? 'crit' : overall === 'warning' ? 'warn' : 'ok'">
          <ShieldCheck class="h-2.5 w-2.5" />
          {{ level >= 1 ? t('risk.level', { level }) : t('status.nominal') }}
        </Badge>
      </div>

      <div v-if="status === 'error' && !weather" class="mt-3 rounded-[6px] border border-line/70 p-3 text-center">
        <p class="text-[11px] text-muted">{{ t('risk.unavailable') }}</p>
        <Button variant="outline" size="xs" class="mt-2" @click="refresh()">{{ t('common.retry') }}</Button>
      </div>

      <template v-else>
        <div class="mt-3 flex items-end gap-4">
          <div class="relative h-[74px] w-[124px] shrink-0">
            <svg viewBox="0 0 120 72" class="h-full w-full">
              <path d="M 10 64 A 50 50 0 0 1 110 64" fill="none" stroke="#1a2536" stroke-width="6" stroke-linecap="round" />
              <path
                d="M 10 64 A 50 50 0 0 1 110 64"
                fill="none"
                :stroke="kpColor(kpNow ?? 0)"
                stroke-width="6"
                stroke-linecap="round"
                stroke-dasharray="157"
                :stroke-dashoffset="gaugeDash.offset"
                class="transition-[stroke-dashoffset] duration-700"
              />
              <text x="60" y="50" text-anchor="middle" fill="#dfe8f6" font-family="JetBrains Mono Variable, monospace" font-size="20">
                {{ kpNow === null ? '—' : formatNumber(kpNow, 1) }}
              </text>
              <text x="60" y="63" text-anchor="middle" fill="#74849d" font-family="JetBrains Mono Variable, monospace" font-size="7">
                Kp
              </text>
            </svg>
          </div>
          <div class="min-w-0 flex-1 space-y-2 pb-1">
            <div class="flex items-baseline justify-between gap-2">
              <span class="hud-label">{{ t('risk.kpNow') }}</span>
              <span class="data-value text-[12px]" :style="{ color: kpColor(kpNow ?? 0) }">{{ kpNow === null ? '—' : formatNumber(kpNow, 2) }}</span>
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <span class="hud-label">{{ t('risk.kpMax') }}</span>
              <span class="data-value text-[12px] text-ink-dim">{{ kpMax === null ? '—' : formatNumber(kpMax, 2) }}</span>
            </div>
            <p class="text-[10px] leading-snug text-muted">
              {{ (weather?.scales.G.level ?? 0) >= 1 ? `${weather?.scales.G.text}` : t('risk.noStorm') }}
            </p>
          </div>
        </div>

        <svg viewBox="0 0 200 40" class="mt-3 h-11 w-full" preserveAspectRatio="none">
          <line x1="0" y1="20" x2="200" y2="20" stroke="#1a2536" stroke-width="0.5" stroke-dasharray="2 3" />
          <polyline v-if="sparkline.line" :points="sparkline.line" fill="none" stroke="#3fe0ff" stroke-width="1.3" />
          <polyline
            v-if="sparkline.forecastLine"
            :points="sparkline.forecastLine"
            fill="none"
            stroke="#74849d"
            stroke-width="1"
            stroke-dasharray="3 3"
          />
        </svg>
        <div class="flex items-center justify-between">
          <span class="mono-tiny">{{ t('risk.current') }}</span>
          <span class="mono-tiny" v-if="weather">{{ t('risk.updated', { time: formatUtcTime(weather.fetchedAt) }) }}</span>
        </div>

        <div class="mt-3 space-y-1.5">
          <div v-for="scale in scales" :key="scale.code" class="flex items-center gap-2">
            <span class="mono-tiny w-4">{{ scale.code }}</span>
            <span class="flex-1 truncate text-[10px] text-ink-dim">{{ scale.label }}</span>
            <span class="flex gap-0.5">
              <span
                v-for="step in 5"
                :key="step"
                class="h-1.5 w-3 rounded-[1px]"
                :style="{ background: step <= scale.level ? scale.color : '#1a2536' }"
              />
            </span>
            <span class="data-value w-5 text-right text-[9px] text-muted">{{ scale.level }}</span>
          </div>
        </div>
      </template>
    </div>

    <div class="border-b border-line/70 p-4">
      <div class="mb-2 flex items-center justify-between">
        <span class="hud-label">{{ t('risk.alerts') }}</span>
        <button
          v-if="(weather?.alerts.length ?? 0) > 3"
          type="button"
          class="mono-tiny transition-colors hover:text-accent"
          @click="showAllAlerts = !showAllAlerts"
        >
          {{ showAllAlerts ? t('common.less') : t('common.more') }}
        </button>
      </div>

      <div v-if="alerts.length === 0" class="rounded-[6px] border border-line/60 px-3 py-2 text-[10px] text-muted">
        {{ t('status.nominal') }}
      </div>

      <ul v-else class="space-y-1.5">
        <li
          v-for="alert in alerts"
          :key="alert.id"
          class="rounded-[6px] border px-2.5 py-2"
          :class="SEVERITY_CLASS[alert.severity]"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="data-value text-[9px] opacity-80">{{ alert.code }}</span>
            <span class="mono-tiny">{{ formatUtcDate(alert.issuedAt, locale) }} {{ formatUtcTime(alert.issuedAt) }}</span>
          </div>
          <p class="mt-1 line-clamp-2 text-[10px] leading-snug text-ink-dim">
            {{ alertSummary(alert.message) }}
          </p>
        </li>
      </ul>
    </div>

    <div class="border-b border-line/70 p-4">
      <div class="mb-2 flex items-center justify-between gap-2">
        <span class="hud-label truncate">
          {{ selected ? t('risk.conjunctionsFor', { name: selected.name }) : t('risk.conjunctions') }}
        </span>
        <a
          v-if="report"
          :href="report.sourceUrl"
          target="_blank"
          rel="noreferrer noopener"
          class="text-muted transition-colors hover:text-accent"
        >
          <ExternalLink class="h-3 w-3" />
        </a>
      </div>

      <div v-if="!selected" class="rounded-[6px] border border-line/60 px-3 py-3 text-center text-[10px] leading-snug text-muted">
        {{ t('track.emptyBody') }}
        <button type="button" class="mt-1 block w-full text-accent" @click="setTab('track')">{{ t('nav.track') }}</button>
      </div>

      <div v-else-if="conjunctionsLoading" class="space-y-2">
        <Skeleton v-for="index in 3" :key="index" class="h-10 w-full" />
      </div>

      <div v-else-if="conjunctionsError" class="text-[10px] text-crit">{{ conjunctionsError }}</div>

      <div v-else-if="!report || report.conjunctions.length === 0" class="rounded-[6px] border border-line/60 px-3 py-2 text-[10px] text-muted">
        {{ t('risk.noConjunctions') }}
      </div>

      <div v-else-if="futureConjunctions.length === 0" class="rounded-[6px] border border-line/60 px-3 py-2 text-[10px] text-muted">
        {{ t('risk.noFutureConjunctions') }}
      </div>

      <template v-else>
        <div class="mb-2 flex items-center justify-between">
          <span class="mono-tiny">{{ t('risk.asOf', { time: report.dataCurrentAsOf ?? '—' }) }}</span>
          <span class="mono-tiny">{{ report.thresholdKm }} km</span>
        </div>
        <p v-if="dockedCount > 0" class="mb-2 text-[9px] leading-snug text-muted">
          {{ t('risk.dockedExcluded', { n: dockedCount }) }}
        </p>
        <ul class="space-y-1.5">
          <li
            v-for="conjunction in conjunctions"
            :key="`${conjunction.cat1}-${conjunction.cat2}-${conjunction.tca}`"
            class="rounded-[6px] border border-line/70 bg-void/40 px-2.5 py-2"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="truncate text-[10px] text-ink">
                {{ conjunction.cat1 === selected.id ? conjunction.name2 : conjunction.name1 }}
              </span>
              <span class="flex items-center gap-1.5">
                <span
                  v-if="isDockedConjunction(conjunction.rangeKm, conjunction.maxProb)"
                  class="mono-tiny text-accent"
                >{{ t('risk.docked') }}</span>
                <span
                  class="h-1.5 w-1.5 shrink-0 rounded-full"
                  :style="{
                    background: isDockedConjunction(conjunction.rangeKm, conjunction.maxProb)
                      ? '#38bdf8'
                      : conjunction.rangeKm <= 0.5
                        ? SEVERITY_COLORS.critical
                        : conjunction.rangeKm <= 2
                          ? SEVERITY_COLORS.warning
                          : SEVERITY_COLORS.info,
                  }"
                />
              </span>
            </div>
            <div class="mt-1 grid grid-cols-3 gap-1">
              <div>
                <p class="mono-tiny">{{ t('risk.tca') }}</p>
                <p class="data-value text-[9px] text-ink-dim">{{ formatUtcDate(conjunction.tca, locale) }} {{ formatUtcTime(conjunction.tca) }}</p>
              </div>
              <div>
                <p class="mono-tiny">{{ t('risk.range') }}</p>
                <p class="data-value text-[9px] text-ink-dim">{{ formatNumber(conjunction.rangeKm, 2) }} km</p>
              </div>
              <div>
                <p class="mono-tiny">{{ t('risk.probability') }}</p>
                <p class="data-value text-[9px] text-ink-dim">{{ probability(conjunction.maxProb) }}</p>
              </div>
            </div>
          </li>
        </ul>
        <button
          v-if="futureConjunctions.length > 5"
          type="button"
          class="mt-2 w-full rounded-[4px] border border-line/60 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-muted hover:text-accent"
          @click="showAllConjunctions = !showAllConjunctions"
        >
          {{ showAllConjunctions ? t('common.less') : t('common.more') }}
        </button>
      </template>
    </div>

    <div class="mt-auto flex items-start gap-2 border-t border-line/70 p-3 text-[9px] leading-snug text-muted">
      <AlertTriangle class="mt-0.5 h-3 w-3 shrink-0 text-warn/70" />
      <p>{{ t('risk.disclaimer') }}</p>
    </div>
  </div>
</template>
