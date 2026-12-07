<script setup lang="ts">
import { computed } from 'vue'
import type { RightTab } from '@/composables/useApp'
import { app } from '@/composables/useApp'
import { useAlerts } from '@/composables/useAlerts'
import { usePasses } from '@/composables/usePasses'
import { t } from '@/lib/i18n'
import Tabs from './ui/Tabs.vue'
import TrackPanel from './TrackPanel.vue'
import PassesPanel from './PassesPanel.vue'
import RiskPanel from './RiskPanel.vue'
import AlertsPanel from './AlertsPanel.vue'

const { alerts } = useAlerts()
const { passes } = usePasses()

const active = computed({
  get: () => app.tab,
  set: (value: string) => {
    app.tab = value as RightTab
  },
})

const tabs = computed(() => [
  { id: 'track', label: t('nav.track') },
  { id: 'passes', label: t('nav.passes'), count: passes.value.filter((pass) => pass.peak > Date.now()).length },
  { id: 'risk', label: t('nav.risk') },
  { id: 'alerts', label: t('nav.alerts'), count: alerts.value.length },
])
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-2">
    <Tabs v-model="active" :tabs="tabs" compact />
    <div class="panel min-h-0 flex-1">
      <TrackPanel v-if="app.tab === 'track'" />
      <PassesPanel v-else-if="app.tab === 'passes'" />
      <RiskPanel v-else-if="app.tab === 'risk'" />
      <AlertsPanel v-else />
    </div>
  </div>
</template>
