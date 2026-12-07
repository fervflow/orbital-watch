<script setup lang="ts">
import { computed } from 'vue'
import { Search, RefreshCw, Satellite } from '@lucide/vue'
import { meanAltitudeKm } from '@shared/orbital'
import type { ObjectKind } from '@shared/types'
import { app, selectObject, type FilterId } from '@/composables/useApp'
import { useCatalog } from '@/composables/useCatalog'
import { t, type MessageKey } from '@/lib/i18n'
import { formatNumber, tleAgeDays } from '@/lib/format'
import { GROUP_COLORS, GROUP_LABEL_KEY } from '@/lib/palette'
import { cn } from '@/lib/utils'
import Button from './ui/Button.vue'
import Input from './ui/Input.vue'
import Skeleton from './ui/Skeleton.vue'

const { catalog, status, stale, refresh } = useCatalog()
const filters: { id: FilterId; key: MessageKey }[] = [
  { id: 'all', key: 'catalog.filter.all' },
  { id: 'crewed', key: 'catalog.filter.crewed' },
  { id: 'payload', key: 'catalog.filter.payload' },
  { id: 'navigation', key: 'catalog.filter.navigation' },
  { id: 'weather', key: 'catalog.filter.weather' },
  { id: 'science', key: 'catalog.filter.science' },
  { id: 'geo', key: 'catalog.filter.geo' },
  { id: 'debris', key: 'catalog.filter.debris' },
]

const decorated = computed(() => {
  const objects = catalog.value?.objects ?? []
  return objects.map((object) => ({
    object,
    altitude: meanAltitudeKm(object.omm),
    kindLabel: t(GROUP_LABEL_KEY[object.kind] as MessageKey),
    color: GROUP_COLORS[object.kind],
  }))
})

const filtered = computed(() => {
  const needle = app.query.trim().toLowerCase()
  return decorated.value.filter((entry) => {
    if (app.filter !== 'all' && entry.object.kind !== (app.filter as ObjectKind)) return false
    if (!needle) return true
    return entry.object.name.toLowerCase().includes(needle) || String(entry.object.id).includes(needle)
  })
})

const newestAge = computed(() => {
  const groups = catalog.value?.groups ?? []
  const times = groups
    .map((group) => (group.newestEpoch ? Date.parse(group.newestEpoch) : Number.NaN))
    .filter((value) => Number.isFinite(value))
  if (times.length === 0) return null
  return tleAgeDays(new Date(Math.max(...times)).toISOString())
})

const total = computed(() => catalog.value?.objects.length ?? 0)
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="shrink-0 border-b border-line/70 p-3">
      <div class="mb-2 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h2 class="panel-title">{{ t('catalog.title') }}</h2>
          <p class="mt-1 truncate text-[10px] text-muted">{{ t('catalog.subtitle') }}</p>
        </div>
        <Button size="icon" variant="ghost" :title="t('common.refresh')" @click="refresh()">
          <RefreshCw class="h-3.5 w-3.5" :class="status === 'loading' && 'animate-spin'" />
        </Button>
      </div>

      <div class="relative">
        <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        <Input v-model="app.query" :placeholder="t('catalog.searchPlaceholder')" class="pl-8" />
      </div>

      <div class="mt-2 flex flex-wrap gap-1">
        <button
          v-for="filter in filters"
          :key="filter.id"
          type="button"
          class="rounded-[4px] border px-1.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors"
          :class="
            app.filter === filter.id
              ? 'border-accent/45 bg-accent/12 text-accent'
              : 'border-transparent text-muted hover:bg-white/[0.04] hover:text-ink-dim'
          "
          @click="app.filter = filter.id"
        >
          {{ t(filter.key) }}
        </button>
      </div>
    </div>

    <div class="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <div v-if="status === 'loading' && total === 0" class="space-y-2 p-3">
        <Skeleton v-for="index in 8" :key="index" class="h-9 w-full" />
      </div>

      <div v-else-if="status === 'error' && total === 0" class="p-4 text-center">
        <p class="text-xs text-crit">{{ t('toast.catalogFailed') }}</p>
        <Button variant="outline" size="sm" class="mt-3" @click="refresh()">{{ t('common.retry') }}</Button>
      </div>

      <div v-else-if="filtered.length === 0" class="p-4 text-center text-xs text-muted">
        {{ t('catalog.empty') }}
      </div>

      <ul v-else class="p-1.5">
        <li v-for="entry in filtered" :key="entry.object.id">
          <button
            type="button"
            :class="
              cn(
                'group flex w-full items-center gap-2.5 rounded-[5px] px-2 py-1.5 text-left transition-colors',
                app.selectedId === entry.object.id
                  ? 'bg-accent/10 shadow-[inset_0_0_0_1px_rgba(63,224,255,0.22)]'
                  : 'hover:bg-white/[0.045]',
              )
            "
            @click="selectObject(entry.object.id)"
          >
            <span
              class="h-1.5 w-1.5 shrink-0 rounded-full"
              :style="{ background: entry.color, boxShadow: `0 0 6px ${entry.color}` }"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[11px] leading-tight text-ink">{{ entry.object.name }}</span>
              <span class="mono-tiny leading-tight">{{ entry.kindLabel }} · {{ entry.object.id }}</span>
            </span>
            <span class="data-value shrink-0 text-[9.5px] text-muted">{{ formatNumber(entry.altitude, 0) }} km</span>
          </button>
        </li>
      </ul>
    </div>

    <div class="flex shrink-0 items-center justify-between gap-2 border-t border-line/70 px-3 py-2">
      <span class="data-value shrink-0 whitespace-nowrap text-[9.5px] text-muted">{{ filtered.length }}/{{ total }}</span>
      <span class="flex min-w-0 items-center justify-end gap-1.5">
        <span v-if="stale" class="chip shrink-0 border-warn/30 text-warn">{{ t('common.stale') }}</span>
        <span v-if="newestAge !== null" class="chip shrink-0">
          <Satellite class="h-2.5 w-2.5" />
          TLE {{ formatNumber(newestAge, 1) }}d
        </span>
      </span>
    </div>
  </div>
</template>
