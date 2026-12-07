<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { List, Radio, Settings2 } from '@lucide/vue'
import { useCatalog } from '@/composables/useCatalog'
import { useConfig } from '@/composables/useConfig'
import { useSpaceWeather } from '@/composables/useSpaceWeather'
import { app, setTab } from '@/composables/useApp'
import { t, useI18n } from '@/lib/i18n'
import { formatLocalClock, formatLocalOffset, formatLocalTime, formatNumber, formatUtcClock, formatUtcDate } from '@/lib/format'
import { kpColor } from '@/lib/palette'
import Button from './ui/Button.vue'
import Tooltip from './ui/Tooltip.vue'

const emit = defineEmits<{ openCatalog: [] }>()

const now = ref(new Date())
let clockTimer: number | undefined
onMounted(() => {
  clockTimer = window.setInterval(() => {
    now.value = new Date()
  }, 1000)
})
onBeforeUnmount(() => {
  if (clockTimer) window.clearInterval(clockTimer)
})
const { locale, setLocale } = useI18n()
const { catalog } = useCatalog()
const { kpNow } = useSpaceWeather()
const { telegramReady } = useConfig()

const clock = computed(() => formatUtcClock(now.value))
const localClock = computed(() => formatLocalClock(now.value))
const localTime = computed(() => formatLocalTime(now.value))
const localOffset = computed(() => formatLocalOffset(now.value))
const date = computed(() => formatUtcDate(now.value, locale.value))
const tracked = computed(() => catalog.value?.objects.length ?? 0)
const kp = computed(() => kpNow.value)
</script>

<template>
  <header
    class="relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-line/60 bg-void/55 px-3 backdrop-blur-xl sm:px-4"
  >
    <div class="flex items-center gap-2.5">
      <svg viewBox="0 0 40 40" class="h-8 w-8 shrink-0" aria-hidden="true">
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#123047" />
            <stop offset="100%" stop-color="#050b14" />
          </radialGradient>
        </defs>
        <circle cx="20" cy="20" r="6.5" fill="url(#core)" stroke="#3fe0ff" stroke-width="0.9" />
        <ellipse cx="20" cy="20" rx="16" ry="6.4" fill="none" stroke="#3fe0ff" stroke-width="0.8" opacity="0.4" transform="rotate(-28 20 20)" />
        <ellipse cx="20" cy="20" rx="12" ry="4.6" fill="none" stroke="#8b9dff" stroke-width="0.6" opacity="0.28" transform="rotate(34 20 20)" />
        <g class="animate-[spin_22s_linear_infinite]" style="transform-origin: 20px 20px">
          <circle cx="35" cy="20" r="1.7" fill="#5eead4" />
        </g>
        <circle cx="20" cy="20" r="1.6" fill="#3fe0ff" />
      </svg>
      <div class="min-w-0">
        <p class="truncate text-[13px] font-semibold tracking-[0.18em] text-ink">ORBITAL WATCH</p>
        <p class="mono-tiny hidden truncate md:block">{{ t('app.kicker') }}</p>
        <p class="mono-tiny truncate md:hidden">{{ t('common.local') }} {{ localTime }} · {{ localOffset }}</p>
      </div>
    </div>

    <div class="mx-auto hidden items-center gap-5 md:flex">
      <div class="text-center">
        <p class="mono-tiny">{{ t('app.clock') }}</p>
        <p class="data-value text-[15px] leading-tight text-ink">{{ clock }} <span class="mono-tiny">UTC</span></p>
        <p class="mono-tiny mt-0.5">{{ t('common.local') }} {{ localClock }} · {{ localOffset }}</p>
      </div>
      <span class="h-8 w-px bg-line/80" />
      <div class="text-center">
        <p class="mono-tiny">{{ t('common.utc') }}</p>
        <p class="data-value text-[11px] leading-tight text-ink-dim">{{ date }}</p>
      </div>
    </div>

    <div class="ml-auto flex items-center gap-1.5">
      <div class="hidden items-center gap-2 rounded-[6px] border border-line/70 bg-white/[0.015] px-2.5 py-1.5 lg:flex">
        <span class="live-dot" />
        <span class="data-value text-[11px] text-ink">{{ formatNumber(tracked, 0) }}</span>
        <span class="mono-tiny">{{ t('status.tracked') }}</span>
      </div>

      <button
        type="button"
        class="flex items-center gap-2 rounded-[6px] border border-line/70 bg-white/[0.015] px-2.5 py-1.5 transition-colors hover:border-accent/35"
        :title="t('risk.kp')"
        @click="setTab('risk')"
      >
        <span class="h-1.5 w-1.5 rounded-full" :style="{ background: kpColor(kp ?? 0), boxShadow: `0 0 8px ${kpColor(kp ?? 0)}` }" />
        <span class="data-value text-[10.5px] text-ink"><span class="hidden sm:inline">Kp </span>{{ kp === null ? '—' : formatNumber(kp, 2) }}</span>
      </button>

      <div class="hidden items-center rounded-[6px] border border-line/70 bg-white/[0.015] p-0.5 sm:flex">
        <button
          v-for="option in (['es', 'en'] as const)"
          :key="option"
          type="button"
          class="h-6 rounded-[4px] px-1.5 font-mono text-[9px] uppercase tracking-[0.1em] transition-colors"
          :class="locale === option ? 'bg-accent/15 text-accent' : 'text-muted hover:text-ink-dim'"
          @click="setLocale(option)"
        >
          {{ option }}
        </button>
      </div>

      <Tooltip :text="telegramReady ? t('status.telegramOn') : t('status.telegramOff')">
        <button
          type="button"
          class="relative grid h-8 w-8 place-items-center rounded-[6px] border border-line/70 bg-white/[0.015] transition-colors hover:border-accent/35"
          @click="app.settingsOpen = true"
        >
          <Radio class="h-3.5 w-3.5" :class="telegramReady ? 'text-ok' : 'text-muted'" />
          <span
            v-if="telegramReady"
            class="absolute right-1.5 top-1.5 h-1 w-1 rounded-full bg-ok shadow-[0_0_6px_#5eead4]"
          />
        </button>
      </Tooltip>

      <Button size="icon" variant="outline" class="lg:hidden" :title="t('nav.catalog')" @click="emit('openCatalog')">
        <List class="h-3.5 w-3.5" />
      </Button>

      <Tooltip :text="t('settings.title')">
        <Button size="icon" variant="outline" @click="app.settingsOpen = true">
          <Settings2 class="h-3.5 w-3.5" />
        </Button>
      </Tooltip>
    </div>
  </header>
</template>
