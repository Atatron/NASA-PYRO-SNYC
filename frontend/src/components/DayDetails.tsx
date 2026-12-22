// Per-sensor numbers of the chosen day and the periods of elevated activity: from the analysis server.
import type { Daily } from '../api'
import { useDaily, useElevated } from '../hooks'
import { useApp } from '../state'
import { SERIES_COLOR, SERIES_SHORT, STATUS_LABEL, fmtDate, fmtNum } from '../util'
import { ElevatedList } from './Elevated'
import { ErrorNote, Info, Loading, StatusSwatch } from './ui'

const WAKING = 'Waking the analysis server. The first request in a while takes up to 20 seconds.'

export function DayTable({ daily }: { daily: Daily }) {
  const date = useApp((s) => s.date), series = useApp((s) => s.series), i = daily.dates.indexOf(date)
  if (i < 0) return <p className="text-xs text-muted">This day lies outside the analysis range.</p>
  const modis = daily.series.MODIS, chosen = daily.series[series], removed = chosen?.unfiltered[i] ? chosen.unfiltered[i] - (chosen.detections[i] ?? 0) : 0
  return (
    <>
      <table className="data compact text-xs" data-testid="day-table">
        <thead><tr><th>Sensor</th><th className="text-right">Detections</th><th className="text-right">Cells</th><th className="text-right" title="Largest fire radiative power, MW">Max MW</th></tr></thead>
        <tbody>{Object.entries(daily.series).map(([k, v]) => (
          <tr key={k} title={`${SERIES_SHORT[k]}: ${daily.status_doc[v.status[i]] ?? v.status[i]}`}>
            <td className="whitespace-nowrap"><span className="mr-1.5 inline-flex align-middle"><StatusSwatch status={v.status[i]} color={SERIES_COLOR[k]} /></span>{k === 'UNION' ? 'Any of them' : SERIES_SHORT[k]}<span className="sr-only"> ({STATUS_LABEL[v.status[i]] ?? v.status[i]})</span></td>
            <td className="num text-right">{k === 'UNION' ? 'not summed' : fmtNum(v.detections[i])}</td><td className="num text-right">{fmtNum(v.cells[i])}</td><td className="num text-right">{k === 'UNION' ? '' : fmtNum(v.frp_max[i], 1)}</td>
          </tr>))}</tbody>
      </table>
      {modis && <p className="mt-1.5 text-xs text-muted">MODIS: Terra {fmtNum(modis.terra?.[i] ?? 0)}, Aqua {fmtNum(modis.aqua?.[i] ?? 0)}. {removed > 0 ? `The filters removed ${fmtNum(removed)} ${SERIES_SHORT[series]} records.` : ''}</p>}
    </>
  )
}

export function DayDetails() {
  const s = useApp(), daily = useDaily(), el = useElevated()
  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 text-sm font-bold">{fmtDate(s.date)}, sensor by sensor<Info>One UTC day, whatever the window on the map. Square: colour of the sensor when it recorded detections, grey for a reported zero, hatched for unknown coverage, dashed outside its record.</Info></h2>
        {daily.data ? <DayTable daily={daily.data} /> : daily.error ? <ErrorNote msg={daily.error} /> : <Loading label={WAKING} />}
      </section>
      <section>
        <h2 className="mb-1 text-sm font-bold">Periods of elevated activity<Info>A rule applied to the chosen series over the analysis range, described below. Select a period to go to its last day. It describes the record and is not a warning.</Info></h2>
        <p className="mb-2 text-xs text-muted" data-testid="elevated-summary">{el.data ? (el.data.unavailable ? 'Not available for this selection' : `${el.data.periods.length} period(s)`) : el.error ? '' : WAKING} {SERIES_SHORT[s.series]}, {s.start} to {s.end}</p>
        <div data-testid="elevated-box"><ElevatedList q={el} compact /></div>
      </section>
    </div>
  )
}
