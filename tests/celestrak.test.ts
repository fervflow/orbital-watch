import { describe, expect, it } from 'vitest'
import { buildCatalog, csvToOmmRows, parseCsv, sampleEvenly } from '@shared/celestrak'

const HEADER =
  'OBJECT_NAME,OBJECT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,EPHEMERIS_TYPE,CLASSIFICATION_TYPE,NORAD_CAT_ID,ELEMENT_SET_NO,REV_AT_EPOCH,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT'

describe('CelesTrak CSV ingestion', () => {
  it('parses quoted fields containing commas', () => {
    const csv = `${HEADER}\n"SAT, WITH COMMA",2020-001A,2026-12-06T00:00:00.000000,15.5,.0007,51.6,1,2,3,0,U,99999,999,10,.0001,.000001,0`
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(2)
    expect(rows[1]?.[0]).toBe('SAT, WITH COMMA')

    const [omm] = csvToOmmRows(csv)
    expect(omm?.OBJECT_NAME).toBe('SAT, WITH COMMA')
    expect(omm?.NORAD_CAT_ID).toBe(99999)
    expect(omm?.EPOCH).toBe('2026-12-06T00:00:00.000000Z')
  })

  it('drops malformed rows instead of throwing', () => {
    const csv = `${HEADER}\nBROKEN,2020-001A,not-a-date,0,.1,10,1,2,3,0,U,12345,999,10,0,0,0\nGOOD,2020-002A,2026-12-06T00:00:00Z,15,.0007,51.6,1,2,3,0,U,12346,999,10,0,0,0`
    const rows = csvToOmmRows(csv)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.OBJECT_NAME).toBe('GOOD')
  })

  it('samples large groups deterministically and evenly', () => {
    const items = Array.from({ length: 100 }, (_, index) => index)
    const sampled = sampleEvenly(items, 10)
    expect(sampled).toHaveLength(10)
    expect(sampled[0]).toBe(0)
    expect(sampled[9]).toBe(90)
    expect(sampleEvenly(items, 500)).toHaveLength(100)
  })

  it('builds a deduplicated catalog from group payloads', async () => {
    const payload = `${HEADER}\nISS,1998-067A,2026-12-06T00:00:00Z,15.5,.0007,51.6,1,2,3,0,U,25544,999,10,0,0,0`
    const catalog = await buildCatalog(async () => payload, {
      groups: [
        { id: 'stations', path: 'stations', kind: 'crewed', limit: 10 },
        { id: 'visual', path: 'visual', kind: 'payload', limit: 10 },
      ],
    })
    expect(catalog.objects).toHaveLength(1)
    expect(catalog.objects[0]?.kind).toBe('crewed')
    expect(catalog.groups).toHaveLength(2)
    expect(catalog.attribution).toContain('CelesTrak')
  })
})
