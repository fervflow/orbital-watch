<script setup lang="ts">
import { cn } from '@/lib/utils'

withDefaults(
  defineProps<{
    title?: string
    subtitle?: string
    bodyClass?: string
    flush?: boolean
  }>(),
  { title: undefined, subtitle: undefined, bodyClass: '', flush: false },
)
</script>

<template>
  <section class="panel">
    <header v-if="title || $slots.actions" class="panel-head">
      <div class="min-w-0">
        <h2 class="panel-title truncate">{{ title }}</h2>
        <p v-if="subtitle" class="mt-1 truncate text-[10px] leading-none text-muted">{{ subtitle }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <slot name="actions" />
      </div>
    </header>
    <div :class="cn('panel-body scroll-thin', !flush && 'p-3', bodyClass)">
      <slot />
    </div>
  </section>
</template>
