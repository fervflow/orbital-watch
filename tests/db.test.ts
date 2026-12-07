import { describe, expect, it, vi } from 'vitest'
import type { AlertRecord } from '@shared/types'
import type { Env } from '../worker/env'
import { replaceWatchPassAlerts } from '../worker/lib/db'

function makeAlert(id: string): AlertRecord {
  return {
    id,
    kind: 'pass',
    severity: 'info',
    title: id,
    body: id,
    satId: 25544,
    satName: 'ISS (ZARYA)',
    watchId: 'watch-1',
    watchName: 'Potosí',
    at: '2026-12-07T12:00:00.000Z',
    createdAt: '2026-12-07T00:00:00.000Z',
    sentAt: null,
  }
}

describe('replaceWatchPassAlerts', () => {
  it('replaces a 60-pass schedule in one D1 batch', async () => {
    const batch = vi.fn(async (statements: unknown[]) =>
      statements.map(() => ({ meta: { changes: 1 } })),
    )
    const prepare = vi.fn(() => ({ bind: () => ({}) }))
    const env = { DB: { prepare, batch } } as unknown as Env

    const alerts = Array.from({ length: 60 }, (_, index) => makeAlert(`a-${index}`))
    const scheduled = await replaceWatchPassAlerts(env, 'watch-1', alerts)

    // One DELETE plus 60 INSERT OR IGNORE statements, sent as one batch.
    expect(prepare).toHaveBeenCalledTimes(61)
    expect(batch).toHaveBeenCalledTimes(1)
    expect(batch.mock.calls[0]?.[0]).toHaveLength(61)
    expect(scheduled).toBe(60)
  })
})
