// Shared settings of the analysis pages: area, analysis range, series and metric, filters and exports.
import { useEffect, useRef, useState } from 'react'
import type { Inventory, Region } from '../api'
import { useApp, type Metric } from '../state'
import { SERIES_SHORT, cls } from '../util'
import { AoiSelect } from './AreaSelect'
import { ExportMenu } from './ExportMenu'
import { FilterPanel, changedFilters } from './FilterPanel'
import { Icon } from './ui'

export function SeriesMetric() {
  const { series, metric, platforms, set } = useApp()
  const map: Record<string, string> = { Terra: 'MODIS', Aqua: 'MODIS', N20: 'VIIRS_N20', N21: 'VIIRS_N21', SNPP: 'VIIRS_SNPP' }
  const avail = Array.from(new Set(platforms.map((p) => map[p])))
  const opts = ['VIIRS_N20', 'MODIS', 'VIIRS_N21', 'VIIRS_SNPP'].filter((x) => avail.includes(x))
  return (
    <>
      <label className="sr-only" htmlFor="series-select">Sensor for calendar, timeline and flags</label>
      <select id="series-select" className="field w-auto max-w-[210px]" value={series} onChange={(e) => set({ series: e.target.value, ...(e.target.value === 'FUSED' ? { metric: 'detections' } : {}) })}>
        <option value="FUSED" title="Every eligible satellite calibrated to MODIS Aqua and averaged (detections only)">Harmonized (all sensors)</option>
        {opts.map((o) => <option key={o} value={o}>{SERIES_SHORT[o]}</option>)}
        <option value="UNION" disabled={metric !== 'cells'}>Any selected sensor (union)</option>
        {!opts.includes(series) && series !== 'UNION' && series !== 'FUSED' && <option value={series}>{SERIES_SHORT[series] ?? series} (not selected)</option>}
      </select>
      <label className="sr-only" htmlFor="metric-select">Metric</label>
      <select id="metric-select" className="field w-auto max-w-[190px]" value={metric} onChange={(e) => {
        const m = e.target.value as Metric
        set({ metric: m, ...((series === 'UNION' && m !== 'cells') || (series === 'FUSED' && m !== 'detections') ? { series: opts[0] ?? 'VIIRS_N20' } : {}) })
      }}>
        <option value="cells">Occupied cells / day</option>
        <option value="detections">Detections / day</option>
        <option value="frp_sum">Summed FRP (MW)</option>
        <option value="frp_max">Max FRP (MW)</option>
        <option value="frp_mean">Mean FRP (MW)</option>
      </select>
    </>
  )
}

/** First and last day of the analysis, with every year of the archive as a shortcut. */
function RangeFields() {
  const s = useApp(), dr = s.dataRange
  const preset = (v: string) => {
    if (!dr || !v) return
    if (v === 'all') { s.set({ start: dr[0], end: dr[1] }); return }
    const a = `${v}-01-01` < dr[0] ? dr[0] : `${v}-01-01`, b = `${v}-12-31` > dr[1] ? dr[1] : `${v}-12-31`
    s.set({ start: a, end: b, date: s.date < a || s.date > b ? a : s.date })
  }
  const years = dr ? Array.from({ length: Number(dr[1].slice(0, 4)) - Number(dr[0].slice(0, 4)) + 1 }, (_, i) => Number(dr[1].slice(0, 4)) - i) : []
  const whole = dr && s.start === dr[0] && s.end === dr[1], year = years.find((y) => s.start === (`${y}-01-01` < dr![0] ? dr![0] : `${y}-01-01`) && s.end === (`${y}-12-31` > dr![1] ? dr![1] : `${y}-12-31`))
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Analysis range (UTC days)">
      {dr && <select className="field" aria-label="Range preset" value={whole ? 'all' : year ?? ''} onChange={(e) => preset(e.target.value)}>
        <option value="" disabled>Own range</option><option value="all">All years</option>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>}
      <input type="date" className="field" aria-label="Analysis range start" value={s.start} min={dr?.[0]} max={s.end}
        onChange={(e) => e.target.value && s.set({ start: e.target.value, date: s.date < e.target.value ? e.target.value : s.date })} />
      <span className="text-xs text-muted">to</span>
      <input type="date" className="field" aria-label="Analysis range end" value={s.end} min={s.start} max={dr?.[1]}
        onChange={(e) => e.target.value && s.set({ end: e.target.value, date: s.date > e.target.value ? e.target.value : s.date })} />
    </div>
  )
}

export function ContextBar({ regions, inventory }: { regions: Region[]; inventory?: Inventory | null }) {
  const s = useApp()
  const [open, setOpen] = useState<'filters' | 'export' | null>(null)
  const [more, setMore] = useState(false) // phones: dates and series fold behind one button
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(null) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  const changed = changedFilters(s), years = s.start.slice(0, 4) === s.end.slice(0, 4) ? s.start.slice(0, 4) : `${s.start.slice(0, 4)} to ${s.end.slice(0, 4)}`
  return (
    <div className="z-[900] flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2 lg:px-6" data-testid="context-bar">
      <AoiSelect regions={regions} />
      <button type="button" className="btn md:hidden" aria-expanded={more} aria-controls="context-more" onClick={() => setMore(!more)}>{years}, {SERIES_SHORT[s.series] ?? s.series}</button>
      <div id="context-more" className={cls('flex flex-wrap items-center gap-2 max-md:order-last max-md:w-full', !more && 'max-md:hidden')}><RangeFields /><SeriesMetric /></div>
      <div ref={wrap} className="relative ml-auto flex items-center gap-2">
        <button type="button" className="btn" aria-expanded={open === 'filters'} data-testid="open-filters" onClick={() => setOpen(open === 'filters' ? null : 'filters')}><Icon name="filter" />Filters{changed > 0 && <span className="chip bg-ink text-bg">{changed}</span>}</button>
        <button type="button" className="btn" aria-expanded={open === 'export'} data-testid="open-export" onClick={() => setOpen(open === 'export' ? null : 'export')}><Icon name="download" />Export</button>
        {open === 'filters' && <FilterPanel inventory={inventory} onClose={() => setOpen(null)} />}
        {open === 'export' && <ExportMenu onClose={() => setOpen(null)} />}
      </div>
    </div>
  )
}
