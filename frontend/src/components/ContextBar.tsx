// What the page is about: the area in large type, then only the settings that this page reads.
import { useEffect, useRef, useState } from 'react'
import type { Inventory, Region } from '../api'
import { shortName } from '../globe/area'
import { useApp, type Metric, type Page } from '../state'
import { SERIES_SHORT, cls } from '../util'
import { useView } from '../workspace'
import { AreaOptions, chooseArea } from './AreaSelect'
import { ExportMenu } from './ExportMenu'
import { FilterPanel, changedFilters, leftOut } from './FilterPanel'
import { Pick } from './Pick'
import { RangePick } from './RangePick'
import { Icon } from './ui'

type Setting = 'series' | 'metric' | 'range'
const READS: Record<Page, Setting[]> = {
  story: [], explore: ['range', 'series', 'metric'], calendar: ['series', 'metric'], insights: ['series'], history: ['series'],
  harmonization: [], workbench: ['range'], data: ['range'],
}
const METRICS: Record<Metric, string> = { detections: 'Detections per day', cells: 'Occupied cells per day', frp_sum: 'Fire power per day, summed (MW)', frp_max: 'Strongest fire of the day (MW)', frp_mean: 'Mean fire power (MW)' }
const SERIES_NAME: Record<string, string> = { ...SERIES_SHORT, FUSED: 'Harmonized, all satellites', MODIS: 'MODIS, Terra and Aqua', UNION: 'Any chosen sensor' }
const SERIES_OF: Record<string, string> = { Terra: 'MODIS', Aqua: 'MODIS', N20: 'VIIRS_N20', N21: 'VIIRS_N21', SNPP: 'VIIRS_SNPP' }

function SeriesPick({ cells }: { cells: boolean }) {
  const { series: chosen, platforms, set } = useApp(), series = !cells && chosen === 'UNION' ? 'FUSED' : chosen, has = new Set(platforms.map((p) => SERIES_OF[p])), sensors = ['MODIS', 'VIIRS_SNPP', 'VIIRS_N20', 'VIIRS_N21'].filter((x) => has.has(x))
  return (
    <Pick label="Sensor or series" testid="series-select" text={SERIES_NAME[series] ?? series} value={series} onChange={(v) => set({ series: v, ...(v === 'FUSED' ? { metric: 'detections' } : v === 'UNION' ? { metric: 'cells' } : {}) })}>
      <option value="FUSED">{SERIES_NAME.FUSED}</option>
      {sensors.map((o) => <option key={o} value={o}>{SERIES_NAME[o]}</option>)}
      {cells && <option value="UNION">{SERIES_NAME.UNION} (cells only)</option>}
      {series !== 'UNION' && series !== 'FUSED' && !sensors.includes(series) && <option value={series}>{SERIES_NAME[series] ?? series} (switched off in Filters)</option>}
    </Pick>
  )
}

export function MetricPick() {
  const { series, metric, set } = useApp()
  const choose = (v: string) => { const m = v as Metric; set({ metric: m, ...((series === 'UNION' && m !== 'cells') || (series === 'FUSED' && m !== 'detections') ? { series: 'MODIS' } : {}) }) }
  return <Pick label="Measure" testid="metric-select" text={METRICS[metric]} value={metric} onChange={choose}>{(Object.keys(METRICS) as Metric[]).map((m) => <option key={m} value={m}>{METRICS[m]}</option>)}</Pick>
}

export function ContextBar({ regions, inventory }: { regions: Region[]; inventory?: Inventory | null }) {
  const s = useApp(), records = useView((v) => v.wbView === 'records'), method = useView((v) => v.metView === 'method') && s.page === 'data', reads = s.page === 'workbench' && records ? [] : READS[s.page], [open, setOpen] = useState<'filters' | 'export' | null>(null), wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(null) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  const name = s.aoi === 'none' ? 'Whole archive' : s.aoi.startsWith('circle:') ? `Circle of ${s.aoi.split(',')[2]} km` : s.aoi.startsWith('custom:') ? 'Drawn area' : shortName(regions.find((r) => r.id === s.aoi)?.name ?? 'Area')
  const changed = changedFilters(s)
  if (method) return null // that page works out one example and reads none of these settings
  return (
    <div className="print-head z-[900] shrink-0 border-b border-line bg-bg" data-testid="context-bar">
      <div className="mx-auto flex max-w-[1560px] flex-wrap items-center gap-x-1 gap-y-0 px-2 py-2 md:px-6 lg:px-10">
        <Pick label="Area of interest" testid="aoi-select" id="aoi-select" large text={name} value={s.aoi} onChange={chooseArea} className="max-w-[min(100%,24rem)] md:mr-3"><AreaOptions regions={regions} /></Pick>
        <div className={cls('flex flex-wrap items-center gap-x-1 text-[13px] max-md:order-last max-md:w-full', !reads.length && 'hidden')}>
          {reads.includes('series') && <SeriesPick cells={reads.includes('metric')} />}{reads.includes('metric') && <MetricPick />}{reads.includes('range') && <RangePick />}
        </div>
        <p className="hidden w-full text-xs text-muted print:block">{leftOut(s)} Fire detections: NASA FIRMS. PyroSync is an independent prototype, not an official NASA application.</p>
        <div ref={wrap} className="relative ml-auto flex items-center gap-1 text-[13px] print:hidden">
          <button type="button" className="pick" aria-expanded={open === 'filters'} data-testid="open-filters" onClick={() => setOpen(open === 'filters' ? null : 'filters')}><Icon name="filter" />Filters{changed > 0 && <span className="chip bg-ink text-bg">{changed}</span>}</button>
          {s.page !== 'data' && <button type="button" className="pick" aria-expanded={open === 'export'} data-testid="open-export" onClick={() => setOpen(open === 'export' ? null : 'export')}><Icon name="download" />Export</button>}
          {open === 'filters' && <FilterPanel inventory={inventory} onClose={() => setOpen(null)} />}
          {open === 'export' && <ExportMenu onClose={() => setOpen(null)} />}
        </div>
      </div>
    </div>
  )
}
