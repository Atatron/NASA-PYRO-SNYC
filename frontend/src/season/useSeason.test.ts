import { describe, expect, it } from 'vitest'
import { addDays, diffDays } from '../util'
import { seasonBase } from './useSeason'

// ten detections a day; no record in 2010, none after 14 November 2020
const start = '2010-01-01', values = Float32Array.from({ length: diffDays(start, '2020-12-31') + 1 }, (_, i) => { const d = addDays(start, i); return d < '2011-01-01' || d > '2020-11-14' ? NaN : 10 })

describe('the year a page is about', () => {
  it('is the last one of the record, up to its last known day', () => {
    expect(seasonBase(start, values, null)).toMatchObject({ last: '2020-11-14', latest: 2020, year: 2020, asOf: '2020-11-14' })
  })
  it('leaves out years without any record', () => expect(seasonBase(start, values, null).all[0].year).toBe(2011))
  it('is a whole year when an earlier one is chosen', () => {
    const b = seasonBase(start, values, 2015)
    expect(b).toMatchObject({ year: 2015, asOf: '2015-12-31' })
    expect(b.place!.focus.toDate).toBe(3650)
  })
  it('falls back to the last year for a year outside the record', () => expect(seasonBase(start, values, 1990).year).toBe(2020))
})
