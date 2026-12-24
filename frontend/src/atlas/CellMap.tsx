// Grid cells of an area on a flat map, drawn from the packed outlines. It loads no map tiles.
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useCanvas } from '../components/useCanvas'
import { resolveArea, shortName, type AreaShape } from '../globe/area'
import { loadBorders, loadOutlines, type Outline } from '../record/client'
import { areaTest } from '../record/frame'
import { chart, isDark } from '../theme'
import { useApp } from '../state'
import { Tip } from './Tip'

export interface MapCell { ci: number; cj: number }
/** `paint` is asked while drawing: a colour kept in a cell would survive a change of the theme. */
interface Props<T extends MapCell> { cells: T[]; paint: (c: T) => string; size: number; label: string; tip: (c: T) => ReactNode; onPick?: (c: T, place: string) => void; picked?: string | null; testid?: string }

export const cellKey = (c: MapCell) => `${c.ci}_${c.cj}`
export const cellCentre = (c: MapCell, size: number): [number, number] => [(c.ci + 0.5) * size - 180, (c.cj + 0.5) * size - 90]
const cut = (v: number) => Math.round(v * 1e6) / 1e6 // 101.625 / 0.1 must not fall into the cell below

/** Length of the scale bar: the longest round distance that stays below the given width. */
export function scaleBar(kmPerPixel: number, room: number): { km: number; px: number } {
  const km = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1].find((k) => k / kmPerPixel <= room) ?? 1
  return { km, px: km / kmPerPixel }
}

interface Frame { w: number; n: number; k: number; kx: number } // west and north edge in degrees, pixels per degree of latitude and longitude
function frameOf(bbox: AreaShape['bbox'], width: number, height: number): Frame {
  const [w, s, e, n] = bbox, squeeze = Math.cos(((s + n) / 2) * (Math.PI / 180)), pad = 1.06
  const k = Math.min(width / ((e - w) * squeeze * pad), height / ((n - s) * pad)), kx = k * squeeze
  return { k, kx, w: (w + e) / 2 - width / kx / 2, n: (s + n) / 2 + height / k / 2 }
}
/** Tall areas may not push the page away, wide ones need a readable height on a phone. */
function heightFor(bbox: AreaShape['bbox'], width: number): number {
  const [w, s, e, n] = bbox
  return Math.min(620, Math.max(280, (width * (n - s)) / ((e - w) * Math.cos(((s + n) / 2) * (Math.PI / 180)))))
}

interface MapArea { shape: AreaShape | null; outlines: Outline[]; borders: number[][]; error: string | null }
const NOTHING: MapArea = { shape: null, outlines: [], borders: [], error: null }

export function useMapArea(): MapArea {
  const aoi = useApp((s) => s.aoi), [got, setGot] = useState<MapArea & { aoi: string }>({ aoi: '', ...NOTHING })
  useEffect(() => {
    let on = true
    Promise.all([resolveArea(aoi, null), loadOutlines().catch(() => []), loadBorders().catch(() => [])])
      .then(([shape, outlines, borders]) => on && setGot({ aoi, shape, outlines, borders, error: null }), (e: Error) => on && setGot({ aoi, ...NOTHING, error: e.message }))
    return () => { on = false }
  }, [aoi])
  return got.aoi === aoi ? got : NOTHING
}

