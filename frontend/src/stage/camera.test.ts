import { describe, expect, it } from 'vitest'
import { distanceKm, toVec } from '../record/geo'
import { degreesPerPixel, distanceToFit, dragGround, flight, groundAt, isVisible, project, viewOf, zoomAt, type Lens, type Pose } from './camera'

const lens: Lens = { width: 1440, height: 900, fov: 35, offset: [0, 0] }
const borneo: Pose = { lon: 114, lat: -1, dist: 0.4, bearing: 0, pitch: 0 }
const poses: Pose[] = [borneo, { ...borneo, bearing: 40, pitch: 55 }, { ...borneo, dist: 0.003, pitch: 30 }, { lon: -178, lat: 60, dist: 2.4, bearing: -120, pitch: 20 }]

describe('globe camera', () => {
  it('puts the target in the middle of the screen, or at the offset', () => {
    for (const p of poses) {
      const [x, y] = project(viewOf(p, lens), toVec(p.lon, p.lat))!
      expect(x).toBeCloseTo(720, 4)
      expect(y).toBeCloseTo(450, 4)
    }
    const [x, y] = project(viewOf(borneo, { ...lens, offset: [0.2, -0.1] }), toVec(114, -1))!
    expect(x).toBeCloseTo(720 + 144, 4)
    expect(y).toBeCloseTo(450 + 45, 4)
  })
  it('finds the ground point under a pixel again', () => {
    for (const p of poses) {
      const v = viewOf(p, { ...lens, offset: [0.15, 0.1] }), g = groundAt(v, 800, 500)!
      const [x, y] = project(v, toVec(...g))!
      expect(x).toBeCloseTo(800, 3)
      expect(y).toBeCloseTo(500, 3)
    }
    expect(groundAt(viewOf({ ...borneo, dist: 5 }, lens), 5, 5)).toBeNull()
  })
  it('has north up and east right without a bearing', () => {
    const v = viewOf(borneo, lens), [x, y] = project(v, toVec(115, 0))!
    expect(x).toBeGreaterThan(720)
    expect(y).toBeLessThan(450)
  })
  it('hides points behind the horizon', () => {
    const v = viewOf(borneo, lens)
    expect(isVisible(v, toVec(114, -1))).toBe(true)
    expect(isVisible(v, toVec(-66, 1))).toBe(false)
  })
  it('zooms around the cursor', () => {
    const p = { ...borneo, bearing: 20, pitch: 35 }, before = groundAt(viewOf(p, lens), 1000, 600)!
    const after = groundAt(viewOf(zoomAt(p, lens, 0.6, 1000, 600), lens), 1000, 600)!
    expect(distanceKm(...before, ...after)).toBeLessThan(3)
  })
  it('drags the ground with the pointer, also across the date line', () => {
    const p = dragGround({ ...borneo, lon: 179 }, [179.5, 0], [-179.5, 0])
    expect(p.lon).toBeCloseTo(178, 6)
  })
  it('fits a region into the screen', () => {
    const box = [108.8, -4.2, 119, 4.4], p = { ...borneo, lon: 113.9, lat: 0.1, dist: distanceToFit(box, lens) }, v = viewOf(p, lens)
    const top = project(v, toVec(113.9, 4.4))!, left = project(v, toVec(108.8, 0.1))!
    expect(top[1]).toBeGreaterThan(20)
    expect(top[1]).toBeLessThan(200)
    expect(left[0]).toBeGreaterThan(20)
  })
  it('measures pixels in degrees', () => {
    const v = viewOf(borneo, lens), a = groundAt(v, 720, 450)!, b = groundAt(v, 721, 450)!
    expect(degreesPerPixel(borneo, lens)).toBeCloseTo(b[0] - a[0], 4)
  })
  it('flies from start to end and rises on long ways', () => {
    const to: Pose = { lon: 30, lat: 40, dist: 0.3, bearing: 90, pitch: 40 }, f = flight(borneo, to)
    const [s, m, e] = [f.at(0), f.at(0.5), f.at(1)]
    expect(s.lon).toBeCloseTo(114, 6)
    expect(e.lon).toBeCloseTo(30, 6)
    expect(e.lat).toBeCloseTo(40, 6)
    expect(e.dist).toBeCloseTo(0.3, 6)
    expect(e.bearing).toBeCloseTo(90, 6)
    expect(m.dist).toBeGreaterThan(0.6)
    expect(flight(borneo, { ...borneo, dist: 0.1 }).at(1).dist).toBeCloseTo(0.1, 6)
  })
})
