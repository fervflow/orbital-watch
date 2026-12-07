<script setup lang="ts">
import { computed, ref } from 'vue'
import { AlertTriangle, BellRing, Radar, RefreshCw, Send, Sun } from '@lucide/vue'
import type { AlertKind } from '@shared/types'
import { useAlerts } from '@/composables/useAlerts'
import { app, chatId } from '@/composables/useApp'
import { t, useI18n, type MessageKey } from '@/lib/i18n'
import { formatRelative, formatUtcDate, formatUtcTime } from '@/lib/format'
import { SEVERITY_COLORS } from '@/lib/palette'
import { cn } from '@/lib/utils'
import Badge from './ui/Badge.vue'
import Button from './ui/Button.vue'
import Skeleton from './ui/Skeleton.vue'

const KIND_KEY: Record<AlertKind, MessageKey> = {
  pass: 'alerts.kind.pass',
  spaceweather: 'alerts.kind.spaceweather',
  conjunction: 'alerts.kind.conjunction',
}

const { locale } = useI18n()
const { alerts, status, refresh } = useAlerts()
const now = ref(Date.now())
window.setInterval(() => {
  now.value = Date.now()
}, 30_000)

const visible = computed(() => {
  const nowMs = now.value
  const upcoming = alerts.value
    .filter((alert) => alert.at !== null && Date.parse(alert.at) >= nowMs)
    .sort((a, b) => Date.parse(a.at as string) - Date.parse(b.at as string))
  const past = alerts.value
    .filter((alert) => alert.at === null || Date.parse(alert.at) < nowMs)
    .sort((a, b) => Date.parse(b.at ?? b.createdAt) - Date.parse(a.at ?? a.createdAt))
  return [...upcoming, ...past].slice(0, 40)
})

function iconFor(kind: string) {
  if (kind === 'spaceweather') return Sun
  if (kind === 'conjunction') return AlertTriangle
  return Radar
}

function isUpcoming(at: string | null): boolean {
  return at !== null && Date.parse(at) > now.value
}

function stateOf(alert: { at: string | null; sentAt: string | null }): 'scheduled' | 'sent' | 'expired' {
  if (alert.sentAt) return 'sent'
  if (alert.at && Date.parse(alert.at) > now.value) return 'scheduled'
  return 'expired'
}

function stateLabel(alert: { at: string | null; sentAt: string | null }): string {
  const state = stateOf(alert)
  if (state === 'sent') return t('alerts.sent')
  if (state === 'scheduled') return t('alerts.upcoming')
  return t('alerts.expired')
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex shrink-0 items-center justify-between border-b border-line/70 px-4 py-2.5">
      <div class="min-w-0">
        <p class="text-[10px] font-medium text-ink">{{ t('alerts.subtitle') }}</p>
        <p class="mono-tiny mt-0.5">{{ t('alerts.count', { n: alerts.length }) }}</p>
      </div>
      <Button size="icon" variant="ghost" :title="t('common.refresh')" @click="refresh()">
        <RefreshCw class="h-3.5 w-3.5" :class="status === 'loading' && 'animate-spin'" />
      </Button>
    </div>

    <button
      v-if="!chatId"
      type="button"
      class="mx-3 mt-3 flex items-center gap-2.5 rounded-[6px] border border-warn/30 bg-warn/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-warn/10"
      @click="app.settingsOpen = true"
    >
      <Send class="h-4 w-4 shrink-0 text-warn" />
      <span class="min-w-0 flex-1">
        <span class="block text-[11px] text-ink">{{ t('alerts.connect') }}</span>
        <span class="mt-0.5 block text-[9.5px] leading-snug text-muted">{{ t('passes.notifierOff') }}</span>
      </span>
    </button>

    <div class="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">
      <div v-if="status === 'loading' && alerts.length === 0" class="space-y-2">
        <Skeleton v-for="index in 4" :key="index" class="h-16 w-full" />
      </div>

      <div v-else-if="alerts.length === 0" class="flex flex-col items-center gap-3 py-10 text-center">
        <BellRing class="h-6 w-6 text-muted" />
        <p class="max-w-[220px] text-[11px] leading-relaxed text-muted">{{ t('alerts.empty') }}</p>
      </div>

      <ul v-else class="space-y-2">
        <li
          v-for="alert in visible"
          :key="alert.id"
          class="relative overflow-hidden rounded-[6px] border border-line/70 bg-void/40 px-3 py-2.5 pl-3.5"
        >
          <span class="absolute inset-y-0 left-0 w-[2px]" :style="{ background: SEVERITY_COLORS[alert.severity] }" />
          <div class="flex items-start gap-2">
            <component :is="iconFor(alert.kind)" class="mt-0.5 h-3.5 w-3.5 shrink-0" :style="{ color: SEVERITY_COLORS[alert.severity] }" />
            <div class="min-w-0 flex-1">
              <div class="flex items-start justify-between gap-2">
                <p class="min-w-0 flex-1 truncate text-[11px] font-medium text-ink">{{ alert.title }}</p>
                <Badge :tone="stateOf(alert) === 'scheduled' ? 'accent' : stateOf(alert) === 'sent' ? 'muted' : 'warn'">
                  {{ stateLabel(alert) }}
                </Badge>
              </div>
              <p class="mt-0.5 text-[10px] leading-snug text-muted">{{ alert.body }}</p>
              <div class="mt-1 flex items-center justify-between gap-2">
                <span class="mono-tiny">{{ t(KIND_KEY[alert.kind]) }}</span>
                <span class="data-value text-[9px] text-muted">
                  <template v-if="alert.at">
                    {{ formatUtcDate(alert.at, locale) }} {{ formatUtcTime(alert.at) }}
                    <span :class="cn('ml-1', isUpcoming(alert.at) ? 'text-accent' : 'text-muted/70')">
                      · {{ formatRelative(Date.parse(alert.at), now, locale) }}
                    </span>
                  </template>
                </span>
              </div>
            </div>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
