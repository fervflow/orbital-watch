<script setup lang="ts">
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { X } from '@lucide/vue'

const open = defineModel<boolean>({ default: false })
withDefaults(defineProps<{ title: string; description?: string; width?: string }>(), {
  description: undefined,
  width: 'max-w-2xl',
})
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 z-50 bg-void/75 backdrop-blur-[3px] data-[state=closed]:animate-none"
      />
      <DialogContent
        class="panel fixed left-1/2 top-1/2 z-50 flex max-h-[86dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden outline-none"
        :class="width"
      >
        <div class="panel-head shrink-0">
          <div class="min-w-0">
            <DialogTitle class="panel-title">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="mt-1 text-[10px] leading-snug text-muted">
              {{ description }}
            </DialogDescription>
            <DialogDescription v-else class="sr-only">{{ title }}</DialogDescription>
          </div>
          <DialogClose
            class="grid h-7 w-7 place-items-center rounded-[5px] text-muted transition-colors hover:bg-white/[0.06] hover:text-ink"
            aria-label="Close"
          >
            <X class="h-3.5 w-3.5" />
          </DialogClose>
        </div>
        <div class="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
          <slot />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
