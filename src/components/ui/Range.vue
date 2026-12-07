<script setup lang="ts">
const model = defineModel<number>({ required: true })
withDefaults(defineProps<{ min?: number; max?: number; step?: number; disabled?: boolean }>(), {
  min: 0,
  max: 100,
  step: 1,
  disabled: false,
})

function onInput(event: Event) {
  model.value = Number((event.target as HTMLInputElement).value)
}
</script>

<template>
  <input
    class="range"
    type="range"
    :value="model"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    @input="onInput"
  />
</template>
