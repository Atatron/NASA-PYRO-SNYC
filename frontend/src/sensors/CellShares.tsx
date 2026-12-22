// How many of all cells with fire one sensor finds by itself.
import { SERIES_COLOR } from '../theme'
import { fmtNum } from '../util'
import type { Shares } from './side'

const ROW = 'grid grid-cols-[minmax(0,1fr)_3.5rem_4.5rem] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[11rem_minmax(0,1fr)_3.5rem_4.5rem]'

export function CellShares({ s }: { s: Shares }) {
  return (
    <div role="table" aria-label="Share of all cells with fire that each sensor found" className="max-w-[60rem] text-sm" data-testid="cell-shares">
      <div role="row" className={`${ROW} pb-2 text-[13px] text-muted`}><span role="columnheader">Sensor</span><span role="columnheader" className="text-right sm:col-span-2 sm:text-left">Found</span><span role="columnheader" className="text-right">At night</span></div>
      {s.each.map((e) => (
        <div role="row" key={e.key} className={`${ROW} border-t border-line py-3`}>
          <span role="rowheader" className="font-bold">{e.name}</span>
          <span aria-hidden className="relative h-5 min-w-0 bg-soft max-sm:order-last max-sm:col-span-3"><span className="absolute inset-y-0 left-0" style={{ width: `${e.share * 100}%`, background: SERIES_COLOR[e.key] }} /></span>
          <b role="cell" className="num text-right">{Math.round(e.share * 100)}%</b>
          <span role="cell" className="num text-right text-muted">{e.night === null ? 'n/a' : `${fmtNum(e.night * 100)}%`}</span>
        </div>
      ))}
    </div>
  )
}
