// What the satellites report before anything is put on one scale.
import { useMemo, useState } from 'react'
import type { Region } from '../api'
import { Answer, Finding, Page, Sheet, WhenNear } from '../atlas/Sheet'
import { Seg } from '../components/ui'
import { shortName } from '../globe/area'
import { useDaily } from '../hooks'
import { Pairs } from '../pairs/Pairs'
import { SAT_NAME } from '../past/WholeRecord'
import { useSatellites } from '../record/usePacked'
import { useApp } from '../state'
import { diffDays, fmtDate, fmtNum, keep } from '../util'
import { CellShares } from './CellShares'
import { ORDER, shares, sideFinding, sides } from './side'
import { Strips } from './Strips'

export function Sensors({ regions }: { regions: Region[] }) {
  const { aoi, start, end } = useApp(), sat = useSatellites(), named = regions.find((r) => r.id === aoi), area = named ? shortName(named.name) : aoi === 'none' ? 'The whole archive' : 'This area'
  return (
    <Page testid="sensors">
      <Answer q={{ data: sat && !sat.error ? sat : null, error: sat?.error ?? null }} what="The counts of the satellites" height={620}>{(s) => <Side key={`${start}${end}`} s={s} area={area} />}</Answer>
      <Pairs area={area} />
    </Page>
  )
}

function Side({ s, area }: { s: NonNullable<ReturnType<typeof useSatellites>>; area: string }) {
  const { start, end } = useApp(), [own, setOwn] = useState(false)
  const all = useMemo(() => sides([...s.each].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)), SAT_NAME, diffDays(s.start, start), diffDays(s.start, end)), [s, start, end])
  return (
    <>
      <Finding lead={<>Detections in {area === 'The whole archive' || area === 'This area' ? area.toLowerCase() : area} from {fmtDate(start)} to {fmtDate(end)}, each satellite by itself. The comparison uses days that both have a record of. VIIRS finds smaller fires than MODIS, and Terra passes in the morning, so these counts cannot be added up or joined into one record as they are.</>}>{keep(sideFinding(all))}</Finding>
      <Sheet open testid="side" title={own ? 'Their peaks fall on the same days' : 'Five records of the same fires'.replace('Five', ['No', 'One', 'Two', 'Three', 'Four', 'Five'][all.length] ?? String(all.length)).replace('One records', 'One record')} lead={own ? 'Every strip has its own scale here: compare when fires were seen, not how many.' : 'All strips have the same scale. Days without a record are dotted.'}
        actions={<Seg label="Scale of the strips" value={own ? 'own' : 'same'} onChange={(v) => setOwn(v === 'own')} options={[{ value: 'same', label: 'Same scale' }, { value: 'own', label: 'Own scale' }]} />}
        notes={<p>A detection is one pixel in which the satellite found a fire, so one large fire gives many. Day and night passes are counted together. A day without a record is a day for which FIRMS lists nothing from that satellite, although it lists other days around it.</p>}>
        <Strips all={all} start={start} own={own} />
      </Sheet>
      {all.length > 1 && <WhenNear height={360}><Overlap /></WhenNear>}
    </>
  )
}

function Overlap() {
  const q = useDaily(), grid = useApp((s) => s.grid), found = q.data ? shares(q.data, SAT_NAME) : null, best = found && [...found.each].sort((a, b) => b.share - a.share)[0]
  if (found && (found.each.length < 2 || !found.union)) return null
  return (
    <Sheet testid="overlap" title={best ? `The best single sensor finds ${Math.round(best.share * 100)}% of the cells with fire` : 'How many of all cells with fire one sensor finds'}
      lead={found ? <>In these days {fmtNum(found.union)} cells of {grid}° had a fire that at least one sensor saw, counted once per day. The counts of all sensors add up to {fmtNum(found.sum)}, {(found.sum / found.union).toFixed(1)} times as many, because they often report the same cell.</> : 'Cells that several sensors report on the same day count once.'}>
      <Answer q={{ data: found, error: q.error }} what="The share of every sensor" height={240}>{(d) => <CellShares s={d} />}</Answer>
    </Sheet>
  )
}
