// A year of days as bars, on one scale for all years. Click a day to see it on the globe.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useCanvas } from '../../components/useCanvas'
import { useApi, type Daily } from '../../api'
import { loadDaily } from '../../record/client'
import { dailySeries, dayOfYear, quantile, sliceDays } from '../../record/series'
import { SENSOR_DARK } from '../../stage/colours'
import { filterParams, isDefaultFilter, useApp } from '../../state'
import { MON3, SERIES_SHORT, addDays, cls, diffDays, fmtDate, fmtNum } from '../../util'
import { Icon } from '../../components/ui'
import { useGlobe } from '../store'

const AXIS = 15
export const barColour = (series: string): string => ({ FUSED: '#f2f0ec', MODIS: SENSOR_DARK.Aqua, VIIRS_SNPP: SENSOR_DARK.SNPP, VIIRS_N20: SENSOR_DARK.N20, VIIRS_N21: SENSOR_DARK.N21 })[series] ?? '#a5a39d'

export interface YearSeries { from: string; values: Float32Array | null; top: number; error: string | null }

/** Daily values of one calendar year for the chosen area: packed where possible, otherwise asked from the server. */
export function useYear(year: number, series: string): YearSeries {
  const app = useApp(), manifest = useGlobe((s) => s.manifest), ready = useGlobe((s) => s.ready), from = `${year}-01-01`, to = `${year}-12-31`
  const id = app.aoi.startsWith('region:') ? app.aoi.slice(7) : '', packed = !!manifest && id in manifest.daily && isDefaultFilter(app)
  const [record, setRecord] = useState<{ key: string; values: Float32Array | null; error: string | null }>({ key: '', values: null, error: null }), key = `${id}|${series}`
  useEffect(() => {
    if (!packed || !manifest) return
    let stale = false
    loadDaily(id).then((d) => { if (!stale) setRecord({ key, values: dailySeries(d, manifest.platforms, series), error: null }) }, (e: Error) => { if (!stale) setRecord({ key, values: null, error: e.message }) })
    return () => { stale = true }
  }, [packed, manifest, id, series, key])
  const [lo, hi] = app.dataRange ?? [from, to], q = filterParams({ ...app, start: from < lo ? lo : from, end: to > hi ? hi : to })
  const api = useApi<Daily>(ready && !packed && app.platforms.length ? `/api/daily?${q}${series === 'FUSED' ? '&fused=true' : ''}` : null)
  return useMemo(() => {
    if (packed) return record.key === key && record.values && manifest
      ? { from, values: sliceDays(record.values, manifest.start, from, to), top: Math.max(1, quantile(record.values, 0.9995)), error: null } : { from, values: null, top: 1, error: record.key === key ? record.error : null }
    const s = api.data?.series[series]
    if (!s || !api.data) return { from, values: null, top: 1, error: api.error }
    const v = s.detections.map((x, i) => (s.status[i] === 'unknown' || s.status[i] === 'outside_range' || s.status[i] === 'sensor_unavailable' ? NaN : x ?? 0))
    const values = sliceDays(v, api.data.dates[0], from, to)
    return { from, values, top: Math.max(1, quantile(values, 1)), error: null }
  }, [packed, record, key, api.data, api.error, series, from, to, manifest])
}

const monthStart = (year: number, m: number) => dayOfYear(`${year}-${String(m + 1).padStart(2, '0')}-01`)

