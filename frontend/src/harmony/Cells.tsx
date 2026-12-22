// The same test for every cell of the map: a scale that holds for a country need not hold for a district.
import { useMemo, useState } from 'react'
import { useApi } from '../api'
import { CellMap, Steps, cellCentre, type MapCell } from '../atlas/CellMap'
import { Answer, Sheet } from '../atlas/Sheet'
import { Seg } from '../components/ui'
import type { FusionRegions } from '../fusion'
import { filterParams, useApp } from '../state'
import { ratioColor, ratioSteps } from '../theme'
import { fmtNum } from '../util'
import { times } from './verdict'

type Cell = MapCell & FusionRegions['cells'][number]
const NAMES = ['under 0.67', '0.67 to 0.8', '0.8 to 1.25', '1.25 to 1.5', 'over 1.5']

export function Cells({ packed, area }: { packed: FusionRegions; area: string }) {
  const app = useApp(), [size, setSize] = useState(packed.grid_deg), own = size === packed.grid_deg, q = filterParams(app)
  const api = useApi<FusionRegions>(own ? null : `/api/fusion/regions?${q}&grid_deg=${size}&min_days=20`), data = own ? packed : api.data, sum = (data ?? packed).summary, tested = (sum?.within ?? 0) + (sum?.outside ?? 0)
  return (
    <Sheet testid="test-cells" title={sum && tested ? `Seen close up, ${fmtNum(sum.within)} of ${fmtNum(tested)} cells come close to Aqua` : 'No single cell has enough fires to be tested'}
      lead={<>The estimate for {area} divided by what Aqua saw, cell by cell, over the days that no ratio was fitted on. Blue cells come out too low, orange ones too high.{sum?.too_few ? ` ${fmtNum(sum.too_few)} cells with fire on fewer than 20 days are left out.` : ''}</>}
      actions={<Seg label="Cell size" value={size} onChange={setSize} options={[{ value: 0.5, label: '0.5°' }, { value: 1, label: '1°' }, { value: 2, label: '2°' }]} />}
      notes={<p>Ratios of the whole area are used in every cell. A cell far from 1 means that the satellites see this place differently, for example because small or short fires are common there. Use the harmonized index for totals of areas that pass their own test, and the original counts for single places.</p>}>
      <Answer q={own ? { data: packed, error: null } : api} what="The cells" height={420}>{(d) => <Map d={d} size={size} />}</Answer>
    </Sheet>
  )
}

function Map({ d, size }: { d: FusionRegions; size: number }) {
  const cells = useMemo<Cell[]>(() => d.cells.filter((c) => c.status !== 'too_few' && (c.ratio !== null || c.fusion > 0)).map((c) => ({ ...c, color: ratioColor(c.ratio ?? Infinity) })), [d])
  if (!cells.length) return <p className="text-sm text-muted">No cell of this size has 20 days with fire in the test period.</p>
  return (
    <>
      <div className="mb-4"><Steps unit="Estimate divided by Aqua" items={ratioSteps().map((color, i) => ({ color, label: NAMES[i] }))} /></div>
      <CellMap cells={cells} size={size} label={`Estimate without Aqua divided by the count of Aqua in cells of ${size} degrees`} testid="test-map"
        tip={(c) => { const [x, y] = cellCentre(c, size); return <>{c.ratio === null ? 'Aqua saw nothing here' : `${times(c.ratio)} what Aqua saw`}<br />Aqua {fmtNum(c.aqua)}, estimate {fmtNum(c.fusion)}<br />{fmtNum(c.active_days)} days with fire<br /><span className="text-muted">{Math.abs(y).toFixed(1)}° {y < 0 ? 'S' : 'N'}, {x.toFixed(1)}° E</span></> }} />
    </>
  )
}
