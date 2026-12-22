import { describe, expect, it } from 'vitest'
import { viewOf, type Lens, type Pose } from './camera'
import { columnsAt, finestZoom, placeWindow, rowsAt, sampleGround, tileAt, tileSpan, wantedTiles } from './tilemath'

const lens: Lens = { width: 1440, height: 900, fov: 35, offset: [0, 0] }
const borneo: Pose = { lon: 113.9, lat: -2.2, dist: 0.28, bearing: 0, pitch: 0 }

describe('GIBS tiles', () => {
  it('matches the published matrix sizes', () => {
    expect([1, 2, 3, 6, 8].map((z) => [columnsAt(z), rowsAt(z)])).toEqual([[3, 2], [5, 3], [10, 5], [80, 40], [320, 160]])
    expect(tileSpan(3)).toBe(36)
    expect(tileAt(3, -180, 90)).toEqual([0, 0])
    expect(tileAt(3, 114, -2).map(Math.floor)).toEqual([8, 2])
  })
  it('picks a level whose pixels match the screen', () => {
    const z = finestZoom(sampleGround(viewOf(borneo, lens), 1), 0)
    expect(z).toBeGreaterThan(5.3)
    expect(z).toBeLessThan(6)
    expect(finestZoom(sampleGround(viewOf({ ...borneo, dist: 2.3 }, lens), 1), 0)).toBeLessThan(3)
  })
  it('asks for the visible tiles, middle first', () => {
    const s = sampleGround(viewOf(borneo, lens), 1), tiles = wantedTiles(s, 6, 1.5)
    expect(tiles.length).toBeGreaterThan(8)
    expect(tiles.length).toBeLessThan(24)
    const [c, r] = tileAt(6, 113.9, -2.2)
    expect(Math.abs(tiles[0].col - c)).toBeLessThan(1.5)
    expect(Math.abs(tiles[0].row - r)).toBeLessThan(1.5)
  })
  it('moves the window only when a wanted tile falls outside', () => {
    const at = (lon: number) => wantedTiles(sampleGround(viewOf({ ...borneo, lon }, lens), 1), 6, 1.5)
    const first = placeWindow(null, at(113.9), 6, [8, 4], [113.9, -2.2])
    expect(placeWindow(first, at(115), 6, [8, 4], [115, -2.2])).toEqual(first)
    expect(placeWindow(first, at(140), 6, [8, 4], [140, -2.2])[0]).toBeGreaterThan(first[0])
  })
  it('works across the date line', () => {
    const tiles = wantedTiles(sampleGround(viewOf({ ...borneo, lon: 179.8 }, lens), 1), 6, 1.5)
    const [x0] = placeWindow(null, tiles, 6, [8, 4], [179.8, -2.2])
    expect(tiles.some((t) => t.col === 0) && tiles.some((t) => t.col === 79)).toBe(true)
    for (const t of tiles) expect([t.col, t.col + 80].some((c) => c >= x0 && c < x0 + 8)).toBe(true)
  })
})