export function YearStrip({ height = 62 }: { height?: number }) {
  const s = useApp(), manifest = useGlobe((x) => x.manifest)
  const chosen = Number(s.date.slice(0, 4)), [year, setYear] = useState(chosen), [over, setOver] = useState<number | null>(null)
  useEffect(() => setYear(chosen), [chosen])
  const series = s.series === 'UNION' ? 'FUSED' : s.series, y = useYear(year, series), box = useRef<HTMLDivElement>(null)
  const lo = manifest?.start ?? s.dataRange?.[0] ?? '2000-11-01', hi = manifest?.end ?? s.dataRange?.[1] ?? '2026-11-14', n = y.values?.length ?? 365
  const { ref } = useCanvas(({ ctx, width: w, height: h }) => drawYear(ctx, w, h, y, year, series), [y, year, series])
  const at = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))) }
  const go = (d: string) => { if (d >= lo && d <= hi) s.goTo(d) }
  const onKey = (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, PageUp: 30, PageDown: -30 } as Record<string, number>)[e.key]
    if (step) { e.preventDefault(); go(addDays(s.date, step)) }
  }
  const years = Array.from({ length: Number(hi.slice(0, 4)) - Number(lo.slice(0, 4)) + 1 }, (_, i) => Number(hi.slice(0, 4)) - i)
  const day = over === null ? null : addDays(y.from, over), value = over === null ? null : y.values?.[over]
  const mark = chosen === year ? diffDays(y.from, s.date) : null
  return (
    <div data-testid="year-strip" className="min-w-0">
      <div className="relative z-[1] mb-1 flex items-center gap-1 text-xs">
        <button type="button" className="flex h-7 w-7 items-center justify-center hover:bg-hover active:bg-soft disabled:opacity-35 pointer-coarse:-my-2 pointer-coarse:h-11 pointer-coarse:w-11" aria-label="Previous year" disabled={year <= years[years.length - 1]} onClick={() => setYear(year - 1)}><Icon name="prev" className="h-4 w-4" /></button>
        <select className="num cursor-pointer bg-transparent py-1 font-bold pointer-coarse:-my-2 pointer-coarse:min-h-11 [&>option]:bg-panel" aria-label="Year on the strip" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((v) => <option key={v}>{v}</option>)}</select>
        <button type="button" className="flex h-7 w-7 items-center justify-center hover:bg-hover active:bg-soft disabled:opacity-35 pointer-coarse:-my-2 pointer-coarse:h-11 pointer-coarse:w-11" aria-label="Next year" disabled={year >= years[0]} onClick={() => setYear(year + 1)}><Icon name="next" className="h-4 w-4" /></button>
        <span className="num ml-1 min-w-0 truncate text-muted" aria-live="off">{day ? <><b className="text-ink">{fmtDate(day)}</b>{' '}{value === undefined || value === null || Number.isNaN(value) ? 'unknown' : `${fmtNum(value, 1)}`}</> : `${series === 'FUSED' ? 'Harmonized index' : `${SERIES_SHORT[series]} detections`} per day`}</span>
      </div>
      <div ref={box} role="slider" tabIndex={0} aria-label={`Day of ${year}`} aria-valuemin={1} aria-valuemax={n} aria-valuenow={(mark ?? 0) + 1} aria-valuetext={fmtDate(s.date)} data-testid="year-bars"
        className={cls('relative w-full cursor-pointer touch-none')} style={{ height }} onPointerMove={(e) => setOver(at(e))} onPointerLeave={() => setOver(null)} onClick={(e) => go(addDays(y.from, at(e as unknown as PointerEvent)))} onKeyDown={onKey}>
        <canvas ref={ref} className="h-full w-full" aria-hidden />
        {mark !== null && <span aria-hidden className="pointer-events-none absolute top-0 w-px bg-white" style={{ left: `${((mark + 0.5) / n) * 100}%`, bottom: AXIS - 3 }}><span className="absolute -left-[3.5px] -top-0.5 h-2 w-2 rounded-full bg-white" /></span>}
        {over !== null && <span aria-hidden className="pointer-events-none absolute top-0 w-px bg-white/50" style={{ left: `${((over + 0.5) / n) * 100}%`, bottom: AXIS }} />}
        {y.error && <p role="alert" className="absolute inset-0 text-xs text-muted">The daily series of this area could not be loaded: {y.error}</p>}
      </div>
    </div>
  )
}

function drawYear(ctx: CanvasRenderingContext2D, w: number, h: number, y: YearSeries, year: number, series: string) {
  const n = y.values?.length ?? 365, base = h - AXIS, bar = w / n
  ctx.fillStyle = 'rgba(242,240,236,.13)'
  ctx.fillRect(0, base, w, 1)
  if (y.values) for (let i = 0; i < n; i++) {
    const v = y.values[i]
    if (Number.isNaN(v)) { ctx.fillStyle = 'rgba(163,161,155,.3)'; ctx.fillRect(i * bar, base - 2, Math.max(0.6, bar - 0.4), 2); continue }
    if (v <= 0) continue
    ctx.fillStyle = barColour(series)
    const t = Math.max(1, Math.min(1, v / y.top) * (base - 4))
    ctx.fillRect(i * bar, base - t, Math.max(0.8, bar - (bar > 2 ? 0.5 : 0.15)), t)
  }
  ctx.font = '11px "Hanken Grotesk", sans-serif'
  ctx.fillStyle = 'rgba(242,240,236,.62)'
  const every = w < 420 ? 2 : 1
  for (let m = 0; m < 12; m += every) ctx.fillText(MON3[m], monthStart(year, m) * bar, h - 2)
}
