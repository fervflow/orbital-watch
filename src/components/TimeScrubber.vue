<script setup lang="ts">
import { computed } from 'vue'
import { useSimulation } from '@/composables/useSimulation'
import { app, goLive } from '@/composables/useApp'
import { t } from '@/lib/i18n'
import { formatOffset, formatUtcClock } from '@/lib/format'

const { simTime } = useSimulation()

const offset = computed({
  get: () => app.offsetMinutes,
  set: (value: number) => {
    app.offsetMinutes = value
  },
})

function onInput(event: Event) {
  offset.value = Number((event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="flex shrink-0 items-center gap-3 rounded-[8px] border border-line/70 bg-panel/70 px-3 py-2 backdrop-blur">
    <button
      type="button"
      class="flex h-7 shrink-0 items-center gap-1.5 rounded-[5px] px-2 font-mono text-[9px] uppercase tracking-[0.12em] transition-colors"
      :class="app.offsetMinutes === 0 ? 'tab-active text-ok' : 'text-muted hover:text-ink-dim'"
      @click="goLive"
    >
      <span class="live-dot" v-if="app.offsetMinutes === 0" />
      <span v-else class="h-1.5 w-1.5 rounded-full bg-muted" />
      {{ app.offsetMinutes === 0 ? t('common.live') : t('time.live') }}
    </button>

    <div class="min-w-0 flex-1">
      <input
        class="range"
        type="range"
        min="-60"
        max="720"
        step="5"
        :value="app.offsetMinutes"
        :aria-label="t('time.scrub')"
        @input="onInput"
      />
      <div class="mt-0.5 hidden justify-between sm:flex">
        <span class="mono-tiny">−1h</span>
        <span class="mono-tiny">{{ t('common.now') }}</span>
        <span class="mono-tiny">+6h</span>
        <span class="mono-tiny">+12h</span>
      </div>
    </div>

    <div class="w-[86px] shrink-0 text-right">
      <p class="data-value text-[12px] leading-tight text-ink">{{ formatUtcClock(simTime) }}</p>
      <p class="mono-tiny" :class="app.offsetMinutes !== 0 && 'text-accent'">
        {{ app.offsetMinutes === 0 ? t('common.utc') : formatOffset(app.offsetMinutes) }}
      </p>
    </div>
  </div>
</template>
