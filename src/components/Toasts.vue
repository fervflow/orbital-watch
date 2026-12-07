<script setup lang="ts">
import { computed } from 'vue'
import { BellRing, X } from '@lucide/vue'
import { useAlerts } from '@/composables/useAlerts'
import { useToasts } from '@/composables/useToasts'
import { t } from '@/lib/i18n'
import { SEVERITY_COLORS } from '@/lib/palette'

const { fresh } = useAlerts()
const { toasts, dismissToast } = useToasts()

const items = computed(() => [
  ...fresh.value.map((alert) => ({
    id: `alert-${alert.id}`,
    title: t('alerts.new'),
    body: alert.title,
    color: SEVERITY_COLORS[alert.severity],
    alert: true,
  })),
  ...toasts.value.map((toast) => ({
    id: `toast-${toast.id}`,
    title: toast.title,
    body: toast.body ?? '',
    color: toast.tone === 'crit' ? SEVERITY_COLORS.critical : toast.tone === 'warn' ? SEVERITY_COLORS.warning : '#3fe0ff',
    alert: false,
  })),
])

function dismiss(id: string) {
  if (id.startsWith('toast-')) dismissToast(Number(id.replace('toast-', '')))
}
</script>

<template>
  <div class="pointer-events-none fixed right-3 top-16 z-[70] flex w-[min(340px,calc(100vw-1.5rem))] flex-col gap-2">
    <TransitionGroup
      enter-active-class="transition duration-300 ease-out"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition duration-200 ease-in"
      leave-to-class="translate-x-4 opacity-0"
    >
      <div
        v-for="item in items"
        :key="item.id"
        class="pointer-events-auto relative overflow-hidden rounded-[7px] border border-line-2/80 bg-panel/95 px-3 py-2.5 pl-3.5 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.95)] backdrop-blur-xl"
      >
        <span class="absolute inset-y-0 left-0 w-[2px]" :style="{ background: item.color }" />
        <div class="flex items-start gap-2">
          <BellRing class="mt-0.5 h-3.5 w-3.5 shrink-0" :style="{ color: item.color }" />
          <div class="min-w-0 flex-1">
            <p class="text-[10px] font-medium uppercase tracking-[0.1em]" :style="{ color: item.color }">{{ item.title }}</p>
            <p class="mt-0.5 text-[11px] leading-snug text-ink">{{ item.body }}</p>
          </div>
          <button type="button" class="text-muted transition-colors hover:text-ink" @click="dismiss(item.id)">
            <X class="h-3 w-3" />
          </button>
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>
