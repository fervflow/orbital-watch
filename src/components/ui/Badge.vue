<script setup lang="ts">
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[9px] uppercase leading-none tracking-[0.1em]',
  {
    variants: {
      tone: {
        neutral: 'border-line-2 bg-white/[0.03] text-ink-dim',
        accent: 'border-accent/35 bg-accent/10 text-accent',
        ok: 'border-ok/35 bg-ok/10 text-ok',
        warn: 'border-warn/35 bg-warn/10 text-warn',
        crit: 'border-crit/35 bg-crit/10 text-crit',
        muted: 'border-line bg-transparent text-muted',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)
type Variants = VariantProps<typeof badgeVariants>
const props = withDefaults(defineProps<{ tone?: Variants['tone'] }>(), { tone: 'neutral' })
</script>

<template>
  <span :class="cn(badgeVariants({ tone: props.tone }))">
    <slot />
  </span>
</template>
