import { ref } from 'vue'

export type ToastTone = 'info' | 'ok' | 'warn' | 'crit'

export interface Toast {
  id: number
  title: string
  body?: string
  tone: ToastTone
}

const toasts = ref<Toast[]>([])
let counter = 0

export function pushToast(toast: Omit<Toast, 'id'>, ttl = 5200): void {
  const id = (counter += 1)
  toasts.value = [...toasts.value, { ...toast, id }]
  window.setTimeout(() => {
    toasts.value = toasts.value.filter((item) => item.id !== id)
  }, ttl)
}

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((item) => item.id !== id)
}

export function useToasts() {
  return { toasts, pushToast, dismissToast }
}
