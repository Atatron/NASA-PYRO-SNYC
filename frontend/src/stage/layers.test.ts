import { describe, expect, it } from 'vitest'
import { distanceKm, length, toLonLat } from '../record/geo'
import { ORBITS, craftAt, craftFrame, type Pass } from '../record/orbit'
import { fillGaps } from './imagery'
import { circleRing, segmentsOf } from './lines'
import { decodeStars, siderealAngle } from './stars'
import { craftPosition, scanPoint } from './swath'

const pass: Pass = { t: 300, lon: 110, ascending: true }

describe('layer geometry', () => {
  it('cuts rings into segments', () => {
    expect([...segmentsOf([[0, 0, 1, 0, 1, 1, 0, 0], [5, 5]])]).toEqual([0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 0, 0])
  })
  it('draws circles with the right radius', () => {
    const r = circleRing(114, -2, 50)
    for (let i = 0; i < r.length; i += 20) expect(distanceKm(114, -2, r[i], r[i + 1])).toBeCloseTo(50, 3)
  })
  it('places the spacecraft at its altitude above the equator crossing', () => {
    const p = craftPosition('N20', craftAt([pass], ORBITS.N20, 300)!), [lon, lat] = toLonLat(p)
    expect(length(p)).toBeCloseTo(1 + 829 / 6371.0088, 9)
    expect(lon).toBeCloseTo(110, 6)
    expect(lat).toBeCloseTo(0, 6)
  })
  it('spans about 3,060 km with VIIRS and 2,330 km with MODIS', () => {
    const width = (p: 'N20' | 'Terra') => { const f = craftFrame(pass, ORBITS[p], 300); return distanceKm(...toLonLat(scanPoint(p, f, -1)), ...toLonLat(scanPoint(p, f, 1))) }
    expect(width('N20')).toBeGreaterThan(3000)
    expect(width('N20')).toBeLessThan(3120)
    expect(width('Terra')).toBeGreaterThan(2280)
    expect(width('Terra')).toBeLessThan(2380)
  })
  it('moves smoothly from one overpass to the next', () => {
    // two real neighbours: 101.5 minutes later the track lies 25.37 degrees further west
    const next: Pass = { t: 401.5, lon: 110 - 25.375, ascending: true }, night: Pass = { t: 300 + 101.5 * 6.5, lon: 110 - 25.375 * 6.5 + 180, ascending: false }
    const list = [pass, next, night]
    let last = craftAt(list, ORBITS.N20, 290)!
    for (let t = 290.5; t < 960; t += 0.5) {
      const f = craftAt(list, ORBITS.N20, t)!, step = distanceKm(...toLonLat(last.down), ...toLonLat(f.down))
      expect(step).toBeGreaterThan(150) // about 390 km per minute over ground
      expect(step).toBeLessThan(245)
      last = f
    }
    expect(toLonLat(craftAt(list, ORBITS.N20, 401.5)!.down)[0]).toBeCloseTo(84.625, 6)
  })
  it('fills black gaps of one satellite with the next', () => {
    const a = new Uint8ClampedArray([0, 0, 0, 255, 90, 90, 90, 255]), b = new Uint8ClampedArray([10, 20, 30, 255, 1, 2, 3, 255])
    fillGaps(a, b)
    expect([...a]).toEqual([10, 20, 30, 255, 90, 90, 90, 255])
  })
  it('decodes the star table and turns the sky with the Earth', () => {
    const raw = new Uint8Array(12), v = new DataView(raw.buffer)
    v.setUint16(0, 16384, true) // 90 degrees
    v.setInt16(4, 32767, true) // the pole, first star
    raw[8] = 50; raw[10] = 50
    const s = decodeStars(raw)
    expect(s.n).toBe(2)
    expect(s.dir[2]).toBeCloseTo(1, 6)
    expect(s.mag[0]).toBeCloseTo(0, 6)
    expect(siderealAngle(Date.UTC(2000, 0, 1, 12))).toBeCloseTo(280.46, 1)
  })
})
