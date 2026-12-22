// NASA GIBS tile pyramid in geographic coordinates (EPSG:4326, 512 px tiles) and the choice of tiles for a view.
import { DEG, clamp, length, toVec, wrapLon } from '../record/geo'
import { groundAt, type View } from './camera'

export const MIN_ZOOM = 2
export const MAX_ZOOM = 8 // 0.0022° per pixel, about 250 m
const FINEST = 0.5625 // degrees per pixel at zoom 0
export const tileSpan = (zoom: number) => 288 / 2 ** zoom
export const columnsAt = (zoom: number) => Math.ceil(360 / tileSpan(zoom))
export const rowsAt = (zoom: number) => Math.ceil(180 / tileSpan(zoom))

export interface TileId { zoom: number; col: number; row: number }
export const tileKey = (t: TileId) => `${t.zoom}/${t.row}/${t.col}`

/** Tile coordinates (fractional column and row) of a ground point; the column counts eastwards from 180° W. */
export function tileAt(zoom: number, lon: number, lat: number): [number, number] {
  const span = tileSpan(zoom)
  return [(wrapLon(lon) + 180) / span, (90 - lat) / span]
}

export interface Sample { lon: number; lat: number; zoom: number; edge: number } // zoom: wanted level, edge: 0 in the middle of the screen, 1 at its rim

/** Ground points spread over the screen with the zoom level at which one tile pixel matches one device pixel. */
export function sampleGround(v: View, dpr: number, nx = 15, ny = 11): Sample[] {
  const out: Sample[] = [], pixel = 2 / (v.focal[1] * v.lens.height * dpr) // angle covered by a device pixel
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = (i / nx) * v.lens.width, y = (j / ny) * v.lens.height, g = groundAt(v, x, y)
      if (!g) continue
      const p = toVec(...g), d = length([p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]])
      out.push({ lon: g[0], lat: g[1], zoom: Math.log2(FINEST / (d * pixel * DEG)), edge: Math.max(Math.abs(i / nx - 0.5), Math.abs(j / ny - 0.5)) * 2 })
    }
  }
  return out
}

/** Finest zoom level for the view: that of the point nearest to the screen's target, slightly below one pixel per pixel. */
export function finestZoom(samples: Sample[], bias = 0.2): number {
  const inner = samples.filter((s) => s.edge < 0.55)
  const list = (inner.length ? inner : samples).map((s) => s.zoom).sort((a, b) => a - b)
  return list.length ? list[Math.floor(list.length * 0.6)] + bias : MIN_ZOOM
}

/** Tiles of one level that the samples need, nearest to the middle of the screen first. */
export function wantedTiles(samples: Sample[], zoom: number, depth: number): TileId[] {
  const best = new Map<string, { t: TileId; edge: number }>()
  const cols = columnsAt(zoom), rows = rowsAt(zoom)
  for (const s of samples) {
    if (s.zoom < zoom - depth) continue // too far away for this level: a coarser one is sharp enough
    const [c, r] = tileAt(zoom, s.lon, s.lat)
    const t = { zoom, col: Math.min(cols - 1, Math.floor(c)), row: clamp(Math.floor(r), 0, rows - 1) }, k = tileKey(t), old = best.get(k)
    if (!old || s.edge < old.edge) best.set(k, { t, edge: s.edge })
  }
  return [...best.values()].sort((a, b) => a.edge - b.edge).map((b) => b.t)
}

/** First column and row of a window of `size` tiles that keeps the wanted tiles inside; moves only when it has to. */
export function placeWindow(old: [number, number] | null, wanted: TileId[], zoom: number, size: [number, number], centre: [number, number]): [number, number] {
  const cols = columnsAt(zoom), rows = rowsAt(zoom)
  const nearest = (col: number, to: number) => col + cols * Math.round((to - col) / cols)
  const [cx, cy] = tileAt(zoom, ...centre)
  const fits = (x0: number, y0: number) => wanted.every((t) => { const c = nearest(t.col, x0 + size[0] / 2); return c >= x0 && c < x0 + size[0] && t.row >= y0 && t.row < y0 + size[1] })
  if (old) {
    const x0 = nearest(old[0], cx - size[0] / 2)
    if (fits(x0, old[1])) return [x0, old[1]]
  }
  return [Math.round(cx - size[0] / 2), clamp(Math.round(cy - size[1] / 2), 0, Math.max(0, rows - size[1]))]
}

