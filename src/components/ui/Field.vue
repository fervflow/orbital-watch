<script setup lang="ts">
defineProps<{ label: string; hint?: string }>()
</script>

<template>
  <label class="block">
    <span class="hud-label mb-1.5 flex items-baseline justify-between gap-2">
      <span>{{ label }}</span>
      <span v-if="hint" class="font-sans text-[9px] normal-case tracking-normal text-muted/80">{{ hint }}</span>
    </span>
    <slot />
  </label>
</template>
