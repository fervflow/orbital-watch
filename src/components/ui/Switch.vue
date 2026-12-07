<script setup lang="ts">
import { cn } from '@/lib/utils'

const model = defineModel<boolean>({ required: true })
defineProps<{ label?: string; description?: string }>()
</script>

<template>
  <div class="flex items-center justify-between gap-4">
    <div v-if="label" class="min-w-0">
      <p class="text-xs text-ink">{{ label }}</p>
      <p v-if="description" class="mt-0.5 text-[10px] leading-snug text-muted">{{ description }}</p>
    </div>
    <button
      type="button"
      role="switch"
      :aria-checked="model"
      :class="
        cn(
          'relative h-5 w-9 shrink-0 rounded-full border transition-colors duration-200',
          model ? 'border-accent/60 bg-accent/25' : 'border-line-2 bg-white/[0.04]',
        )
      "
      @click="model = !model"
    >
      <span
        :class="
          cn(
            'absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full transition-all duration-200',
            model ? 'left-[18px] bg-accent shadow-[0_0_10px_rgba(63,224,255,0.8)]' : 'left-[3px] bg-muted',
          )
        "
      />
    </button>
  </div>
</template>
