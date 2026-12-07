import { describe, expect, it } from 'vitest'
import issOmm from './fixtures/iss-omm.json'
import { createDebrisCloud, cloudAt, cloudAltitudeBand } from '@shared/kessler'
import { createSatrec } from '@shared/orbital'
import type { Omm } from '@shared/types'

const omm = issOmm as Omm

describe('Kessler illustrative cloud', () => {
  it('is deterministic and spreads over time', () => {
    const rec = createSatrec(omm)
    const epoch = new Date('2026-12-06T20:00:00Z')
    const cloud = createDebrisCloud(rec, omm, epoch, 400, 7)
    expect(cloud).not.toBeNull()
    if (!cloud) return

    const a = cloudAt(cloud, 0)
    const b = cloudAt(cloud, 0)
    expect(Array.from(a.slice(0, 9))).toEqual(Array.from(b.slice(0, 9)))

    const spread = cloudAt(cloud, 1800)
    expect(spread).toHaveLength(400 * 3)
    expect(spread.every((value) => Number.isFinite(value))).toBe(true)

    const band = cloudAltitudeBand(spread)
    expect(band.max - band.min).toBeGreaterThan(0)
    expect(band.max - band.min).toBeLessThan(1500)
  })
})
