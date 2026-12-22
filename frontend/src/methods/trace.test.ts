import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Inventory } from '../api'
import { decodeDaily, gunzip, type Manifest } from '../record/format'
import { diffDays } from '../util'
import { countsOf, holdings, leftOut, trace, traceTitle } from './trace'

const ORDER = ['Terra', 'Aqua', 'SNPP', 'N20', 'N21']
const read = (path: string) => readFileSync(new URL(`../../public/record/${path}`, import.meta.url))
const manifest = JSON.parse(read('manifest.json').toString()) as Manifest

describe('one day worked out', () => {
  it('multiplies, averages and leaves out satellites without a factor or a record', () => {
    const t = trace({ Terra: 500, Aqua: 100, SNPP: 900, N20: null }, { SNPP: 0.1, N20: 0.2 }, ORDER)
    expect(t.rows.map((r) => [r.key, r.factor, r.value])).toEqual([['Terra', null, null], ['Aqua', 1, 100], ['SNPP', 0.1, 90], ['N20', 0.2, null]])
    expect([t.total, t.used, t.mean]).toEqual([1500, 2, 95])
    expect(traceTitle(t)).toBe('How 1,500 detections become 95')
  })
  it('says when nothing can be harmonized', () => {
    expect(traceTitle(trace({ Terra: 40 }, {}, ORDER))).toBe('40 detections, and no harmonized number')
    expect(traceTitle(trace({ Aqua: 0 }, {}, ORDER))).toBe('No detections on this day')
    expect(traceTitle(trace({ Aqua: 1 }, { Aqua: 1 }, ORDER))).toBe('How 1 detection becomes 1')
  })
  it('gives the number that the packed record holds, on every day of the record', async () => {
    const d = decodeDaily(await gunzip(new Uint8Array(read('daily/indonesia.bin'))), manifest.platforms), factors = manifest.daily.indonesia.coefficients
    let worst = 0, days = 0
    for (let i = 0; i < d.days; i++) {
      const mean = trace(countsOf(d, manifest.platforms, i), factors, ORDER).mean
      expect(mean === null).toBe(Number.isNaN(d.fused[i]))
      if (mean !== null) { worst = Math.max(worst, Math.abs(mean - d.fused[i])); days++ }
    }
    expect(days).toBeGreaterThan(8800)
    expect(worst).toBeLessThan(0.05) // the packed ratios have six digits, the packed totals one
    expect(traceTitle(trace(countsOf(d, manifest.platforms, diffDays(manifest.start, '2026-10-07')), factors, ORDER))).toBe('How 35,950 detections become 1,607')
  })
})

describe('what the archive holds', () => {
  const p = (platform: string, stream: string, first_date: string, last_date: string, rows: number) => ({ platform, stream, first_date, last_date, rows }) as Inventory['products'][number]
  it('joins versions of one stream and keeps provisional months apart', () => {
    const h = holdings([p('Aqua', 'NRT', '2026-09-01', '2026-11-14', 5), p('Aqua', 'SP', '2023-01-01', '2026-08-31', 7), p('Aqua', 'SP', '2002-07-04', '2022-12-31', 20)], ORDER)
    expect(h).toEqual([{ platform: 'Aqua', rows: 32, parts: [{ stream: 'SP', provisional: false, first: '2002-07-04', last: '2026-08-31', rows: 27 }, { stream: 'NRT', provisional: true, first: '2026-09-01', last: '2026-11-14', rows: 5 }] }])
  })
  it('counts what the default filters remove', () => {
    expect(leftOut({ type_counts: [{ instrument: 'MODIS', type_code: 0, label: '', rows: 9 }, { instrument: 'MODIS', type_code: 2, label: '', rows: 4 }, { instrument: 'VIIRS', type_code: null, label: '', rows: 8 }], confidence_counts: [{ instrument: 'MODIS', category: 'low', rows: 3 }, { instrument: 'VIIRS', category: 'high', rows: 30 }] })).toEqual({ low: 3, other: 4 })
  })
})
