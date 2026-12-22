import { describe, expect, it } from 'vitest'
import type { Daily } from '../api'
import { dateTicks, onSharedDays, shares, sideFinding, sides, steps } from './side'

const N = NaN, names = { Aqua: 'Aqua', Terra: 'Terra', N20: 'NOAA-20', MODIS: 'MODIS' }
const side = (each: Record<string, number[]>, from = 0, to = 3) => sides(Object.entries(each).map(([key, values]) => ({ key, values })), names, from, to)

describe('counts of single satellites', () => {
  it('cuts the chosen days out and keeps days without a record apart from zero', () => {
    const [a] = side({ Aqua: [9, 1, 0, N, 5] }, 1, 4)
    expect([a.sum, a.days, a.peak, a.first, a.last]).toEqual([6, 3, 5, 0, 3])
    expect([...a.values].map((v) => (Number.isNaN(v) ? null : v))).toEqual([1, 0, null, 5])
    expect(side({ Aqua: [1] }, 3, 5)[0].days).toBe(0)
  })
  it('compares two satellites on shared days only', () => {
    const [a, b] = side({ N20: [N, 70, 80, 10], Aqua: [5, 10, 10, N] })
    expect(onSharedDays(a, b)).toEqual({ ratio: 7.5, days: 2 })
  })
  it('says which one counts most, against Aqua where it can', () => {
    expect(sideFinding(side({ Terra: [1, 1, 1, 1], Aqua: [10, 10, 10, 10], N20: [72, 72, 72, 72] }))).toBe('NOAA-20 counted 7.2 times what Aqua did')
    expect(sideFinding(side({ Terra: [4, 4, 4, 4], Aqua: [10, 10, 10, 10] }))).toBe('Aqua counted more than any other satellite')
    expect(sideFinding(side({ Terra: [10, 10, 10, 10], Aqua: [10, 10, 10, 10] }))).toBe('Terra and Aqua counted about the same')
    expect(sideFinding(side({ Terra: [1, 1, 1, 1], Aqua: [N, N, N, N] }))).toBe('Only Terra has a record of these days')
    expect(sideFinding(side({ Terra: [N, N, N, N] }))).toBe('No satellite has a record of these days')
    expect(sideFinding(side({ Terra: [0, 0, 0, 0], Aqua: [0, 0, 0, 0] }))).toBe('No satellite counted a fire on these days')
    expect(sideFinding(side({ N20: [3, 0, 0, 0], Aqua: [0, 0, 0, 0] }))).toBe('NOAA-20 counted fires on these days, Aqua none')
  })
  it('averages steps over known days', () => {
    expect([...steps([1, 3, N, 5, N, N], 2)]).toEqual([2, 5, N])
  })
})

describe('dates under an axis', () => {
  it('writes days, months or years', () => {
    expect(dateTicks('2026-10-01', '2026-10-07', 10).map((t) => t.label)).toEqual(['1 Oct', '2 Oct', '3 Oct', '4 Oct', '5 Oct', '6 Oct', '7 Oct'])
    expect(dateTicks('2026-01-01', '2026-11-14', 12).map((t) => t.label)).toEqual(['2026', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'])
    expect(dateTicks('2000-11-01', '2026-11-14', 8).map((t) => t.label)).toEqual(['2005', '2010', '2015', '2020', '2025'])
    expect(dateTicks('2000-11-01', '2026-11-14', 30)[0]).toEqual({ at: 61, label: '2001' })
  })
})

describe('share of the cells with fire', () => {
  it('divides by the cells that any sensor found', () => {
    const s = (cells: number[], detections: number[], night: number[]) => ({ cells, detections, night }), d = { series: { MODIS: s([1, 1], [2, 2], [1, 0]), VIIRS_N20: s([2, 1], [5, 5], [5, 0]), UNION: s([2, 2], [0, 0], [0, 0]), FUSED: s([0, 0], [1, 1], [0, 0]) } } as unknown as Daily
    const r = shares(d, names)
    expect([r.union, r.sum]).toEqual([4, 5])
    expect(r.each.map((e) => [e.key, e.share, e.night])).toEqual([['MODIS', 0.5, 0.25], ['VIIRS_N20', 0.75, 0.5]])
  })
})
