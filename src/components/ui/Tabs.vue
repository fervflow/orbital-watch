<script setup lang="ts">
import { cn } from '@/lib/utils'

export interface TabItem {
  id: string
  label: string
  count?: number
}

defineProps<{ tabs: TabItem[]; compact?: boolean }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <div
    :class="
      cn(
        'grid gap-1 rounded-[8px] border border-line/80 bg-void/50 p-1',
        compact ? 'auto-cols-fr grid-flow-col' : '',
      )
    "
    :style="!compact ? { gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` } : undefined"
  >
    <button
      v-for="tab in tabs"
      :key="tab.id"
      type="button"
      :class="
        cn(
          'flex h-7 items-center justify-center gap-1.5 rounded-[5px] px-2 font-mono text-[9.5px] uppercase tracking-[0.1em] transition-colors',
          model === tab.id ? 'tab-active' : 'text-muted hover:bg-white/[0.04] hover:text-ink-dim',
        )
      "
      @click="model = tab.id"
    >
      <span class="truncate">{{ tab.label }}</span>
      <span v-if="tab.count !== undefined" class="text-[8px] opacity-70">{{ tab.count }}</span>
    </button>
  </div>
</template>
