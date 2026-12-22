// The chosen day in numbers: the value, what is usual for the date, and what each satellite reported.
import { useEffect, useState } from 'react'
import { DayTable } from '../components/DayTable'
import { ErrorNote, Icon, Loading } from '../components/ui'
import { useDaily } from '../hooks'
import { loadDaily } from '../record/client'
import type { DailyTotals } from '../record/format'
import { PLATFORMS } from '../record/orbit'
import { longDate, usualFor, weekdayName } from '../record/seasons'
import type { RecordSeries } from '../record/usePacked'
import { SENSOR_NAME } from '../stage/colours'
import { PageLink } from '../components/PageLink'
import { useApp } from '../state'
import { SERIES_COLOR } from '../theme'
import { diffDays, fmtNum } from '../util'
import { amount, nounOf } from './words'

export function DayFacts({ rec, flag }: { rec: RecordSeries; flag?: string }) {
  const s = useApp(), v = rec.values?.[diffDays(rec.start, s.date)], usual = rec.values ? usualFor(rec.start, rec.values, s.date) : null, known = v !== undefined && !Number.isNaN(v)
  const times = known && usual && usual.median > 0 ? v / usual.median : null
  return (
    <div data-testid="day-details" aria-live="polite">
      <h3 className="text-[15px] font-bold">{weekdayName(s.date)}, {longDate(s.date)}</h3>
      <p className="display num mt-3 text-[2.75rem] leading-none">{!rec.values ? <span className="spinner inline-block" /> : known ? amount(v, s.metric) : 'Unknown'}</p>
      <p className="mt-2 text-sm text-muted">{known ? nounOf(s.series, s.metric) : 'No satellite of this series has a record of this day. It is not counted as zero.'}</p>
      {usual && <p className="mt-4 text-sm leading-relaxed">Usual for this date: <b className="num">{amount(usual.median, s.metric)}</b>{times !== null && (times >= 1.25 || times < 0.8) && <>, so this day had {times >= 1.25 ? <>{fmtNum(times, times < 10 ? 1 : 0)} times that</> : <>{fmtNum(times * 100)}% of it</>}</>}. <span className="text-muted">Median of the days within a week of the date in {usual.years} other years.</span></p>}
      {flag && <p className="mt-4 flex gap-2 text-sm leading-relaxed"><Icon name="flag" className="mt-1 h-3.5 w-3.5 shrink-0 text-flag" /><span><b>Part of a period of elevated activity.</b> <span className="text-muted">{flag}</span></span></p>}
      {rec.packed && <BySatellite />}
      <PageLink className="btn mt-5" to={{ page: 'explore', surface: 'globe', frameMode: 1 }}>See this day on the globe</PageLink>
      <BySensor />
    </div>
  )
}

function BySatellite() {
  const s = useApp(), region = s.aoi.slice(7), [all, setAll] = useState<{ region: string; d: DailyTotals } | null>(null)
  useEffect(() => { let on = true; loadDaily(region).then((d) => on && setAll({ region, d }), () => {}); return () => { on = false } }, [region])
  const i = diffDays('2000-11-01', s.date), d = all?.region === region ? all.d : null, max = d ? Math.max(1, ...PLATFORMS.map((p) => d.detections[p][i] ?? 0)) : 1
  return (
    <table className="mt-5 w-full text-sm">
      <caption className="sr-only">Detections of this day by satellite</caption>
      <tbody>{PLATFORMS.map((p, k) => {
        const has = !!d && !!(d.known[i] & (1 << k)), n = d?.detections[p][i] ?? 0
        return (
          <tr key={p} className="border-t border-line">
            <th scope="row" className="w-24 py-1.5 text-left font-normal">{SENSOR_NAME[p]}</th>
            <td className="py-1.5"><span aria-hidden className="block h-1.5" style={{ width: `${has ? Math.max(n > 0 ? 1 : 0, (n / max) * 100) : 0}%`, background: SERIES_COLOR[p] }} /></td>
            <td className="num w-20 py-1.5 text-right">{!d ? '' : has ? fmtNum(n) : <span className="text-muted">no record</span>}</td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

/** Cells and fire power need the analysis server, so they are asked for only when somebody wants them. */
function BySensor() {
  const [open, setOpen] = useState(false)
  return (
    <details className="mt-4 text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="inline-flex list-none py-1 underline decoration-line underline-offset-4 hover:decoration-ink [&::-webkit-details-marker]:hidden">Cells and fire power by sensor</summary>
      {open && <div className="mt-2"><SensorTable /></div>}
    </details>
  )
}

function SensorTable() {
  const daily = useDaily()
  if (daily.error) return <ErrorNote msg={`The sensor table could not be loaded: ${daily.error}`} />
  if (!daily.data) return <Loading label="Asking the analysis server" />
  const f = daily.data.filter_disclosure
  return <><DayTable daily={daily.data} /><p className="mt-2 text-[13px] leading-relaxed text-muted">Filters: {String(f.modis_quality)}; {String(f.viirs_quality)}; types {f.types_included.join(', ')}.</p></>
}
