import { describe, expect, it } from 'vitest'
import { HIDDEN, INSIDE, type Instances } from '../record/frame'
import { toVec } from '../record/geo'
import { project, viewOf, type Lens, type Pose } from './camera'
import { describeFire, pickFire } from './pick'
import { covers, PICTURES } from './catalogue'
import { pictureFor } from './catalogue'

const grid = { box: [94, -12, 142, 7] as [number, number, number, number], steps_per_degree: [1300, 3400] as [number, number], platforms: ['Terra', 'Aqua', 'SNPP', 'N20', 'N21'] as never, frp: { min: 0.1, max: 10000 } }
const lens: Lens = { width: 1200, height: 800, fov: 35, offset: [0, 0] }
const pose: Pose = { lon: 114, lat: -2, dist: 0.05, bearing: 0, pitch: 0 }

/** lon, lat, minute, flags, day index, visibility */
type Row = [number, number, number, number, number, number]
function instances(rows: Row[]): Instances {
  const d: Instances = { n: rows.length, geo: new Uint16Array(rows.length * 4), obs: new Uint8Array(rows.length * 4), foot: new Uint8Array(rows.length * 4), last: Math.max(...rows.map((r) => r[4])) }
  rows.forEach(([lon, lat, minute, flags, day, seen], i) => {
    d.geo.set([Math.floor((lon - 94) * 1300), Math.floor((lat + 12) * 3400), minute * 30, 0], i * 4)
    d.obs.set([100, 2, flags, day], i * 4)
    d.foot.set([16, 15, 0, seen], i * 4)
  })
  return d
}
const at = (lon: number, lat: number, p = pose) => project(viewOf(p, lens), toVec(lon, lat))!

describe('picking a detection', () => {
  const d = instances([[114, -2, 300, 3, 0, INSIDE], [114.2, -2.1, 700, 1 | 8, 0, INSIDE], [114.4, -2, 300, 0, 0, HIDDEN]])
  const pick = (x: number, y: number, until: number | null) => pickFire(d, grid, viewOf(pose, lens), pose, x, y, until)
  it('returns the nearest visible one with its attributes', () => {
    const [x, y] = at(114, -2), hit = pick(x + 3, y - 2, null)!
    expect(hit.index).toBe(0)
    expect(hit.platform).toBe('N20')
    expect(hit.lon).toBeCloseTo(114, 2)
    expect(hit.lat).toBeCloseTo(-2, 2)
    expect(hit.minute).toBe(300)
    expect(hit.night).toBe(false)
    expect(hit.scanKm).toBeCloseTo(0.4, 2)
    expect(hit.exact).toBe(false)
  })
  it('ignores empty ground, filtered detections and the sky', () => {
    const [x, y] = at(114.6, -2.3), [hx, hy] = at(114.4, -2)
    expect(pick(x, y, null)).toBeNull()
    expect(pick(hx, hy, null)).toBeNull()
    const far: Pose = { ...pose, dist: 6 }
    expect(pickFire(d, grid, viewOf(far, lens), far, 2, 2, null)).toBeNull()
  })
  it('hides what has not been seen yet at the chosen minute', () => {
    const [x, y] = at(114.2, -2.1)
    expect(pick(x, y, 600)).toBeNull()
    expect(pick(x, y, 701)?.index).toBe(1)
  })
  it('keeps earlier days visible whatever the minute', () => {
    const two = instances([[114, -2, 900, 3, 0, INSIDE], [114.3, -2.2, 100, 3, 1, INSIDE]]), [x, y] = at(114, -2)
    expect(pickFire(two, grid, viewOf(pose, lens), pose, x, y, 200)?.index).toBe(0)
  })
  it('reads flags', () => {
    const h = describeFire(d, grid, 1)
    expect([h.platform, h.night, h.type]).toEqual(['Aqua', true, 0])
  })
})

describe('daily pictures', () => {
  it('prefers a satellite without gaps and falls back to Terra and Aqua', () => {
    expect(pictureFor('2026-10-07', 'auto')?.name).toBe('NOAA-20 VIIRS')
    expect(pictureFor('2016-09-01', 'auto')?.name).toBe('Suomi NPP VIIRS')
    expect(pictureFor('2015-10-14', 'auto')?.name).toBe('Terra MODIS + Aqua MODIS')
    expect(pictureFor('2015-10-14', 'auto')?.source.keyBlack).toBe(true)
    expect(pictureFor('2001-09-01', 'auto')?.name).toBe('Terra MODIS')
  })
  it('never substitutes a layer the visitor chose', () => {
    expect(pictureFor('2015-01-01', 'VIIRS_N20')).toBeNull()
    expect(pictureFor('2026-12-05', 'MODIS_Terra')).toBeNull()
    expect(pictureFor('2026-12-01', 'MODIS_Terra')?.name).toBe('Terra MODIS')
  })
  it('knows the first and last day of every layer', () => {
    for (const l of PICTURES) { expect(covers(l, l.from)).toBe(true); if (l.to) expect(covers(l, l.to)).toBe(true) }
  })
})
