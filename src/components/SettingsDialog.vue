<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, ExternalLink, Loader2, RotateCcw, Send, ShieldAlert } from '@lucide/vue'
import { api } from '@/lib/api'
import type { TelegramChat } from '@shared/types'
import { useConfig } from '@/composables/useConfig'
import { useToasts } from '@/composables/useToasts'
import { alertsPaused, app, autoSchedule, chatId, nightTexture, watchId } from '@/composables/useApp'
import { t, useI18n, type MessageKey } from '@/lib/i18n'
import Badge from './ui/Badge.vue'
import Button from './ui/Button.vue'
import Dialog from './ui/Dialog.vue'
import Input from './ui/Input.vue'
import Switch from './ui/Switch.vue'

const open = computed({
  get: () => app.settingsOpen,
  set: (value: boolean) => {
    app.settingsOpen = value
  },
})

const { locale, setLocale, t: translate } = useI18n()
const { config, telegramReady, notificationsEnabled, botUsername } = useConfig()
const { pushToast } = useToasts()

const detecting = ref(false)
const detected = ref<TelegramChat[]>([])
const detectError = ref<string | null>(null)
const testState = ref<'idle' | 'sending' | 'ok' | 'fail'>('idle')

const chatIdValue = computed({
  get: () => chatId.value,
  set: (value: string) => {
    chatId.value = value.replace(/[^\d-]/g, '').slice(0, 20)
  },
})

async function detect() {
  detecting.value = true
  detectError.value = null
  try {
    const response = await api.detectChats()
    detected.value = response.chats
    if (response.chats.length === 0) detectError.value = translate('settings.noChats')
    if (response.chats.length === 1 && response.chats[0]) chatId.value = response.chats[0].id
  } catch {
    detectError.value = translate('settings.noChats')
  } finally {
    detecting.value = false
  }
}

async function test() {
  if (!chatId.value) return
  testState.value = 'sending'
  try {
    const response = await api.testTelegram(chatId.value)
    testState.value = response.ok ? 'ok' : 'fail'
    if (response.ok) pushToast({ title: translate('settings.testOk'), tone: 'ok' })
  } catch {
    testState.value = 'fail'
  }
}

async function resetLocal() {
  try {
    // Remove the server-side watch so pending alerts stop after a local reset.
    await api.deleteWatch(watchId.value)
  } catch {
    // Offline or already deleted: clearing local state is still correct.
  }
  const keys = Object.keys(localStorage).filter((key) => key.startsWith('ow:'))
  for (const key of keys) localStorage.removeItem(key)
  window.location.reload()
}

const SOURCE_KEYS: Record<string, MessageKey> = {
  elements: 'source.elements',
  conjunctions: 'source.conjunctions',
  spaceWeather: 'source.spaceWeather',
  imagery: 'source.imagery',
}

const sources = computed<[string, string][]>(() =>
  Object.entries(
    config.value?.sources ?? {
      elements: 'CelesTrak GP (OMM)',
      conjunctions: 'CelesTrak SOCRATES Plus',
      spaceWeather: 'NOAA SWPC',
      imagery: 'NASA Blue Marble',
    },
  ).map(([key, value]) => [SOURCE_KEYS[key] ? t(SOURCE_KEYS[key] as MessageKey) : key, value]),
)
</script>

