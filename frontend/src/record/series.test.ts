import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeDaily, gunzip, type Manifest } from './format'
import { dailySeries, dayAt, dayOfYear, quantile, sliceDays, yearRows, yearTotal } from './series'
import { diffDays } from '../util'

const read = (p: string) => readFileSync(new URL(`../../public/record/${p}`, import.meta.url))
const m = JSON.parse(read('manifest.json').toString()) as Manifest
const totals = async (region: string) => decodeDaily(await gunzip(new Uint8Array(read(`daily/${region}.bin`))), m.platforms)
const at = (date: string) => diffDays(m.start, date)

describe('daily series', () => {
  it('adds Terra and Aqua for MODIS and keeps the harmonized index', async () => {
    const d = await totals('indonesia')
    expect(dailySeries(d, m.platforms, 'MODIS')[at('2023-09-15')]).toBe(140 + 224)
    expect(dailySeries(d, m.platforms, 'VIIRS_N20')[at('2023-09-15')]).toBe(1649)
    expect(dailySeries(d, m.platforms, 'FUSED')[at('2023-09-15')]).toBeCloseTo(223.24, 1)
  })

  it('tells unknown from zero', async () => {
    const d = await totals('indonesia'), n20 = dailySeries(d, m.platforms, 'VIIRS_N20')
    expect(n20[at('2010-09-01')]).toBeNaN() // before NOAA-20 was launched
    const modis = dailySeries(d, m.platforms, 'MODIS')
    expect(modis[at('2001-09-01')]).toBeGreaterThan(0) // Terra alone, before Aqua
    expect(dailySeries(d, m.platforms, 'FUSED')[at('2001-09-01')]).toBeNaN() // no Aqua, no common scale
  })

  it('cuts out a range and marks days outside the record as unknown', async () => {
    const v = dailySeries(await totals('indonesia'), m.platforms, 'MODIS'), cut = sliceDays(v, m.start, '2026-11-10', '2026-11-20')
    expect(cut.length).toBe(11)
    expect(cut[4]).toBe(v[at('2026-11-14')])
    expect(cut[5]).toBeNaN()
  })

  it('lays out years and finds dates again', () => {
    const rows = yearRows(m)
    expect(rows[0]).toEqual({ year: 2000, first: -305, days: 366 })
    expect(rows).toHaveLength(27)
    expect(dayAt(m.start, rows[4].first + dayOfYear('2004-02-29'))).toBe('2004-02-29')
  })

  it('ignores unknown days in quantiles and totals', () => {
    const v = [NaN, 1, 2, 3, NaN, 4]
    expect(quantile(v, 0.5)).toBe(3)
    expect(quantile([NaN], 0.5)).toBe(0)
    expect(yearTotal(v, { year: 1, first: -1, days: 5 })).toEqual({ total: 6, known: 3 })
  })
})
