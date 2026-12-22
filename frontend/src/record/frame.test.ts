import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { columnsFromRows } from './client'
import { decodeDaily, decodeDay, decodePasses, frpMW, gunzip, passesOn, platformOf, readMonthIndex, type Manifest } from './format'
import { EMPTY, GEOMETRY_KNOWN, INSIDE, applyFilters, areaTest, gridCells, joinDays, toInstances, type QualityFilter } from './frame'
import { PLATFORMS, type Platform } from './orbit'

const file = (p: string) => new Uint8Array(readFileSync(new URL(`../../public/record/${p}`, import.meta.url)))
const manifest = JSON.parse(readFileSync(new URL('../../public/record/manifest.json', import.meta.url), 'utf8')) as Manifest
const defaults: QualityFilter = { platforms: [...PLATFORMS], modisMinConf: 30, viirsConf: ['nominal', 'high'], types: ['0', 'unknown'], daynight: ['D', 'N'] }

async function day(date: string, withPasses = true) {
  const f = file(`months/${date.slice(0, 7)}.bin`), d = readMonthIndex(f).days[Number(date.slice(8)) - 1]
  const cols = decodeDay(await gunzip(f.slice(d.from, d.to)), d.n, manifest.columns)
  const table = decodePasses(await gunzip(file(`passes/${date.slice(0, 4)}.bin`)), PLATFORMS)
  const n = Math.round((Date.parse(date) - Date.UTC(table.epoch, 0, 1)) / 86400000)
  const passes = Object.fromEntries(PLATFORMS.map((p) => [p, withPasses ? passesOn(table, p, n) : []]))
  return { cols, passes, inst: toInstances(cols, manifest, passes) }
}
async function totals(region: string, date: string) {
  const t = decodeDaily(await gunzip(file(`daily/${region}.bin`)), manifest.platforms)
  const i = Math.round((Date.parse(date) - Date.parse(manifest.start)) / 86400000)
  return Object.fromEntries(manifest.platforms.map((p) => [p, t.detections[p][i]])) as Record<Platform, number>
}

describe('static record', () => {
  it.each(['2002-08-19', '2015-10-14', '2023-09-15', '2026-10-07'])('counts the same detections as the backend on %s', async (date) => {
    const { inst } = await day(date)
    for (const [bit, region] of manifest.groups.entries()) {
      expect(applyFilters(inst, manifest, defaults, { kind: 'group', bit }).inside).toEqual(await totals(region, date))
    }
    const k = manifest.provinces.indexOf('prov-id-kt')
    expect(applyFilters(inst, manifest, defaults, { kind: 'province', index: k + 1 }).inside).toEqual(await totals('prov-id-kt', date))
  })

  it('explains nearly every detection with a real overpass, within the minute that FIRMS reports', async () => {
    for (const date of ['2005-08-10', '2015-10-14', '2023-09-15', '2026-10-07']) {
      const { cols, inst } = await day(date)
      let known = 0
      const gap: number[] = []
      for (let i = 0; i < inst.n; i++) {
        if (!(inst.obs[i * 4 + 2] & GEOMETRY_KNOWN)) continue
        known++
        gap.push(Math.abs(inst.geo[i * 4 + 2] / 30 - (cols.minute[i] + 0.5)))
      }
      gap.sort((a, b) => a - b)
      expect(known / inst.n).toBeGreaterThan(0.98)
      expect(gap[Math.floor(gap.length * 0.5)]).toBeLessThan(6)
    }
  })

  it('keeps detections without a matching overpass at their FIRMS minute', async () => {
    const { cols, inst } = await day('2023-09-15', false)
    expect(inst.obs[2] & GEOMETRY_KNOWN).toBe(0)
    expect(inst.geo[2] / 30).toBeCloseTo(cols.minute[0] + 0.5, 1)
  })

  it('sums grid cells to the frame total and joins days in order', async () => {
    const a = (await day('2023-09-14')).inst, b = (await day('2023-09-15')).inst
    const j = joinDays([a, b])
    expect(j.n).toBe(a.n + b.n)
    const c = applyFilters(j, manifest, defaults, { kind: 'group', bit: 2 })
    const cells = gridCells(j, manifest, 0.1)
    const sum = cells.reduce((s, x) => s + x.by.reduce((p, q) => p + q, 0), 0)
    expect(sum).toBe(Object.values(c.inside).reduce((p, q) => p + q, 0))
    expect(c.lastDay).toEqual(await totals('kalimantan', '2023-09-15'))
  })

  it('keeps an empty last day as the last day', async () => {
    const a = (await day('2023-09-14')).inst, j = joinDays([a, EMPTY])
    expect(j.last).toBe(1)
    const c = applyFilters(j, manifest, defaults, null)
    expect(Object.values(c.inside).some((n) => n > 0)).toBe(true)
    expect(Object.values(c.lastDay)).toEqual([0, 0, 0, 0, 0])
  })

  it('adds up the weights of a cell', async () => {
    const a = (await day('2023-09-15')).inst
    applyFilters(a, manifest, defaults, { kind: 'group', bit: 0 })
    const weights = [0, 1, 0.5, 0.25, 0.125], cells = gridCells(a, manifest, 0.25, (p, d) => weights[p] * (d === 0 ? 1 : NaN))
    for (const c of cells) expect(c.value).toBeCloseTo(c.by.reduce((s, n, p) => s + n * weights[p], 0), 9)
  })
})

describe('areas', () => {
  it('selects by circle distance and by polygon with a hole', () => {
    const circle = areaTest({ kind: 'circle', lon: 113, lat: -2, km: 100 })
    expect(circle(113.5, -2, 0)).toBe(true)
    expect(circle(114.5, -2, 0)).toBe(false)
    const ring = (r: number): [number, number][] => [[-r, -r], [r, -r], [r, r], [-r, r]]
    const poly = areaTest({ kind: 'polygon', rings: [ring(2), ring(1)], bbox: [-2, -2, 2, 2] })
    expect(poly(1.5, 0, 0)).toBe(true)
    expect(poly(0, 0, 0)).toBe(false)
    expect(poly(3, 0, 0)).toBe(false)
  })
})

describe('API fallback', () => {
  it('packs API rows into the same codes', () => {
    const row = { lon: 113.51234, lat: -2.25, acq_hhmm: '0613', frp: 12.5, instrument: 'VIIRS', conf_cat: 'nominal', conf_raw: 'n', platform: 'N20', daynight: 'D', type_code: null }
    const c = columnsFromRows([row as never])
    expect([c.lon[0], c.lat[0], c.minute[0], c.conf[0]]).toEqual([Math.floor(19.51234 * 1300), Math.floor(9.75 * 3400), 373, 2])
    expect(platformOf(c.flags[0])).toBe(3)
    expect(frpMW(c.frp[0], manifest.frp)).toBeCloseTo(12.5, 0)
    const inst = toInstances(c, manifest, {})
    expect(applyFilters(inst, manifest, defaults, null).inside.N20).toBe(1)
    expect(inst.foot[3]).toBe(INSIDE)
  })
})
