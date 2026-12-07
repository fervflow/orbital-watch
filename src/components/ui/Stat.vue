<script setup lang="ts">
import { cn } from '@/lib/utils'

withDefaults(
  defineProps<{
    label: string
    value: string | number
    unit?: string
    tone?: 'default' | 'accent' | 'ok' | 'warn' | 'crit'
    mono?: boolean
  }>(),
  { unit: undefined, tone: 'default', mono: true },
)

const toneClass = {
  default: 'text-ink',
  accent: 'text-accent',
  ok: 'text-ok',
  warn: 'text-warn',
  crit: 'text-crit',
} as const
</script>

<template>
  <div class="min-w-0">
    <p class="hud-label mb-1 truncate">{{ label }}</p>
    <p :class="cn('flex items-baseline gap-1 leading-none', mono && 'data-value')">
      <span :class="cn('text-[15px] font-medium tabular-nums', toneClass[tone])">{{ value }}</span>
      <span v-if="unit" class="text-[9px] text-muted">{{ unit }}</span>
    </p>
  </div>
</template>
