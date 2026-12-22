import { describe, expect, it } from 'vitest'
import { GEOMETRY_KNOWN, HIDDEN, INSIDE, OUTSIDE, type Instances } from '../record/frame'
import { DEFAULT_GRID } from '../record/client'
import { kmPerPixel } from '../record/geo'
import { heatAt } from '../stage/colours'
import { drawFires, drawRings, mercatorX, mercatorY, nearestFire, onMercator, type Frame } from './paint'

const [west, south] = DEFAULT_GRID.box, [perLon, perLat] = DEFAULT_GRID.steps_per_degree
const at = (lon: number, lat: number) => [Math.floor((lon - west) * perLon), Math.floor((lat - south) * perLat)]

/** Detections given as [lon, lat, visibility, power code, satellite]. */
function fires(list: [number, number, number, number, number][]): Instances {
  const d: Instances = { n: list.length, geo: new Uint16Array(list.length * 4), obs: new Uint8Array(list.length * 4), foot: new Uint8Array(list.length * 4), last: 0 }
  list.forEach(([lon, lat, seen, frp, sat], i) => {
    const [x, y] = at(lon, lat)
    d.geo.set([x, y, 0, 0], i * 4)
    d.obs.set([frp, 50, sat | GEOMETRY_KNOWN, 0], i * 4)
    d.foot.set([40, 40, 0, seen], i * 4) // one kilometre square
  })
  return d
}
/** A frame of 800 by 600 pixels around a point. */
function around(lon: number, lat: number, zoom: number): Frame {
  const scale = 256 * 2 ** zoom
  return { scale, x: mercatorX(lon) * scale - 400, y: mercatorY(lat) * scale - 300, width: 800, height: 600 }
}
/** Records what is drawn, with the colour and opacity of the moment. */
function pen() {
  const marks: { kind: 'dot' | 'shape'; x: number; colour: string; alpha: number }[] = []
  let first = 0, open = false
  const ctx = { fillStyle: '', strokeStyle: '', globalAlpha: 1, fillRect: (x: number) => { marks.push({ kind: 'dot', x, colour: ctx.fillStyle, alpha: ctx.globalAlpha }) },
    beginPath: () => { open = true }, moveTo: (x: number) => { if (open) first = x; open = false }, lineTo: () => {}, closePath: () => {}, fill: () => { marks.push({ kind: 'shape', x: first, colour: ctx.fillStyle, alpha: ctx.globalAlpha }) }, stroke: () => {} }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, marks }
}

describe('lines', () => {
  it('closes a ring and leaves a border open', () => {
    const calls: string[] = [], note = (name: string) => () => { calls.push(name) }
    const ctx = { beginPath: note('begin'), moveTo: note('move'), lineTo: note('line'), closePath: note('close'), stroke: note('stroke') } as unknown as CanvasRenderingContext2D
    drawRings(ctx, around(0, 0, 5), onMercator([[0, 0, 1, 0, 1, 1, 0, 0], [2, 2, 3, 3]]), '#fff', 1)
    expect(calls).toEqual(['begin', 'move', 'line', 'line', 'line', 'close', 'move', 'line', 'stroke'])
  })
})

describe('projection', () => {
  it('puts the crossing of equator and Greenwich in the middle of the world', () => {
    expect(mercatorX(0)).toBe(0.5)
    expect(mercatorY(0)).toBeCloseTo(0.5, 12)
    expect(mercatorY(85.0511287798)).toBeCloseTo(0, 9)
  })
  it('knows the size of a pixel: 156.4 km at zoom 0 on the equator, less towards the poles', () => {
    expect(kmPerPixel(256, 0)).toBeCloseTo(156.37, 1)
    expect(kmPerPixel(256, 60)).toBeCloseTo(78.18, 1)
  })
  it('turns rings into shares of the world without changing their order', () => {
    expect([...onMercator([[0, 0, 180, 0]])[0]].map((v) => Number(v.toFixed(6)))).toEqual([0.5, 0.5, 1, 0.5])
  })
})

describe('detections on the canvas', () => {
  it('draws far away ones as dots and near ones as the ground they covered', () => {
    const d = fires([[113.9, -2.1, INSIDE, 120, 1]]), far = pen(), near = pen()
    drawFires(far.ctx, around(113.9, -2.1, 5), d, DEFAULT_GRID, 'energy')
    drawFires(near.ctx, around(113.9, -2.1, 12), d, DEFAULT_GRID, 'energy')
    expect(far.marks.map((m) => m.kind)).toEqual(['dot'])
    expect(near.marks.map((m) => m.kind)).toEqual(['shape'])
  })
  it('leaves out hidden ones and those beside the canvas, and shows the ones outside the area faintly and first', () => {
    const d = fires([[113.9, -2.1, INSIDE, 120, 1], [113.95, -2.1, HIDDEN, 120, 1], [114, -2.1, OUTSIDE, 255, 1], [140, -2.1, INSIDE, 120, 1]]), p = pen()
    drawFires(p.ctx, around(113.9, -2.1, 7), d, DEFAULT_GRID, 'energy')
    expect(p.marks).toHaveLength(2)
    expect(p.marks[0].alpha).toBeLessThan(p.marks[1].alpha)
    expect(p.marks[0].x).toBeGreaterThan(p.marks[1].x)
  })
  it('draws strong fires over weak ones, or colours them by satellite', () => {
    const d = fires([[113.9, -2.1, INSIDE, 250, 1], [114, -2.1, INSIDE, 1, 2]]), power = pen(), sensor = pen()
    drawFires(power.ctx, around(113.9, -2.1, 6), d, DEFAULT_GRID, 'energy')
    drawFires(sensor.ctx, around(113.9, -2.1, 6), d, DEFAULT_GRID, 'sensor')
    expect(power.marks[1].x).toBeLessThan(power.marks[0].x)
    expect(new Set(sensor.marks.map((m) => m.colour)).size).toBe(2)
  })
})

describe('pointer', () => {
  const d = fires([[113.9, -2.1, HIDDEN, 100, 1], [113.91, -2.1, INSIDE, 100, 1], [115, -2.1, INSIDE, 100, 1]])
  it('finds the nearest visible detection within reach', () => {
    expect(nearestFire(d, DEFAULT_GRID, around(113.9, -2.1, 7), 402, 300)).toBe(1)
    expect(nearestFire(d, DEFAULT_GRID, around(113.9, -2.1, 7), 455, 300)).toBe(-1)
  })
  it('reaches as far as the pixel of the satellite once that is larger than the pointer', () => {
    const f = around(113.91, -2.1, 14), half = 0.4 / kmPerPixel(f.scale, -2.1)
    expect(half).toBeGreaterThan(9)
    expect(nearestFire(d, DEFAULT_GRID, f, 400 + half, 300)).toBe(1)
  })
})

describe('heat colours', () => {
  it('run from dark red to near white and stay inside the scale', () => {
    expect(heatAt(0)).toBe('#c63f1b')
    expect(heatAt(1)).toBe('#fff3dc')
    expect(heatAt(7)).toBe(heatAt(1))
    expect(heatAt(-1)).toBe(heatAt(0))
  })
})
