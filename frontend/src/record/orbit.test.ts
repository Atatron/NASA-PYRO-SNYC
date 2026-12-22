import { describe, expect, it } from 'vitest'
import { distanceKm, subsolarPoint, toLonLat, toVec } from './geo'
import { ORBITS, craftFrame, nearestPass, pixelSize, scanAngle, sighting, swathHalfAngle, type Pass } from './orbit'
import { add, scale } from './geo'

const at = (h: number, m: number, s = 0) => h * 60 + m + s / 60

describe('orbit geometry against NASA granule footprints', () => {
  // NOAA-21, 15 September 2023: equator crossing 05:13:15 UTC at 122.58°E, fitted from the granule catalogue
  const pass: Pass = { t: at(5, 13, 15), lon: 122.58, ascending: true }
  const edge = (t: number, side: 1 | -1) => {
    const f = craftFrame(pass, ORBITS.N21, t), h = swathHalfAngle(ORBITS.N21)
    return toLonLat(add(scale(f.down, Math.cos(h)), scale(f.side, side * Math.sin(h))))
  }
  it('puts the swath corners of VJ214IMG 05:06-05:12 within 60 km of the published polygon', () => {
    const published: [number, 1 | -1, number, number][] = [
      [at(5, 6), 1, -27.0968761, 113.4268112], [at(5, 6), -1, -22.5802994, 143.1468201],
      [at(5, 12), -1, -2.2256963, 136.9195251], [at(5, 12), 1, -6.3019185, 110.109024]]
    for (const [t, side, lat, lon] of published) {
      const [x, y] = edge(t, side)
      expect(distanceKm(x, y, lon, lat)).toBeLessThan(60)
    }
  })
  it('finds the moment the scan line crossed a point, and its distance from the track', () => {
    const f = craftFrame(pass, ORBITS.N21, at(5, 11))
    const g = add(scale(f.down, Math.cos(0.1)), scale(f.side, Math.sin(0.1)))
    const s = sighting(pass, ORBITS.N21, g, at(5, 12))
    expect(s.t).toBeCloseTo(at(5, 11), 3)
    expect(s.offset).toBeCloseTo(0.1, 5)
  })
  it('flies a descending pass southwards', () => {
    const p: Pass = { t: 100, lon: 110, ascending: false }
    const lat = (t: number) => toLonLat(craftFrame(p, ORBITS.Terra, t).down)[1]
    expect(lat(98)).toBeGreaterThan(0)
    expect(lat(100)).toBeCloseTo(0, 6)
    expect(lat(102)).toBeLessThan(0)
  })
})

describe('pixel size', () => {
  it('matches the published nadir and edge-of-scan sizes', () => {
    const m0 = pixelSize(ORBITS.Aqua, 0), m1 = pixelSize(ORBITS.Aqua, 55)
    expect(m0.scan).toBeCloseTo(1, 2)
    expect(m0.track).toBeCloseTo(1, 2)
    expect(m1.scan).toBeCloseTo(4.83, 1)
    expect(m1.track).toBeCloseTo(2.01, 1)
    const v0 = pixelSize(ORBITS.N20, 0), v1 = pixelSize(ORBITS.N20, 56.28)
    expect(v0.scan).toBeCloseTo(0.387, 2)
    expect(v0.track).toBeCloseTo(0.371, 2)
    expect(v1.scan).toBeGreaterThan(0.75)
    expect(v1.scan).toBeLessThan(0.86)
  })
  it('gives the known swath widths', () => {
    expect(2 * swathHalfAngle(ORBITS.Terra) * 6371).toBeCloseTo(2330, -2)
    expect(2 * swathHalfAngle(ORBITS.N20) * 6371).toBeCloseTo(3060, -2)
    expect(scanAngle(ORBITS.Terra, swathHalfAngle(ORBITS.Terra))).toBeCloseTo(55, 6)
  })
})

describe('sun and vectors', () => {
  it('places the sun over the tropic at the June solstice and near the equator at the equinox', () => {
    expect(subsolarPoint(Date.UTC(2026, 5, 21, 12))[1]).toBeCloseTo(23.44, 1)
    expect(Math.abs(subsolarPoint(Date.UTC(2026, 8, 23, 0))[1])).toBeLessThan(0.2)
  })
  it('puts solar noon near 180° minus 15° per hour, within the equation of time', () => {
    const [lon] = subsolarPoint(Date.UTC(2026, 9, 7, 6))
    expect(Math.abs(lon - (90 - 3))).toBeLessThan(0.3) // the sun runs 12 minutes early in early October
  })
  it('round-trips longitude and latitude', () => {
    const [lon, lat] = toLonLat(toVec(113.5, -2.25))
    expect(lon).toBeCloseTo(113.5, 9)
    expect(lat).toBeCloseTo(-2.25, 9)
  })
  it('picks the closest pass', () => {
    const p = [{ t: 100, lon: 1, ascending: true }, { t: 200, lon: 2, ascending: true }]
    expect(nearestPass(p, 160)?.lon).toBe(2)
    expect(nearestPass([], 160)).toBeNull()
  })
})
