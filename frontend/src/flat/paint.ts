// Draws outlines, detections and cells of the flat map on a canvas. Web Mercator, like the street map below it.
import { frpMW, platformOf } from '../record/format'
import { HIDDEN, INSIDE, type Instances } from '../record/frame'
import { KM_AROUND, RAD, kmPerPixel } from '../record/geo'
import type { RecordGrid } from '../globe/surface'
import { SENSOR_DARK, heatAt } from '../stage/colours'
import type { ColumnCell } from '../stage/columns'

/** Where the canvas lies: `scale` is the width of the whole world in pixels, `x` and `y` the canvas' corner on it. */
export interface Frame { scale: number; x: number; y: number; width: number; height: number }

export const mercatorX = (lon: number) => (lon + 180) / 360
export const mercatorY = (lat: number) => { const s = Math.sin(lat * RAD); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }


/** Mercator height and stretch of every latitude step of the record: looked up instead of worked out per detection. */
interface Rows { y: Float64Array; stretch: Float32Array }
const rows = new WeakMap<object, Rows>()
function rowsOf(grid: RecordGrid): Rows {
  let r = rows.get(grid)
  if (!r) {
    const [, south, , north] = grid.box, per = grid.steps_per_degree[1], n = Math.ceil((north - south) * per) + 1
    r = { y: new Float64Array(n), stretch: new Float32Array(n) }
    for (let i = 0; i < n; i++) { const lat = south + (i + 0.5) / per; r.y[i] = mercatorY(lat); r.stretch[i] = 1 / Math.cos(lat * RAD) }
    rows.set(grid, r)
  }
  return r
}

const LEVELS = 12 // steps of the heat scale
const powerLevel = (grid: RecordGrid) => Uint8Array.from({ length: 256 }, (_, code) => {
  const mw = frpMW(code, grid.frp)
  return mw <= 1 ? 0 : Math.min(LEVELS - 1, Math.floor((Math.log(mw) / Math.log(600)) * LEVELS))
})

/** Visible detections in the order they are drawn: outside the area first, then by rising power. */
function drawingOrder(d: Instances, level: (k: number) => number, levels: number): { index: Uint32Array; end: number[] } {
  const group = (k: number) => (d.foot[k + 3] === INSIDE ? levels : 0) + level(k), start = new Array(levels * 2 + 1).fill(0) as number[]
  for (let k = 0; k < d.n * 4; k += 4) if (d.foot[k + 3] !== HIDDEN) start[group(k) + 1]++
  for (let g = 1; g < start.length; g++) start[g] += start[g - 1]
  const index = new Uint32Array(start[start.length - 1]), at = start.slice(0, -1)
  for (let k = 0; k < d.n * 4; k += 4) if (d.foot[k + 3] !== HIDDEN) index[at[group(k)]++] = k
  return { index, end: at }
}

const DOT = 2.4 // pixels: the smallest mark, for pixels of the satellite that would be too small to see

export function drawFires(ctx: CanvasRenderingContext2D, f: Frame, d: Instances, grid: RecordGrid, by: 'energy' | 'sensor'): void {
  const power = powerLevel(grid), sensor = by === 'sensor', levels = sensor ? grid.platforms.length : LEVELS
  const { index, end } = drawingOrder(d, sensor ? (k) => platformOf(d.obs[k + 2]) : (k) => power[d.obs[k]], levels)
  const colours = Array.from({ length: levels }, (_, i) => (sensor ? SENSOR_DARK[grid.platforms[i]] : heatAt((i + 0.5) / levels)))
  const { y, stretch } = rowsOf(grid), perKm = f.scale / KM_AROUND, x0 = mercatorX(grid.box[0]) * f.scale - f.x, dx = f.scale / (360 * grid.steps_per_degree[0])
  for (let g = 0, i = 0; g < end.length; g++) {
    ctx.fillStyle = colours[g % levels]
    ctx.strokeStyle = colours[g % levels]
    const alpha = g < levels ? 0.3 : 0.94
    for (; i < end[g]; i++) {
      const k = index[i], row = d.geo[k + 1], px = x0 + (d.geo[k] + 0.5) * dx, py = y[row] * f.scale - f.y, km = perKm * stretch[row]
      const w = (d.foot[k] / 40) * km, h = (d.foot[k + 1] / 40) * km, reach = Math.max(w, h)
      if (px < -reach || py < -reach || px > f.width + reach || py > f.height + reach) continue
      if (reach < 3.2) { ctx.globalAlpha = alpha; ctx.fillRect(px - DOT / 2, py - DOT / 2, DOT, DOT) } else footprint(ctx, px, py, w, h, (d.foot[k + 2] / 255) * 180, alpha)
    }
  }
  ctx.globalAlpha = 1
}

