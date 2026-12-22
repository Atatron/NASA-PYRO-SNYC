// Where the equation misses by how much, on pairs it was not fitted on.
import { useMemo } from 'react'
import { CellMap, Steps, cellCentre, type MapCell } from '../atlas/CellMap'
import type { ErrCell, HErrors } from '../harmonization'
import { errRamp } from '../theme'
import { fmtNum } from '../util'
import { classOf, edges } from './words'

type Cell = MapCell & ErrCell
const STEP = [1, 3, 4, 5, 7]

export function ErrorMap({ e }: { e: HErrors }) {
  const at = useMemo(() => edges(e.cells.flatMap((c) => (c.status === 'validated' && c.mae_cal !== null ? [c.mae_cal] : []))), [e])
  const cells = useMemo<Cell[]>(() => e.cells.filter((c) => c.status === 'validated' && c.mae_cal !== null).map((c) => ({ ...c, color: errRamp()[STEP[classOf(c.mae_cal!, at)]] })), [e, at])
  if (!cells.length) return <p className="text-sm text-muted">No cell has {e.min_n} test pairs.</p>
  return (
    <>
      <div className="mb-4"><Steps unit={`Mean miss, ${e.unit.replace(/\s*\(.*\)/, '')}`} items={[...at, Infinity].map((x, i) => ({ color: errRamp()[STEP[i]], label: i === 0 ? `under ${x}` : x === Infinity ? `from ${at[at.length - 1]}` : `${at[i - 1]} to ${x}` }))} /></div>
      <CellMap cells={cells} size={e.error_grid_deg} label={`Mean miss of the equation in cells of ${e.error_grid_deg} degrees`} testid="error-map"
        tip={(c) => { const [x, y] = cellCentre(c, e.error_grid_deg); return <>Equation misses by {c.mae_cal!.toFixed(2)}<br />VIIRS count as it is by {c.mae_unadj?.toFixed(2) ?? 'n/a'}<br />{fmtNum(c.n_test)} test pairs<br /><span className="text-muted">{Math.abs(y).toFixed(2)}° {y < 0 ? 'S' : 'N'}, {x.toFixed(2)}° E</span></> }} />
    </>
  )
}
