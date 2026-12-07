<script setup lang="ts">
import { cn } from '@/lib/utils'

const model = defineModel<string | number>()
withDefaults(
  defineProps<{
    type?: string
    placeholder?: string
    min?: number
    max?: number
    step?: number
    mono?: boolean
    disabled?: boolean
  }>(),
  { type: 'text', placeholder: undefined, min: undefined, max: undefined, step: undefined, mono: false, disabled: false },
)
</script>

<template>
  <input
    v-model="model"
    :type="type"
    :placeholder="placeholder"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    :class="
      cn(
        'h-8 w-full min-w-0 rounded-[6px] border border-line-2 bg-void/60 px-2.5 text-xs text-ink placeholder:text-muted/70',
        'transition-colors hover:border-line-2 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15',
        mono && 'data-value text-[11px]',
      )
    "
  />
</template>
