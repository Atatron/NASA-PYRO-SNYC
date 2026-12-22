import { gunzipSync } from 'node:zlib'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { cellWindow, insQS } from '../insights'
import { filterParams, useApp } from '../state'
import { answersTo, packedArea, type Finished } from './answers'

vi.mock('./client', () => ({ loadAnswers: vi.fn(), loadHistory: vi.fn(), loadCounts: vi.fn(), loadManifest: vi.fn(), loadDaily: vi.fn(), loadOutlines: vi.fn() }))

const f: Finished = { path: '/api/history', params: { start: '2000-11-01', end: '2026-11-14', platforms: 'Terra,Aqua', aoi: 'region:sumatra' }, answer: 1 }

describe('finished answers', () => {
  it('belong to the same question, however its lists are ordered and whatever revision it names', () => {
    expect(answersTo(f, '/api/history?aoi=region%3Asumatra&start=2000-11-01&end=2026-11-14&platforms=Aqua%2CTerra&_rev=3')).toBe(true)
  })
  it.each([
    ['another path', '/api/weeks?start=2000-11-01&end=2026-11-14&platforms=Terra,Aqua&aoi=region:sumatra'],
    ['another value', '/api/history?start=2000-11-01&end=2026-11-13&platforms=Terra,Aqua&aoi=region:sumatra'],
    ['a satellite less', '/api/history?start=2000-11-01&end=2026-11-14&platforms=Terra&aoi=region:sumatra'],
    ['a parameter more', '/api/history?start=2000-11-01&end=2026-11-14&platforms=Terra,Aqua&aoi=region:sumatra&grid=0.1'],
    ['a parameter less', '/api/history?start=2000-11-01&end=2026-11-14&platforms=Terra,Aqua'],
  ])('do not belong to a question with %s', (_, url) => expect(answersTo(f, url)).toBe(false))

  it('exist for packed areas and for some paths only', () => {
    const areas = { sumatra: 1 }
    expect(packedArea('/api/history?aoi=region:sumatra', areas)).toBe('sumatra')
    expect(packedArea('/api/history?aoi=region:java', areas)).toBeNull()
    expect(packedArea('/api/history?aoi=custom:12', areas)).toBeNull()
    expect(packedArea('/api/weeks?aoi=region:sumatra', areas)).toBeNull()
    expect(packedArea(null, areas)).toBeNull()
    expect(packedArea('/api/history?aoi=region:sumatra', undefined)).toBeNull()
  })
})

const packed = 'public/record/answers/indonesia.bin'
describe.skipIf(!existsSync(packed))('the shipped answers', () => {
  const read = (file: string, area: string) => JSON.parse(gunzipSync(readFileSync(`public/record/${file}/${area}.bin`)).toString()) as Finished[]
  const end = '2026-11-14', start = '2026-01-01'

  it.each([['indonesia', 0.25], ['prov-id-kt', 0.1]] as const)('are found for what the pages of %s ask first', (area, grid) => {
    const s = { ...useApp.getState(), aoi: `region:${area}` }, all = [...read('answers', area), ...read('history', area), ...read('counts', area)]
    const [a, b] = cellWindow(end, 30), rule = new URLSearchParams(filterParams({ ...s, start, end }))
    for (const [k, v] of Object.entries({ series: 'FUSED', metric: 'detections', mode: s.elevatedMode, percentile: s.percentile, min_days: s.minDays, min_activity: s.minActivity })) rule.set(k, String(v))
    const asked = [`/api/insights/recurrence?${insQS(s, 'FUSED', start, end, { grid, chronic_share: 0.4 })}`, `/api/insights/anomaly_cells?${insQS(s, 'FUSED', a, b, { grid })}`,
      `/api/elevated?${rule}`, `/api/history?${filterParams({ ...s, start: '2000-11-01', end })}`, `/api/daily?${filterParams({ ...s, start, end })}&fused=true`]
    for (const url of asked) expect(all.filter((x) => answersTo(x, url)), url).toHaveLength(1)
  })
})
