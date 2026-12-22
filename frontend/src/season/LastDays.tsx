// The days since the archive ends, straight from NASA FIRMS, against the same dates of earlier years. Asked for only on request.
import { useState } from 'react'
import { useApi } from '../api'
import { Steps } from '../atlas/CellMap'
import { Sheet } from '../atlas/Sheet'
import { useWidth } from '../atlas/useWidth'
import { ErrorNote, Loading, Seg } from '../components/ui'
import { insQS, type InsSeries, type NowRes } from '../insights'
import { BANDS } from '../record/rules'
import { longDate } from '../record/seasons'
import { useApp } from '../state'
import { BAND_COLOR } from '../theme'
import { fmtNum } from '../util'
import { lastDaysFinding } from './words'

// Only satellites with at least five complete years behind them can be compared. Terra stopped collecting on 1 December 2026,
// so MODIS is asked for as Aqua alone: a sum of both would look low against years in which both were working.
type Sat = 'N20' | 'SNPP' | 'Aqua'
const SATS: Record<Sat, { name: string; series: InsSeries }> = { N20: { name: 'NOAA-20', series: 'VIIRS_N20' }, SNPP: { name: 'Suomi NPP', series: 'VIIRS_SNPP' }, Aqua: { name: 'Aqua', series: 'MODIS' } }

export function LastDays({ last }: { last: string }) {
  const s = useApp(), health = useApi<{ firms_key_configured?: boolean }>('/api/health').data, [sat, setSat] = useState<Sat>('N20'), [run, setRun] = useState(0)
  const { name, series } = SATS[sat], q = useApi<NowRes>(run && s.aoi !== 'none' ? `/api/insights/now?${insQS({ ...s }, series, last, last, { platforms: sat, days: 10 })}&_run=${run}` : null), d = q.data
  const silent = !!d && d.days_with_record === 0, whole = d?.days.filter((x) => x.state === 'scored' || x.state === 'insufficient history') ?? []
  const title = !d ? `The archive ends on ${longDate(last)}. NASA has the days since` : silent ? `${name} has sent nothing for these ten days` : lastDaysFinding(name, d.window_score, whole[0]?.date ?? d.window.start, whole.at(-1)?.date ?? d.window.end)
  const ask = (next: Sat) => { setSat(next); if (run) setRun(run + 1) }
  return (
    <Sheet title={title} testid="last-days" screenOnly={!d}
      lead={silent ? 'FIRMS returns an empty file for this satellite, here and for ten degrees around. That is a gap in the data. It does not mean that nothing burned.' : 'The last ten days, read from the near-real-time feed of FIRMS when you ask for them. They are provisional and are not stored.'}
      actions={<><Seg label="Satellite" value={sat} onChange={ask} options={(Object.keys(SATS) as Sat[]).map((k) => ({ value: k, label: SATS[k].name }))} />
        <button type="button" className="btn btn-primary" disabled={s.aoi === 'none' || health?.firms_key_configured === false || (run > 0 && !d && !q.error)} onClick={() => setRun(run + 1)}>{run ? 'Read again' : 'Read the last ten days'}</button></>}
      notes={d && <><p>{fmtNum(d.counts.rows_fetched)} rows read from {d.source}. {fmtNum(d.counts.outside_aoi)} lie outside the area and {fmtNum(d.counts.filtered_out)} were removed by the filters.</p>
        <p>A day is compared with the days within 15 days of the same date in earlier complete years of the same satellite. Today is shown but not compared, because its overpasses are not all processed. The feed has no column for the type of heat source, so volcanoes and industry cannot be taken out of it.</p>
        <p>Suomi NPP, NOAA-20 and Aqua have enough complete years behind them to be compared. NOAA-21 does not yet.</p></>}>
      {health?.firms_key_configured === false ? <p className="text-sm text-muted">This copy of PyroSync has no FIRMS key, so it cannot read the feed. In your own installation, set FIRMS_MAP_KEY.</p>
        : s.aoi === 'none' ? <p className="text-sm text-muted">Choose an area first.</p>
          : q.error ? <ErrorNote msg={`FIRMS could not be read: ${q.error}`} />
            : run > 0 && !d ? <div className="held" style={{ minHeight: 230 }}><Loading label={`Reading ${name} from FIRMS`} /></div>
              : d && !silent ? <TenDays d={d} /> : null}
    </Sheet>
  )
}

function TenDays({ d }: { d: NowRes }) {
  const [box, width] = useWidth<HTMLDivElement>(), height = 250, base = height - 40, top = 26, band = width / d.days.length, most = Math.max(1, ...d.days.map((x) => Math.max(x.nrt_detections ?? 0, x.reference_p75 ?? 0)))
  const y = (v: number) => base - (v / most) * (base - top), narrow = band < 74
  return (
    <div>
      <div ref={box} className="w-full" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label="Detections of the last ten days with the usual number of each date">
            {d.days.map((x, i) => {
              const mid = (i + 0.5) * band, w = Math.min(64, band * 0.62), v = x.nrt_detections, open = x.state === 'incomplete'
              return (
                <g key={x.date} fontSize={12}>
                  {v !== null && v > 0 && <rect x={mid - w / 2} y={y(v)} width={w} height={base - y(v)} fill={open ? 'none' : x.band ? BAND_COLOR[x.band] : 'var(--c-edge)'} stroke={open ? 'var(--c-muted)' : 'none'} strokeDasharray="3 3" />}
                  <text x={mid} y={y(Math.max(v ?? 0, v ? 0 : x.reference_median ?? 0)) - 7} textAnchor="middle" fill={v === null ? 'var(--c-muted)' : 'var(--c-ink)'} className="num">{v === null ? 'no data' : fmtNum(v)}</text>
                  {x.reference_median !== undefined && <line x1={mid - w / 2 - 5} x2={mid + w / 2 + 5} y1={y(x.reference_median)} y2={y(x.reference_median)} stroke="var(--c-ink)" strokeWidth={1.5} />}
                  <text x={mid} y={base + 18} textAnchor="middle" fill="var(--c-muted)" className="num">{Number(x.date.slice(8))}{narrow ? '' : ` ${longDate(x.date).split(' ')[1].slice(0, 3)}`}</text>
                  {open && !narrow && <text x={mid} y={base + 34} textAnchor="middle" fill="var(--c-muted)">so far</text>}
                </g>
              )
            })}
            <line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke="var(--c-edge)" />
          </svg>
        )}
      </div>
      <Steps items={BANDS.filter((b) => d.days.some((x) => x.band === b)).map((b) => ({ color: BAND_COLOR[b], label: b }))} unit="The line is the usual number for the date." />
    </div>
  )
}

