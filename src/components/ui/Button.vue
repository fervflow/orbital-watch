<script setup lang="ts">
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 disabled:pointer-events-none disabled:opacity-40 active:translate-y-px',
  {
    variants: {
      variant: {
        primary: 'border border-accent/40 bg-accent/10 text-accent hover:border-accent/65 hover:bg-accent/18',
        solid:
          'border border-accent bg-accent text-void shadow-[0_0_26px_-10px_rgba(63,224,255,0.9)] hover:bg-accent/90',
        ghost: 'border border-transparent text-ink-dim hover:bg-white/[0.055] hover:text-ink',
        outline: 'border border-line-2 bg-white/[0.02] text-ink-dim hover:border-accent/40 hover:text-ink',
        danger: 'border border-crit/40 bg-crit/10 text-crit hover:bg-crit/20',
      },
      size: {
        xs: 'h-6 px-2 font-mono text-[9.5px] uppercase tracking-[0.12em]',
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-4 text-[13px]',
        icon: 'h-8 w-8',
      },
    },
    defaultVariants: { variant: 'ghost', size: 'sm' },
  },
)

type Variants = VariantProps<typeof buttonVariants>

const props = withDefaults(
  defineProps<{
    variant?: Variants['variant']
    size?: Variants['size']
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { variant: 'ghost', size: 'sm', type: 'button' },
)
</script>

<template>
  <button
    :type="props.type"
    :class="cn(buttonVariants({ variant: props.variant, size: props.size }))"
  >
    <slot />
  </button>
</template>