/** The ground that one pixel covered, turned as the satellite scanned it. Pixels overlap, so the fill lets others through. */
function footprint(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, heading: number, alpha: number) {
  const a = heading * RAD, sx = (Math.sin(a) * w) / 2, sy = (-Math.cos(a) * w) / 2, tx = (Math.cos(a) * h) / 2, ty = (Math.sin(a) * h) / 2
  ctx.beginPath()
  ctx.moveTo(x - sx - tx, y - sy - ty)
  ctx.lineTo(x + sx - tx, y + sy - ty)
  ctx.lineTo(x + sx + tx, y + sy + ty)
  ctx.lineTo(x - sx + tx, y - sy + ty)
  ctx.closePath()
  ctx.globalAlpha = alpha * 0.5
  ctx.fill()
  ctx.globalAlpha = alpha
  ctx.stroke()
}

export function drawCells(ctx: CanvasRenderingContext2D, f: Frame, cells: readonly ColumnCell[], size: number, max: number, picked: number): void {
  const w = (size / 360) * f.scale, gap = w > 6 ? 0.5 : 0
  const box = (c: ColumnCell) => { const x = mercatorX(c.lon) * f.scale - f.x, top = mercatorY(c.lat + size) * f.scale - f.y; return [x, top, mercatorY(c.lat) * f.scale - f.y - top] as const }
  ctx.globalAlpha = 0.88
  for (const c of cells) {
    const [x, top, h] = box(c)
    if (x > f.width || top > f.height || x + w < 0 || top + h < 0) continue
    ctx.fillStyle = heatAt(0.12 + 0.88 * Math.sqrt(Math.min(1, c.value / max)))
    ctx.fillRect(x, top, w - gap, h - gap)
  }
  ctx.globalAlpha = 1
  if (!cells[picked]) return
  const [x, top, h] = box(cells[picked])
  ctx.lineWidth = 2
  ctx.strokeStyle = '#f2f0ec'
  ctx.strokeRect(x - 1, top - 1, w + 2, h + 2)
}

/** Rings of [lon, lat, …] as shares of the world map, so that a redraw only scales them. */
export const onMercator = (rings: readonly (readonly number[])[]): Float64Array[] => rings.map((r) => Float64Array.from(r, (v, i) => (i % 2 ? mercatorY(v) : mercatorX(v))))

/** Closed rings and open lines, such as the borders between provinces. */
export function drawRings(ctx: CanvasRenderingContext2D, f: Frame, rings: readonly Float64Array[], colour: string, width: number): void {
  ctx.beginPath()
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) { const x = r[i] * f.scale - f.x, y = r[i + 1] * f.scale - f.y; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
    if (r[0] === r[r.length - 2] && r[1] === r[r.length - 1]) ctx.closePath()
  }
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.stroke()
}

export function drawMark(ctx: CanvasRenderingContext2D, f: Frame, lon: number, lat: number, km: number): void {
  const r = Math.max(9, km / kmPerPixel(f.scale, lat) / 2 + 6), x = mercatorX(lon) * f.scale - f.x, y = mercatorY(lat) * f.scale - f.y
  for (const [colour, width] of [['rgba(5,7,10,.8)', 4], ['#f2f0ec', 1.75]] as const) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke() }
}

const REACH = 9 // pixels around the pointer

/** Place in the record of the visible detection nearest to a point of the canvas, or -1. */
export function nearestFire(d: Instances, grid: RecordGrid, f: Frame, x: number, y: number): number {
  const rowsAt = rowsOf(grid), perKm = f.scale / KM_AROUND, x0 = mercatorX(grid.box[0]) * f.scale - f.x, dx = f.scale / (360 * grid.steps_per_degree[0])
  let best = -1, near = Infinity
  for (let k = 0; k < d.n * 4; k += 4) {
    if (d.foot[k + 3] === HIDDEN) continue
    const row = d.geo[k + 1], off = Math.hypot(x0 + (d.geo[k] + 0.5) * dx - x, rowsAt.y[row] * f.scale - f.y - y)
    if (off < near && off < Math.max(REACH, (d.foot[k] / 80) * perKm * rowsAt.stretch[row])) { near = off; best = k / 4 }
  }
  return best
}
