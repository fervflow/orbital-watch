<script setup lang="ts">
import { cn } from '@/lib/utils'
defineProps<{ class?: string }>()
</script>

<template>
  <div :class="cn('animate-pulse rounded-[4px] bg-white/[0.05]', $props.class)" />
</template>
