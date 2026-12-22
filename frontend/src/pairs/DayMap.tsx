// One day of a comparison on the map: what each sensor counted, where they met, and what the equation gives.
import { useMemo, useState } from 'react'
import { useApi } from '../api'
import { CellMap, Steps, type MapCell } from '../atlas/CellMap'
import { Answer } from '../atlas/Sheet'
import { Seg } from '../components/ui'
import type { HMap, MapCell as Counted } from '../harmonization'
import { useApp } from '../state'
import { estRamp, ramp, rampBins, rampColor } from '../theme'
import { fmtDate, fmtNum } from '../util'

type Shown = 'viirs' | 'modis' | 'estimate'
type Cell = MapCell & Counted
const valueOf = (c: Counted, s: Shown) => (s === 'estimate' ? c.value_cal ?? 0 : c[s])

export function DayMap({ query, days }: { query: string; days: [string, string] }) {
  const app = useApp(), [chosen, setChosen] = useState<string | null>(null), [shown, setShown] = useState<Shown>('viirs'), day = chosen ?? (app.date < days[0] ? days[0] : app.date > days[1] ? days[1] : app.date)
  const q = useApi<HMap>(`/api/harmonization/map?${query}&date=${day}&mode=1&scope=all&err_grid=0.5&min_n=20`), known = q.data?.suggested_days, better = known ? [...known.held_out, ...known.training].filter((d) => d.date !== day).sort((a, b) => b.pairs - a.pairs).slice(0, 4) : []
  return (
    <div data-testid="pair-day">
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="text-[13px] text-muted">Day (UTC)<input type="date" className="field mt-1 block" value={day} min={days[0]} max={days[1]} onChange={(e) => e.target.value && setChosen(e.target.value)} /></label>
        <Seg label="Shown on the map" value={shown} onChange={setShown} options={[{ value: 'viirs', label: 'VIIRS' }, { value: 'modis', label: 'MODIS' }, { value: 'estimate', label: 'Estimate' }]} />
        {better.length > 0 && <p className="text-[13px] leading-relaxed text-muted">Days with many pairs: {better.map((d, i) => <span key={d.date}>{i > 0 && ', '}<button type="button" className="link text-ink" onClick={() => setChosen(d.date)}>{fmtDate(d.date)}</button> ({fmtNum(d.pairs)})</span>)}</p>}
      </div>
      <Answer q={q} what="The map of this day" height={420}>{(d) => <OneDay d={d} shown={shown} />}</Answer>
    </div>
  )
}

function OneDay({ d, shown }: { d: HMap; shown: Shown }) {
  const colours = shown === 'estimate' ? estRamp() : ramp(), top = useMemo(() => d.cells.reduce((m, c) => Math.max(m, valueOf(c, shown)), 0), [d, shown])
  const cells = useMemo<Cell[]>(() => d.cells.filter((c) => valueOf(c, shown) > 0).map((c) => ({ ...c, color: rampColor(valueOf(c, shown), top, shown === 'estimate' ? estRamp() : ramp()) })), [d, shown, top]), t = d.totals, bins = rampBins(top)
  return (
    <>
      <p className="mb-4 max-w-[76ch] text-sm leading-relaxed text-muted">{fmtDate(d.window.date)}: MODIS {fmtNum(t.modis)}, VIIRS {fmtNum(t.viirs)} detections. {t.pairs ? `${fmtNum(t.pairs)} cells were seen by both within the chosen time.` : 'The two were never close enough in time on this day.'} {shown === 'estimate' && 'The estimate is the equation applied to every VIIRS event.'}</p>
      {cells.length > 0 && <div className="mb-4"><Steps unit={shown === 'estimate' ? 'Estimated MODIS detections' : 'Detections'} items={[1, 3, 5, 7].map((i) => ({ color: colours[i], label: `from ${fmtNum(bins[i], bins[i] < 10 ? 1 : 0)}` }))} /></div>}
      <CellMap cells={cells} size={d.model.grid_deg} label={`${shown === 'estimate' ? 'Estimate' : shown.toUpperCase()} on ${fmtDate(d.window.date)}`} testid="pair-day-map"
        tip={(c) => <>MODIS {fmtNum(c.modis)}<br />VIIRS {fmtNum(c.viirs)}<br />Estimate {c.value_cal === null ? 'n/a' : c.value_cal.toFixed(1)}{c.pairs > 0 && <><br />{fmtNum(c.pairs)} {c.pairs === 1 ? 'pair' : 'pairs'}{c.dt_median !== null && `, ${fmtNum(c.dt_median)} min apart`}</>}</>} />
    </>
  )
}
