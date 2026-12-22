import { describe, expect, it } from 'vitest'
import { addDays, diffDays } from '../util'
import { busiest, extremes, monthSums, pair, pairSays } from './spans'

const START = '2019-12-30'
const make = (end: string, f: (d: string) => number) => Float32Array.from({ length: diffDays(START, end) + 1 }, (_, i) => f(addDays(START, i)))

describe('monthly sums', () => {
  it('covers every month the record touches and counts known days', () => {
    const m = monthSums(START, make('2020-02-10', (d) => (d === '2020-01-05' ? NaN : 2)))
    expect(m.map((x) => [x.label, x.total, x.known, x.days])).toEqual([['2019-12', 4, 2, 31], ['2020-01', 60, 30, 31], ['2020-02', 20, 10, 29]])
  })
})

describe('the busiest days, weeks and months', () => {
  const v = make('2020-03-31', (d) => (d === '2020-02-29' ? 50 : d.startsWith('2020-01') ? 3 : d === '2020-03-02' ? NaN : 1)), b = busiest(START, v, 2)
  it('ranks days', () => expect(b.days[0]).toMatchObject({ start: '2020-02-29', total: 50 }))
  it('sums ISO weeks from Monday and says how many days are known', () => {
    expect(b.weeks[0]).toMatchObject({ start: '2020-02-24', end: '2020-03-01', total: 56, known: 7, days: 7 })
    expect(busiest(START, v, 99).weeks.find((w) => w.start === '2020-03-02')).toMatchObject({ known: 6, days: 7 })
  })
  it('ranks months', () => expect(b.months.map((m) => m.start)).toEqual(['2020-01-01', '2020-02-01']))
  it('leaves out spans without a detection', () => expect(busiest(START, make('2020-01-31', () => 0), 5)).toEqual({ days: [], weeks: [], months: [] }))
})

describe('two years on the same dates', () => {
  const v = make('2022-06-30', (d) => (d.startsWith('2020') ? 1 : d.startsWith('2021') ? (d === '2021-03-01' ? NaN : 4) : 2))
  it('counts only dates that both years have', () => {
    const p = pair(START, v, 2021, 2020)
    expect(p.total).toEqual({ a: 4 * 364, b: 364, days: 364 }) // without 29 February and 1 March
    expect(p.months[2]).toEqual({ a: 120, b: 30, days: 30 })
  })
  it('stops where the shorter year stops', () => expect(pair(START, v, 2022, 2021).total).toEqual({ a: 360, b: 720, days: 180 }))
  it('keeps every day for the drawing', () => { const p = pair(START, v, 2021, 2020); expect(p.a[0]).toBe(4); expect(p.b[59]).toBe(1); expect(p.a[59]).toBeNaN() })
})

describe('the sentence between two years', () => {
  it('says how many times', () => expect(pairSays(150, 10)).toBe('had 15 times the'))
  it('keeps one decimal below ten', () => expect(pairSays(53, 10)).toBe('had 5.3 times the'))
  it('uses percent near one', () => { expect(pairSays(130, 100)).toBe('had 30% more'); expect(pairSays(70, 100)).toBe('had 30% fewer') })
  it('says about as many', () => expect(pairSays(102, 100)).toBe('had about as many'))
  it('turns small shares round', () => expect(pairSays(10, 150)).toBe('had 7% of the'))
  it('knows zero', () => { expect(pairSays(5, 0)).toBe('had 5, and there were none of the'); expect(pairSays(0, 5)).toBe('had none of the') })
})

describe('the busiest and the quietest year', () => {
  it('compares complete years only', () => expect(extremes([{ year: 2001, total: 1, complete: false }, { year: 2002, total: 5, complete: true }, { year: 2003, total: 90, complete: true }, { year: 2004, total: 9, complete: true }])).toEqual({ most: 2003, least: 2002 }))
  it('needs two', () => expect(extremes([{ year: 2002, total: 5, complete: true }])).toBeNull())
})
