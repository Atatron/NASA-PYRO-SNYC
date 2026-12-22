// Where fire comes back year after year, and where the last weeks were unusual, on one map.
import { useMemo, useState } from 'react'
import { CellMap, Steps, cellCentre, cellKey } from '../atlas/CellMap'
import { Answer, Sheet } from '../atlas/Sheet'
import { count, detections, nounOf, span } from '../atlas/words'
import { FileLink } from '../components/FileLink'
import { Seg } from '../components/ui'
import { visitPlace } from '../globe/actions'
import { cellWindow, insQS, squareOf, type CellAnomaly, type InsSeries, type Recurrence } from '../insights'
import { useAnswer } from '../record/answers'
import { BANDS } from '../record/rules'
import { useApp } from '../state'
import { BAND_COLOR, ramp } from '../theme'
import { fmtNum } from '../util'

const place = ([lon, lat]: [number, number]) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${lon.toFixed(2)}° E`

export function Where({ asOf, series }: { asOf: string; series: InsSeries }) {
  const s = useApp(), [mode, setMode] = useState<'again' | 'now'>('again'), [days, setDays] = useState<7 | 30 | 90>(30), [pick, setPick] = useState<{ key: string; name: string } | null>(null)
  const grid = squareOf(s.aoi), km = grid === 0.25 ? 28 : 11, year = `${asOf.slice(0, 4)}-01-01`, [a, b] = cellWindow(asOf, days)
  const again = useAnswer<Recurrence>(mode === 'again' ? `/api/insights/recurrence?${insQS(s, series, year, asOf, { grid, chronic_share: 0.4 })}` : null), now = useAnswer<CellAnomaly>(mode === 'now' ? `/api/insights/anomaly_cells?${insQS(s, series, a, b, { grid })}` : null)
  const q = mode === 'again' ? again : now, n = again.data?.n_eligible_years ?? 0, every = again.data?.histogram.find((h) => h.fire_years === n)?.cells ?? 0
  const high = now.data?.cells.filter((c) => c.band === 'exceptional' || c.band === 'well above normal').length ?? 0
  const title = mode === 'again'
    ? again.data?.available ? (every ? `Fire came back to ${count(every, 'place')} in every one of ${n} years` : `In ${fmtNum(again.data.chronic_cells)} of ${fmtNum(again.data.cells_total)} places with fire, it came back in at least 4 years of 10`) : 'Where fire comes back year after year'
    : now.data?.available ? `In the last ${days} days on record, ${count(high, 'place')} had far more fire than usual` : `Where the last ${days} days were unusual`
  const exports = (fmt: string) => `/api/export/hotspots.${fmt}?${insQS(s, series, year, asOf, { grid })}&top=200`
  return (
    <Sheet title={title} testid="where"
      lead={<>A place is a square of {grid}° on the map, {km} km wide. {mode === 'again' ? `Counted from ${nounOf(series === 'FUSED' ? 'MODIS' : series, 'detections').replace('MODIS', series === 'FUSED' ? 'Aqua' : 'MODIS')} in years with a record of at least 80% of the days.` : `${span(a, b)} against the same days of earlier years.`}</>}
      actions={<><Seg label="What the map shows" value={mode} onChange={(v) => { setMode(v); setPick(null) }} options={[{ value: 'again', label: 'Coming back' }, { value: 'now', label: 'Unusual now' }]} />
        {mode === 'now' && <Seg label="Days compared" value={days} onChange={setDays} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />}</>}
      notes={<>{series === 'FUSED' && <p>The map of the harmonized series uses MODIS on Aqua, its reference sensor, so that satellites with different pixels are never mixed inside one cell.</p>}
        <p>Coming back: in how many complete years a cell had at least one detection. Unusual now: the detections of the cell in the chosen days against the same days in earlier years, on a logarithmic scale by median and median deviation. A cell that never burned needs several detections before it counts as unusual.</p>
        <p>A cell is a grid square, not the exact place of a fire. Steady industrial heat can remain among the vegetation fires.</p>
        <p>The 200 places where fire comes back most often: <FileLink className="link text-ink" href={exports('csv')}>CSV</FileLink>, <FileLink className="link text-ink" href={exports('geojson')}>GeoJSON</FileLink>, <FileLink className="link text-ink" href={exports('kml')}>KML</FileLink>.</p></>}>
      <Answer<Recurrence | CellAnomaly> q={q} height={420} what="The map">{(d) => d.available
        ? mode === 'again' ? <Again d={d as Recurrence} pick={pick?.key ?? null} onPick={(key, name) => setPick({ key, name })} /> : <Now d={d as CellAnomaly} pick={pick?.key ?? null} onPick={(key, name) => setPick({ key, name })} />
        : <p className="text-sm text-muted">{d.reason}</p>}</Answer>
      {pick && <Chosen name={pick.name} at={cellCentre({ ci: Number(pick.key.split('_')[0]), cj: Number(pick.key.split('_')[1]) }, q.data?.grid_size ?? grid)} size={q.data?.grid_size ?? grid} km={km}>
        {again.data?.cells.filter((c) => cellKey(c) === pick.key).map((c) => <span key="r">fire in {c.fire_years} of {n} years, first in {c.first_year}, last in {c.last_year}, {detections(c.detections)} in all.</span>)}
        {now.data?.cells.filter((c) => cellKey(c) === pick.key).map((c) => <span key="a">{detections(c.value)}, usual {fmtNum(c.reference_median, 1)}: {c.band}.</span>)}
      </Chosen>}
    </Sheet>
  )
}

function Chosen({ name, at, size, km, children }: { name: string; at: [number, number]; size: number; km: number; children: React.ReactNode }) {
  return <p className="mt-3 text-sm" aria-live="polite"><b>{name ? `${name}, ` : ''}{place(at)}:</b> {children} <button type="button" className="link" onClick={() => visitPlace(at[0], at[1], size, km * 5)}>See this place on the globe</button></p>
}

interface MapProps<T> { d: T; pick: string | null; onPick: (key: string, name: string) => void }
function Again({ d, pick, onPick }: MapProps<Recurrence>) {
  const r = ramp(), n = d.n_eligible_years, step = (years: number) => (years >= n ? r.length - 1 : Math.min(r.length - 2, Math.floor(((years - 1) / Math.max(1, n - 1)) * (r.length - 1)))) // the last step is only for places with fire in every year
  const edges = r.map((color, i) => { const own = Array.from({ length: n }, (_, k) => k + 1).filter((y) => step(y) === i); return { color, label: own.length ? (own[0] === own.at(-1) ? String(own[0]) : `${own[0]} to ${own.at(-1)}`) : '' } }).filter((e) => e.label)
  return <><CellMap cells={d.cells} paint={(c) => ramp()[step(c.fire_years)]} size={d.grid_size} picked={pick} testid="cell-map" label={`Years with fire per cell of ${d.grid_size}°`} tip={(c) => <>fire in {c.fire_years} of {n} years<br />{detections(c.detections)}</>} onPick={(c, name) => onPick(cellKey(c), name)} />
    <div className="mt-3"><Steps items={edges} unit={`Years with fire, of ${n}`} /></div></>
}
function Now({ d, pick, onPick }: MapProps<CellAnomaly>) {
  const cells = useMemo(() => [...d.cells].sort((x, y) => x.z - y.z), [d])
  return <><CellMap cells={cells} paint={(c) => BAND_COLOR[c.band]} size={d.grid_size} picked={pick} testid="cell-map" label={`Cells of ${d.grid_size}° against the same days in earlier years`} tip={(c) => <>{detections(c.value)}, usual {fmtNum(c.reference_median, 1)}<br />{c.band}</>} onPick={(c, name) => onPick(cellKey(c), name)} />
    <div className="mt-3"><Steps items={BANDS.map((b) => ({ color: BAND_COLOR[b], label: `${b}, ${fmtNum(d.cells.filter((c) => c.band === b).length)}` }))} unit="Places" /></div></>
}
