import { describe, expect, it } from 'vitest'
import type { Season } from '../record/seasons'
import { inOrder, provinceFinding, provinceRow, type Province } from './provinceRows'

const season = (year: number, toDate: number, complete = true): Season => ({ year, toDate, total: toDate, complete, known: 365, last: 365, sums: new Float64Array(366) })
const area = { id: 'prov-id-xx', name: 'Riau (province)', km2: 50_000 }

describe('provinces against their own past', () => {
  const row = provinceRow(area, [season(2020, 100), season(2021, 200), season(2022, 300), season(2023, 50, false), season(2024, 600)], 2024)!
  it('compares with the median of the other complete years', () => {
    expect(row).toMatchObject({ name: 'Riau', toDate: 600, usual: 200, times: 3, place: 1, of: 4, density: 12 })
    expect(row.years).toHaveLength(5)
  })
  it('gives no multiple where a usual year has almost nothing', () => {
    expect(provinceRow(area, [season(2020, 2), season(2021, 4), season(2022, 9)], 2022)!.times).toBeNull()
  })
  it('is empty for a year outside the record', () => expect(provinceRow(area, [season(2020, 2)], 1999)).toBeNull())
  const rows = [{ ...row, name: 'A', times: 2, toDate: 5, place: 1 }, { ...row, name: 'B', times: null, toDate: 90, place: 1 }, { ...row, name: 'C', times: 4, toDate: 7, place: 2 }] as Province[]
  it('sorts, with rows that cannot be compared last', () => {
    expect(inOrder(rows, 'times').map((r) => r.name)).toEqual(['C', 'A', 'B'])
    expect(inOrder(rows, 'toDate').map((r) => r.name)).toEqual(['B', 'C', 'A'])
    expect(inOrder(rows, 'name').map((r) => r.name)).toEqual(['A', 'B', 'C'])
  })
  it('says what it shows', () => {
    expect(provinceFinding(rows, 2026, '14 November')).toBe('In A, no year had as many detections by 14 November as 2026')
    expect(provinceFinding([rows[2]], 2026, '14 November')).toBe('1 of 1 provinces were above their usual count by 14 November 2026')
  })
})
