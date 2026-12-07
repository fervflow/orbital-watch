import type { AlertKind, AlertRecord, Severity, Watch } from '../../shared/types'
import type { Env } from '../env'

interface AlertRow {
  id: string
  kind: string
  severity: string
  title: string
  body: string
  sat_id: number | null
  sat_name: string | null
  watch_id: string | null
  watch_name: string | null
  at: string | null
  created_at: string
  sent_at: string | null
}

interface WatchRow {
  id: string
  name: string
  lat: number
  lon: number
  radius_km: number
  min_elevation: number
  chat_id: string | null
  created_at: string
}

function toAlert(row: AlertRow): AlertRecord {
  return {
    id: row.id,
    kind: row.kind as AlertKind,
    severity: row.severity as Severity,
    title: row.title,
    body: row.body,
    satId: row.sat_id,
    satName: row.sat_name,
    watchId: row.watch_id,
    watchName: row.watch_name,
    at: row.at,
    createdAt: row.created_at,
    sentAt: row.sent_at,
  }
}

export function toWatch(row: WatchRow): Watch {
  return {
    id: row.id,
    name: row.name,
    lat: row.lat,
    lon: row.lon,
    radiusKm: row.radius_km,
    minElevation: row.min_elevation,
    chatId: row.chat_id,
    createdAt: row.created_at,
  }
}

function alertStatement(env: Env, alert: AlertRecord): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT OR IGNORE INTO alerts
      (id, kind, severity, title, body, sat_id, sat_name, watch_id, watch_name, at, created_at, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    alert.id,
    alert.kind,
    alert.severity,
    alert.title,
    alert.body,
    alert.satId,
    alert.satName,
    alert.watchId,
    alert.watchName,
    alert.at,
    alert.createdAt,
    alert.sentAt,
  )
}

export async function insertAlert(env: Env, alert: AlertRecord): Promise<boolean> {
  const result = await alertStatement(env, alert).run()
  return (result.meta.changes ?? 0) > 0
}

/**
 * Replaces a watch's pending pass schedule in one D1 batch. The delete matters
 * when the operator edits the zone or clicks a city preset: alerts queued for
 * the previous coordinates must not fire for the new one.
 */
export async function replaceWatchPassAlerts(
  env: Env,
  watchId: string,
  alerts: AlertRecord[],
): Promise<number> {
  const statements = [
    env.DB.prepare(`DELETE FROM alerts WHERE watch_id = ? AND kind = 'pass' AND sent_at IS NULL`).bind(watchId),
    ...alerts.map((alert) => alertStatement(env, alert)),
  ]
  const results = await env.DB.batch(statements)
  return results
    .slice(1)
    .reduce((count, result) => count + ((result.meta.changes ?? 0) > 0 ? 1 : 0), 0)
}

export async function listAlerts(env: Env, limit = 50): Promise<AlertRecord[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM alerts ORDER BY COALESCE(at, created_at) DESC LIMIT ?`,
  )
    .bind(limit)
    .all<AlertRow>()
  return results.map(toAlert)
}

export async function dueAlerts(env: Env, now: Date, lookaheadMinutes: number): Promise<AlertRecord[]> {
  const upper = new Date(now.getTime() + lookaheadMinutes * 60_000).toISOString()
  const lower = new Date(now.getTime() - 2 * 60_000).toISOString()
  const { results } = await env.DB.prepare(
    `SELECT * FROM alerts
      WHERE sent_at IS NULL AND at IS NOT NULL AND at >= ? AND at <= ?
      ORDER BY at ASC LIMIT 25`,
  )
    .bind(lower, upper)
    .all<AlertRow>()
  return results.map(toAlert)
}

export async function markSent(env: Env, ids: string[], at = new Date().toISOString()): Promise<void> {
  if (ids.length === 0) return
  const placeholders = ids.map(() => '?').join(', ')
  await env.DB.prepare(`UPDATE alerts SET sent_at = ? WHERE id IN (${placeholders})`)
    .bind(at, ...ids)
    .run()
}

export async function upsertWatch(env: Env, watch: Watch): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO watches (id, name, lat, lon, radius_km, min_elevation, chat_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       lat = excluded.lat,
       lon = excluded.lon,
       radius_km = excluded.radius_km,
       min_elevation = excluded.min_elevation,
       chat_id = excluded.chat_id`,
  )
    .bind(watch.id, watch.name, watch.lat, watch.lon, watch.radiusKm, watch.minElevation, watch.chatId, watch.createdAt)
    .run()
}

export async function findWatch(env: Env, id: string): Promise<Watch | null> {
  const row = await env.DB.prepare(`SELECT * FROM watches WHERE id = ?`).bind(id).first<WatchRow>()
  return row ? toWatch(row) : null
}

export async function listWatches(env: Env, limit = 50): Promise<Watch[]> {
  const { results } = await env.DB.prepare(`SELECT * FROM watches ORDER BY created_at ASC LIMIT ?`)
    .bind(limit)
    .all<WatchRow>()
  return results.map(toWatch)
}

export async function deleteWatch(env: Env, id: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM watches WHERE id = ?`).bind(id).run()
  await env.DB.prepare(`DELETE FROM alerts WHERE watch_id = ? AND sent_at IS NULL`).bind(id).run()
}

export async function countWatches(env: Env): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS total FROM watches`).first<{ total: number }>()
  return row?.total ?? 0
}
