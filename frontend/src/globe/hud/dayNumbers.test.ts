import { describe, expect, it } from 'vitest'
import { HIDDEN, INSIDE, OUTSIDE, type Instances } from '../../record/frame'
import { dayNumbers } from './dayNumbers'

const GRID = { box: [94, -12, 142, 7] as [number, number, number, number], steps_per_degree: [1300, 3400] as [number, number], platforms: ['Terra', 'Aqua', 'SNPP', 'N20', 'N21'] as const, frp: { min: 0.1, max: 7000 } }
interface Row { p: number; lon: number; lat: number; code: number; night?: boolean; seen?: number }
function instances(rows: Row[]): Instances {
  const d: Instances = { n: rows.length, geo: new Uint16Array(rows.length * 4), obs: new Uint8Array(rows.length * 4), foot: new Uint8Array(rows.length * 4), last: 0 }
  rows.forEach((r, i) => {
    d.geo.set([Math.floor((r.lon - 94) * 1300), Math.floor((r.lat + 12) * 3400), 0, 0], i * 4)
    d.obs.set([r.code, 50, r.p | (r.night ? 8 : 0), 0], i * 4)
    d.foot[i * 4 + 3] = r.seen ?? INSIDE
  })
  return d
}
const grid = GRID as unknown as Parameters<typeof dayNumbers>[1]

describe('dayNumbers', () => {
  const d = instances([
    { p: 1, lon: 110.05, lat: -2.05, code: 200 }, { p: 1, lon: 110.06, lat: -2.06, code: 90, night: true }, // one cell, two pixels
    { p: 3, lon: 110.05, lat: -2.05, code: 150 }, { p: 3, lon: 120.05, lat: -3.05, code: 180, night: true },
    { p: 3, lon: 121, lat: -3, code: 250, seen: OUTSIDE }, { p: 4, lon: 122, lat: -3, code: 250, seen: HIDDEN },
  ])
  const r = dayNumbers(d, grid)
  it('counts detections, cells and night passes inside the area only', () => {
    expect(r.each.map((e) => [e.platform, e.n, e.cells, e.night])).toEqual([['Terra', 0, 0, 0], ['Aqua', 2, 1, 1], ['SNPP', 0, 0, 0], ['N20', 2, 2, 1], ['N21', 0, 0, 0]])
  })
  it('counts a cell once, however many satellites saw fire in it', () => expect([r.cells, r.single]).toEqual([2, 1]))
  it('lists the strongest fires as separate places, strongest first', () => expect(r.strongest).toEqual([0, 3]))
  it('keeps the strongest detection of each satellite', () => expect(r.each[1].strongest).toBe(0))
  it('has nothing to say about an empty day', () => expect(dayNumbers(instances([]), grid)).toMatchObject({ cells: 0, single: 0, strongest: [] }))
})
