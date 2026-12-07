import { describe, expect, it } from 'vitest'
import { conjunctionSeverity, isDockedConjunction, parseSocrates } from '@shared/socrates'

const HTML = `
<table class="center outline">
<tr class=header><th>Data</th><th>NORAD</th><th>Name</th><th>Days</th><th>TCA</th><th>Min Range</th><th>Speed</th></tr>
<tr class=header><th>Max Prob</th><th>Dilution</th></tr>
<tr align=center>
<td><a>GP Data</a></td>
<td>25544</td>
<td>ISS (ZARYA) [+]</td>
<td>4.349</td>
<td rowspan=2>2026-12-10 06:10:20.713</td>
<td>3.688</td>
<td>14.739</td>
</tr>
<tr align=center>
<td><a>50 km</a></td>
<td>64885</td>
<td>OBJECT K [+]</td>
<td>4.322</td>
<td>8.313E-06</td>
<td>2.059</td>
</tr>
<tr align=center>
<td><a>GP Data</a></td>
<td>25544</td>
<td>ISS (ZARYA) [+]</td>
<td>1.2</td>
<td rowspan=2>2026-12-08 11:00:00.000</td>
<td>0.250</td>
<td>13.900</td>
</tr>
<tr align=center>
<td><a>50 km</a></td>
<td>70000</td>
<td>DEBRIS &amp; CO</td>
<td>1.1</td>
<td>2.5E-03</td>
<td>0.400</td>
</tr>
</table>
<p><i>Data current as of 2026 Dec 06 06:06:23 UTC</i></p>
<p>Computation Threshold: 5.0 km</p>
`

describe('SOCRATES parsing', () => {
  it('extracts paired conjunction rows', () => {
    const report = parseSocrates(HTML, 25544, new Date('2026-12-06T12:00:00Z'))
    expect(report.conjunctions).toHaveLength(2)
    expect(report.thresholdKm).toBe(5)
    expect(report.dataCurrentAsOf).toBe('2026 Dec 06 06:06:23 UTC')

    // Sorted by time of closest approach, soonest first.
    expect(report.conjunctions[0]?.cat2).toBe(70000)
    const first = report.conjunctions.find((conjunction) => conjunction.cat2 === 64885)
    expect(first?.cat1).toBe(25544)
    expect(first?.name1).toBe('ISS (ZARYA)')
    expect(first?.name2).toBe('OBJECT K')
    expect(first?.tca).toBe('2026-12-10T06:10:20.713Z')
    expect(first?.rangeKm).toBeCloseTo(3.688)
    expect(first?.maxProb).toBeCloseTo(8.313e-6)
    expect(report.conjunctions[0]?.name2).toBe('DEBRIS & CO')
  })

  it('returns an empty report for a page without results', () => {
    const report = parseSocrates('<html><p>No conjunctions</p></html>', 25544)
    expect(report.conjunctions).toEqual([])
    expect(report.dataCurrentAsOf).toBeNull()
  })

  it('grades conjunction severity', () => {
    expect(conjunctionSeverity(0.2, 0)).toBe('critical')
    expect(conjunctionSeverity(1.5, 0)).toBe('warning')
    expect(conjunctionSeverity(4, 0)).toBe('info')
  })

  it('treats docked or co-located vehicles as informational', () => {
    expect(isDockedConjunction(0.11, 0.99)).toBe(true)
    expect(isDockedConjunction(0.62, 1)).toBe(true)
    expect(conjunctionSeverity(0.11, 0.99)).toBe('info')
    expect(isDockedConjunction(3.2, 0.000063)).toBe(false)
    expect(isDockedConjunction(0.4, 0)).toBe(false)
  })
})