<template>
  <Dialog v-model:open="open" :title="t('settings.title')" width="max-w-xl">
    <div class="space-y-6">
      <section>
        <p class="hud-label mb-2">{{ t('settings.language') }}</p>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="option in (['es', 'en'] as const)"
            :key="option"
            type="button"
            class="flex items-center justify-between rounded-[6px] border px-3 py-2 text-left transition-colors"
            :class="locale === option ? 'border-accent/50 bg-accent/10' : 'border-line-2 hover:border-line-2/80'"
            @click="setLocale(option)"
          >
            <span class="text-xs text-ink">{{ option === 'es' ? 'Español' : 'English' }}</span>
            <Check v-if="locale === option" class="h-3.5 w-3.5 text-accent" />
          </button>
        </div>
      </section>

      <section>
        <p class="hud-label mb-2">{{ t('settings.globe') }}</p>
        <div class="rounded-[6px] border border-line/70 bg-void/40 p-3">
          <Switch
            v-model="nightTexture"
            :label="t('settings.nightTexture')"
            :description="t('settings.nightTextureHint')"
          />
        </div>
      </section>

      <section>
        <div class="mb-2 flex items-center justify-between">
          <p class="hud-label">{{ t('settings.telegram') }}</p>
          <Badge :tone="!telegramReady || !notificationsEnabled ? 'warn' : 'ok'">
            {{ !telegramReady ? t('common.disabled') : notificationsEnabled ? t('common.enabled') : t('settings.paused') }}
          </Badge>
        </div>

        <div v-if="!config?.telegram.configured" class="rounded-[6px] border border-warn/30 bg-warn/[0.06] px-3 py-2.5 text-[10px] leading-snug text-warn">
          {{ t('settings.notConfigured') }}
        </div>
        <div v-else-if="!notificationsEnabled" class="mt-2 rounded-[6px] border border-warn/30 bg-warn/[0.06] px-3 py-2.5 text-[10px] leading-snug text-warn">
          {{ t('settings.notificationsPausedHint') }}
        </div>

        <template v-else>
          <p class="mb-2 text-[10px] leading-relaxed text-muted">{{ t('settings.telegramHelp') }}</p>

          <div class="mb-2 flex items-center justify-between gap-2 rounded-[6px] border border-line/70 bg-void/40 px-3 py-2">
            <div class="min-w-0">
              <p class="mono-tiny">{{ t('settings.bot') }}</p>
              <p class="data-value truncate text-[11px] text-ink">@{{ botUsername || 'bot' }}</p>
            </div>
            <Button variant="outline" size="xs" :disabled="detecting" @click="detect">
              <Loader2 v-if="detecting" class="h-3 w-3 animate-spin" />
              <Send v-else class="h-3 w-3" />
              {{ detecting ? t('settings.detecting') : t('settings.detect') }}
            </Button>
          </div>

          <div v-if="detected.length > 0" class="mb-2 space-y-1">
            <button
              v-for="chat in detected"
              :key="chat.id"
              type="button"
              class="flex w-full items-center justify-between rounded-[5px] border px-2.5 py-1.5 text-left"
              :class="chatId === chat.id ? 'border-accent/50 bg-accent/10' : 'border-line/70 hover:border-line-2'"
              @click="chatId = chat.id"
            >
              <span class="min-w-0">
                <span class="block truncate text-[11px] text-ink">{{ chat.title }}</span>
                <span class="mono-tiny">{{ chat.id }}</span>
              </span>
              <Check v-if="chatId === chat.id" class="h-3 w-3 text-accent" />
            </button>
          </div>

          <p v-if="detectError" class="mb-2 text-[10px] text-warn">{{ detectError }}</p>

          <div class="flex items-end gap-2">
            <label class="min-w-0 flex-1">
              <span class="hud-label mb-1 block">{{ t('settings.chatId') }}</span>
              <Input v-model="chatIdValue" mono placeholder="123456789" />
            </label>
            <Button variant="primary" size="sm" :disabled="!chatId || testState === 'sending'" @click="test">
              <Loader2 v-if="testState === 'sending'" class="h-3.5 w-3.5 animate-spin" />
              <Check v-else-if="testState === 'ok'" class="h-3.5 w-3.5" />
              <Send v-else class="h-3.5 w-3.5" />
              {{ t('settings.test') }}
            </Button>
          </div>
          <p v-if="testState === 'fail'" class="mt-1 text-[10px] text-crit">{{ t('settings.testFail') }}</p>
        </template>

        <div class="mt-3 rounded-[6px] border border-line/70 bg-void/40 p-3">
          <Switch
            v-model="autoSchedule"
            :label="t('settings.autoSchedule')"
            :description="t('settings.autoScheduleHint')"
          />
        </div>

        <div class="mt-3 rounded-[6px] border border-line/70 bg-void/40 p-3">
          <Switch
            v-model="alertsPaused"
            :label="t('settings.pauseAlerts')"
            :description="t('settings.pauseAlertsHint')"
          />
        </div>

        <div class="mt-3 rounded-[6px] border border-line/70 bg-void/40 p-3">
          <p class="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-ink-dim">
            <ShieldAlert class="h-3 w-3 text-accent" />
            {{ t('settings.notifierTitle') }}
          </p>
          <p class="text-[10px] leading-relaxed text-muted">{{ t('settings.notifierBody') }}</p>
        </div>
      </section>

      <section>
        <p class="hud-label mb-2">{{ t('settings.sources') }}</p>
        <ul class="space-y-1">
          <li v-for="[key, value] in sources" :key="key" class="flex items-center justify-between gap-2 text-[10px]">
            <span class="text-muted">{{ key }}</span>
            <span class="text-ink-dim">{{ value }}</span>
          </li>
        </ul>
      </section>

      <section class="rounded-[6px] border border-line/70 bg-void/40 p-3">
        <p class="text-[10px] leading-relaxed text-muted">{{ t('settings.disclaimer') }}</p>
      </section>

      <section class="flex items-center justify-between gap-3 border-t border-line/70 pt-3">
        <div class="flex items-center gap-2">
          <span class="mono-tiny">{{ t('settings.version') }}</span>
          <Badge tone="muted">{{ config?.version ?? '1.0.0' }}</Badge>
          <a
            href="https://celestrak.org"
            target="_blank"
            rel="noreferrer noopener"
            class="flex items-center gap-1 text-[10px] text-muted transition-colors hover:text-accent"
          >
            celestrak.org <ExternalLink class="h-2.5 w-2.5" />
          </a>
        </div>
        <Button variant="ghost" size="sm" class="text-crit/80 hover:text-crit" @click="resetLocal">
          <RotateCcw class="h-3.5 w-3.5" />
          {{ t('settings.reset') }}
        </Button>
      </section>
    </div>
  </Dialog>
</template>