export function CellMap<T extends MapCell>({ cells, paint, size, label, tip, onPick, picked, testid }: Props<T>) {
  const { shape, outlines, borders, error } = useMapArea(), theme = useApp((s) => s.theme), scroller = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0), [over, setOver] = useState<{ cell: T; x: number; y: number } | null>(null)
  useEffect(() => { const el = scroller.current; if (!el) return; const o = new ResizeObserver(() => setRoom(el.clientWidth)); setRoom(el.clientWidth); o.observe(el); return () => o.disconnect() }, [])
  const wide = shape ? (shape.bbox[2] - shape.bbox[0]) / (shape.bbox[3] - shape.bbox[1]) : 1
  const width = Math.max(room, shape ? Math.min(760, 280 * wide) : 0), height = shape ? heightFor(shape.bbox, width) : 280, f = useMemo(() => (shape && width ? frameOf(shape.bbox, width, height) : null), [shape, width, height])
  const byKey = useMemo(() => new Map(cells.map((c) => [cellKey(c), c])), [cells])
  const provinces = useMemo(() => outlines.filter((o) => o.kind === 'province').map((o) => ({ name: shortName(o.name), inside: areaTest({ kind: 'polygon', bbox: o.bbox, rings: o.rings.map((r) => Array.from({ length: r.length / 2 }, (_, i): [number, number] => [r[i * 2], r[i * 2 + 1]])) }) })), [outlines])
  const placeOf = (c: T) => { const [x, y] = cellCentre(c, size); return provinces.find((p) => p.inside(x, y, 0))?.name ?? '' }

  const { ref } = useCanvas(({ ctx }) => {
    if (!f || !shape) return
    const X = (lon: number) => (lon - f.w) * f.kx, Y = (lat: number) => (f.n - lat) * f.k, c = chart, dark = isDark()
    const trace = (rings: number[][], closed = true) => { ctx.beginPath(); for (const r of rings) { for (let i = 0; i < r.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](X(r[i]), Y(r[i + 1])); if (closed) ctx.closePath() } }
    const land = outlines.find((o) => o.id === 'indonesia')?.rings ?? []
    ctx.fillStyle = dark ? '#12161b' : '#e2e5e9'
    trace(land)
    ctx.fill()
    trace(shape.rings)
    ctx.fillStyle = dark ? '#1a1f25' : '#ffffff'
    ctx.fill()
    const w = Math.max(1, size * f.kx - (size * f.kx > 5 ? 0.6 : 0)), h = Math.max(1, size * f.k - (size * f.k > 5 ? 0.6 : 0))
    for (const cell of cells) { const [x, y] = cellCentre(cell, size); ctx.fillStyle = paint(cell); ctx.fillRect(X(x - size / 2), Y(y + size / 2), w, h) }
    ctx.lineWidth = 0.8
    ctx.strokeStyle = dark ? 'rgba(242,240,236,.32)' : 'rgba(11,13,16,.38)'
    trace(land)
    ctx.stroke()
    trace(borders, false)
    ctx.stroke()
    if (shape.id !== 'region:indonesia') { // the outline of the area, with an edge in the ground colour so that it stands out over pale cells
      trace(shape.rings)
      for (const [lineWidth, strokeStyle] of [[4, dark ? '#05070a' : '#ffffff'], [1.5, c.ink]] as const) { Object.assign(ctx, { lineWidth, strokeStyle }); ctx.stroke() }
    }
    const bar = scaleBar(111.2 / f.k, 120)
    ctx.fillStyle = c.muted
    ctx.fillRect(2, height - 8, bar.px, 2)
    ctx.font = '12px "Hanken Grotesk", sans-serif'
    ctx.fillText(`${bar.km} km`, 2, height - 14)
  }, [f, shape, outlines, borders, cells, size, theme])

  const cellOf = (e: PointerEvent | React.MouseEvent): T | null => {
    if (!f) return null
    const r = ref.current!.getBoundingClientRect(), lon = f.w + (e.clientX - r.left) / f.kx, lat = f.n - (e.clientY - r.top) / f.k
    return byKey.get(`${Math.floor(cut((lon + 180) / size))}_${Math.floor(cut((lat + 90) / size))}`) ?? null
  }
  const frame = (c: MapCell | null | undefined) => {
    if (!c || !f) return null
    const [x, y] = cellCentre(c, size)
    return <span aria-hidden className="pointer-events-none absolute border-2 border-ink" style={{ left: (x - size / 2 - f.w) * f.kx - 3, top: (f.n - y - size / 2) * f.k - 3, width: size * f.kx + 6, height: size * f.k + 6 }} />
  }
  if (error) return <p className="text-sm text-muted">The outline of this area could not be loaded: {error}</p>
  return (
    <div ref={scroller} className="overflow-x-auto overscroll-x-contain" tabIndex={width > room ? 0 : undefined} role={width > room ? 'region' : undefined} aria-label={width > room ? `${label}, scrolls sideways` : undefined} data-testid={testid}>
      <div className="relative" style={{ width, height }}>
        <canvas ref={ref} role="img" aria-label={label} className={onPick && over ? 'block h-full w-full cursor-pointer' : 'block h-full w-full'} onPointerLeave={() => setOver(null)}
          onPointerMove={(e) => { const cell = cellOf(e); setOver(cell ? { cell, x: e.clientX, y: e.clientY } : null) }} onClick={(e) => { const cell = cellOf(e); if (cell) onPick?.(cell, placeOf(cell)) }} />
        {frame(over?.cell)}{frame(picked ? byKey.get(picked) : null)}
      </div>
      {over && <Tip x={over.x} y={over.y}>{placeOf(over.cell) && <><b>{placeOf(over.cell)}</b><br /></>}{tip(over.cell)}</Tip>}
    </div>
  )
}

/** Steps of a colour scale with their names, in reading order. */
export function Steps({ items, unit }: { items: { color: string; label: string }[]; unit?: string }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted" aria-label={unit ?? 'Colours'}>
      {unit && <li>{unit}</li>}
      {items.map((i) => <li key={i.label} className="num flex items-center gap-1.5"><span aria-hidden className="h-3 w-3" style={{ background: i.color }} />{i.label}</li>)}
    </ul>
  )
}
