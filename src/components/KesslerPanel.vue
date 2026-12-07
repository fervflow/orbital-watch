<script setup lang="ts">
import { computed } from 'vue'
import { Pause, Play, Skull, X } from '@lucide/vue'
import { meanAltitudeKm } from '@shared/orbital'
import { app } from '@/composables/useApp'
import { useCatalog } from '@/composables/useCatalog'
import { t } from '@/lib/i18n'
import { formatNumber } from '@/lib/format'
import Badge from './ui/Badge.vue'
import Button from './ui/Button.vue'

const { catalog } = useCatalog()
const state = computed(() => app.kessler)

const affected = computed(() => {
  const band = state.value?.band
  if (!band) return 0
  const objects = catalog.value?.objects ?? []
  return objects.filter((object) => {
    const altitude = meanAltitudeKm(object.omm)
    return altitude >= band.min - 30 && altitude <= band.max + 30
  }).length
})

function toggle() {
  if (app.kessler) app.kessler.playing = !app.kessler.playing
}

function exit() {
  app.kessler = null
}
</script>

<template>
  <div
    v-if="state"
    class="pointer-events-auto fade-up absolute bottom-3 left-3 z-20 md:bottom-16 w-[min(330px,calc(100%-1.5rem))] rounded-[8px] border border-warn/30 bg-void/90 p-3 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
  >
    <div class="mb-2 flex items-start justify-between gap-2">
      <div class="flex items-center gap-2">
        <Skull class="h-4 w-4 text-warn" />
        <div>
          <p class="text-[11px] font-medium text-ink">{{ t('kessler.title') }}</p>
          <p class="mono-tiny">{{ state.name }}</p>
        </div>
      </div>
      <button type="button" class="text-muted transition-colors hover:text-ink" @click="exit">
        <X class="h-3.5 w-3.5" />
      </button>
    </div>

    <div class="grid grid-cols-3 gap-2">
      <div>
        <p class="mono-tiny">{{ t('kessler.fragments') }}</p>
        <p class="data-value text-[12px] text-warn">{{ formatNumber(state.count, 0) }}</p>
      </div>
      <div>
        <p class="mono-tiny">{{ t('kessler.elapsed') }}</p>
        <p class="data-value text-[12px] text-ink">T+{{ formatNumber(state.elapsed / 60, 0) }}m</p>
      </div>
      <div>
        <p class="mono-tiny">{{ t('kessler.affected') }}</p>
        <p class="data-value text-[12px] text-ink">{{ affected }}</p>
      </div>
    </div>

    <div v-if="state.band" class="mt-2 flex items-center justify-between gap-2 rounded-[5px] border border-line/70 px-2 py-1.5">
      <span class="mono-tiny">{{ t('kessler.band') }}</span>
      <span class="data-value text-[9.5px] text-ink-dim">
        {{ formatNumber(state.band.min, 0) }} – {{ formatNumber(state.band.max, 0) }} km
      </span>
    </div>

    <div class="mt-2.5 flex items-center gap-2">
      <Button variant="primary" size="sm" class="flex-1" @click="toggle">
        <Pause v-if="state.playing" class="h-3.5 w-3.5" />
        <Play v-else class="h-3.5 w-3.5" />
        {{ state.playing ? t('kessler.pause') : t('kessler.play') }}
      </Button>
      <Badge tone="warn">DEMO</Badge>
    </div>

    <p class="mt-2 text-[9px] leading-snug text-muted">{{ t('kessler.disclaimer') }}</p>
  </div>
</template>
