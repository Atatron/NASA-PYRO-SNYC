// Detections, cells and fire power of the chosen day by sensor: from the analysis server.
import type { Daily } from '../api'
import { useApp } from '../state'
import { SERIES_COLOR, SERIES_SHORT, STATUS_LABEL, fmtNum } from '../util'
import { StatusSwatch } from './ui'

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
