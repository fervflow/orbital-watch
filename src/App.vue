<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useCatalog } from '@/composables/useCatalog'
import { useNotifier } from '@/composables/useNotifier'
import { orbitCompute, orbitRealtime } from '@/composables/useOrbit'
import { usePasses } from '@/composables/usePasses'
import { useSimulation, startSimulation } from '@/composables/useSimulation'
import { useSpaceWeather } from '@/composables/useSpaceWeather'
import { useAlerts } from '@/composables/useAlerts'
import { useToasts } from '@/composables/useToasts'
import { t } from '@/lib/i18n'
import TopBar from '@/components/TopBar.vue'
import CatalogPanel from '@/components/CatalogPanel.vue'
const GlobeView = defineAsyncComponent({
  loader: () => import('@/components/GlobeView.vue'),
  delay: 120,
  timeout: 30000,
})
import TimeScrubber from '@/components/TimeScrubber.vue'
import RightRail from '@/components/RightRail.vue'
import KesslerPanel from '@/components/KesslerPanel.vue'
import SettingsDialog from '@/components/SettingsDialog.vue'
import Toasts from '@/components/Toasts.vue'
import Dialog from '@/components/ui/Dialog.vue'

const { catalog } = useCatalog()
const { positions, fps } = useSimulation()
const { status: notifierStatus, error: notifierError } = useNotifier()
const { pushToast } = useToasts()

usePasses()
useSpaceWeather()
useAlerts()

startSimulation()

const isDesktop = useMediaQuery('(min-width: 1024px)')
const catalogOpen = ref(false)

watch(
  () => catalog.value?.generatedAt,
  async () => {
    if (!catalog.value) return
    await Promise.all([orbitRealtime.init(catalog.value.objects), orbitCompute.init(catalog.value.objects)])
  },
  { immediate: true },
)

watch(
  () => notifierStatus.value,
  (status) => {
    if (status === 'error') pushToast({ title: t('toast.scheduleFailed'), body: notifierError.value ?? '', tone: 'crit' })
  },
)
</script>

<template>
  <div class="starfield scanlines flex h-dvh flex-col overflow-hidden">
    <TopBar @open-catalog="catalogOpen = true" />

    <main v-if="isDesktop" class="grid min-h-0 flex-1 gap-2 p-2" style="grid-template-columns: 302px minmax(0, 1fr) 384px">
      <aside class="panel min-h-0 overflow-hidden">
        <CatalogPanel />
      </aside>

      <section class="flex min-h-0 flex-col gap-2">
        <div class="relative min-h-0 flex-1">
          <GlobeView :positions="positions" :fps="fps" />
          <KesslerPanel />
        </div>
        <TimeScrubber />
      </section>

      <aside class="min-h-0">
        <RightRail />
      </aside>
    </main>

    <main v-else class="flex min-h-0 flex-1 flex-col gap-2 p-2">
      <div class="relative h-[40dvh] shrink-0">
        <GlobeView :positions="positions" :fps="fps" />
        <KesslerPanel />
      </div>
      <TimeScrubber />
      <div class="min-h-0 flex-1">
        <RightRail />
      </div>
    </main>

    <Dialog v-model:open="catalogOpen" :title="t('catalog.title')" :description="t('catalog.subtitle')" width="max-w-lg">
      <div class="h-[68dvh]">
        <CatalogPanel />
      </div>
    </Dialog>

    <SettingsDialog />
    <Toasts />

  </div>
</template>
