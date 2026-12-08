export interface Env {
  ASSETS: Fetcher
  ORBIT: KVNamespace
  DB: D1Database

  APP_NAME: string
  TELEGRAM_BOT_USERNAME: string
  SOCRATES_STARS: string
  TELEGRAM_NOTIFICATIONS_ENABLED?: string

  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_ID?: string
  ADMIN_TOKEN?: string
}
