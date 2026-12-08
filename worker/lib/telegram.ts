import type { TelegramChat } from '../../shared/types'
import type { Env } from '../env'

interface TelegramChatInfo {
  id?: number
  title?: string
  username?: string
  first_name?: string
}

interface TelegramUpdate {
  message?: { chat?: TelegramChatInfo }
  edited_message?: { chat?: TelegramChatInfo }
  channel_post?: { chat?: TelegramChatInfo }
}

export function telegramConfigured(env: Env): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN)
}

/** Deploy-wide switch for automatic cron messages; manual test/detect still work. */
export function telegramNotificationsEnabled(env: Env): boolean {
  return env.TELEGRAM_NOTIFICATIONS_ENABLED !== 'false'
}

function apiUrl(env: Env, method: string): string {
  return `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`
}

export async function sendTelegram(env: Env, chatId: string, text: string): Promise<boolean> {
  if (!env.TELEGRAM_BOT_TOKEN) return false
  try {
    const response = await fetch(apiUrl(env, 'sendMessage'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    return response.ok
  } catch {
    return false
  }
}

/**
 * Returns the chats that have recently messaged the bot. Used by the settings
 * dialog so the user never has to hand-copy a numeric chat id.
 */
export async function detectChats(env: Env): Promise<TelegramChat[]> {
  if (!env.TELEGRAM_BOT_TOKEN) return []
  try {
    const response = await fetch(apiUrl(env, 'getUpdates?limit=100&allowed_updates=%5B%22message%22%2C%22channel_post%22%5D'), {
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) return []
    const payload = (await response.json()) as { ok?: boolean; result?: TelegramUpdate[] }
    if (!payload.ok || !Array.isArray(payload.result)) return []

    const chats = new Map<string, TelegramChat>()
    for (const update of payload.result) {
      const chat = update.message?.chat ?? update.edited_message?.chat ?? update.channel_post?.chat
      if (!chat?.id) continue
      const id = String(chat.id)
      chats.set(id, {
        id,
        title: chat.title ?? chat.first_name ?? chat.username ?? id,
        username: chat.username ?? null,
      })
    }

    // A chat that messaged the bot can still be dead: a basic group migrated to
    // a supergroup keeps its title but changes its id, so sendMessage returns
    // "chat not found" forever. Verify deliverability so the user cannot link a
    // chat that would silently never receive alerts.
    const deliverable: TelegramChat[] = []
    for (const chat of [...chats.values()].slice(-10)) {
      if (await sendTelegram(env, chat.id, '✅ <b>Orbital Watch</b> linked to this chat.')) {
        deliverable.push(chat)
      }
    }
    return deliverable
  } catch {
    return []
  }
}
