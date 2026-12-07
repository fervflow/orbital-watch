import { ref } from 'vue'
import { en } from '@/locales/en'
import { es } from '@/locales/es'

export type Locale = 'es' | 'en'
export type MessageKey = keyof typeof es

const dictionaries: Record<Locale, Record<MessageKey, string>> = { es, en }

function initialLocale(): Locale {
  if (typeof localStorage === 'undefined') return 'es'
  return localStorage.getItem('ow:locale') === 'en' ? 'en' : 'es'
}

const locale = ref<Locale>(initialLocale())

export function setLocale(next: Locale): void {
  locale.value = next
  if (typeof localStorage !== 'undefined') localStorage.setItem('ow:locale', next)
  if (typeof document !== 'undefined') document.documentElement.lang = next
}

/**
 * Minimal reactive translator. Keys are typed, so a missing message is a
 * compile error instead of a stray "passes.title" in the UI.
 */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionaries[locale.value][key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`))
}

export function useI18n() {
  return { locale, setLocale, t }
}
