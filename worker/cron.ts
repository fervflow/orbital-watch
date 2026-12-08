import { ALERT_LOOKAHEAD_MINUTES, MAX_WATCHES } from '../shared/constants'
import type { AlertRecord } from '../shared/types'
import type { Env } from './env'
import { refreshCatalogIfStale } from './lib/catalog'
import { dueAlerts, insertAlert, listWatches, markSent } from './lib/db'
import { escapeHtml } from './lib/http'
import { getConjunctions } from './lib/socrates'
import { getSpaceWeather } from './lib/spaceweather'
import { sendTelegram, telegramConfigured, telegramNotificationsEnabled } from './lib/telegram'
import { stormAlert } from './lib/validate'

export async function scheduled(controller: ScheduledController, env: Env): Promise<void> {
  if (controller.cron === '17 * * * *') {
    await refreshCatalogIfStale(env)
    return
  }
  await tick(controller, env)
}

function minutesUntil(iso: string | null, now: Date): number | null {
  if (!iso) return null
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  return Math.round((time - now.getTime()) / 60_000)
}

function messageFor(alert: AlertRecord, now: Date): string {
  if (alert.kind === 'spaceweather') {
    const emoji = alert.severity === 'critical' ? '🚨' : '🌩️'
    return `${emoji} <b>${escapeHtml(alert.title)}</b>\n${escapeHtml(alert.body)}`
  }

  const minutes = minutesUntil(alert.at, now)
  const when = minutes === null ? 'soon' : minutes <= 0 ? 'now' : `in ${minutes} min`
  return `🛰️ <b>${escapeHtml(alert.title)}</b>\n${escapeHtml(alert.body)} · ${when}`
}

async function tick(controller: ScheduledController, env: Env): Promise<void> {
  const now = new Date(controller.scheduledTime || Date.now())
  const weather = await getSpaceWeather(env)
  const notifications = telegramNotificationsEnabled(env) && telegramConfigured(env)
  const watches = await listWatches(env, MAX_WATCHES)
  const chatByWatch = new Map(watches.filter((watch) => watch.chatId).map((watch) => [watch.id, watch.chatId as string]))

  if (weather) {
    const alert = stormAlert(weather.scales, now)
    if (alert) {
      const inserted = await insertAlert(env, alert)
      if (inserted && notifications) {
        const targets = new Set(chatByWatch.values())
        if (env.TELEGRAM_CHAT_ID) targets.add(env.TELEGRAM_CHAT_ID)
        const text = messageFor(alert, now)
        let delivered = false
        for (const chatId of [...targets].slice(0, 5)) {
          if (await sendTelegram(env, chatId, text)) delivered = true
        }
        if (delivered) await markSent(env, [alert.id], now.toISOString())
      }
    }
  }

  if (notifications) {
    const due = await dueAlerts(env, now, ALERT_LOOKAHEAD_MINUTES)
    const sent: string[] = []
    for (const alert of due) {
      const chatId = alert.watchId ? chatByWatch.get(alert.watchId) ?? null : env.TELEGRAM_CHAT_ID ?? null
      if (chatId) {
        const ok = await sendTelegram(env, chatId, messageFor(alert, now))
        if (ok) sent.push(alert.id)
      }
      // No delivery channel linked: leave sent_at NULL so the alert is still
      // delivered if a chat is linked before the event. Past events are excluded
      // by the due-window query, so this cannot spin forever.
    }
    if (sent.length > 0) await markSent(env, sent, now.toISOString())
  }

  // Keep the SOCRATES cache warm for a rotating set of high-interest objects.
  const stars = env.SOCRATES_STARS.split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0)
  if (stars.length > 0) {
    const index = Math.floor(now.getTime() / 3_600_000) % stars.length
    await getConjunctions(env, stars[index] as number)
  }
}
