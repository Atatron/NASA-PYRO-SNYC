// The day behind the picture: what each satellite saw, the strongest fires and the period that the day belongs to.
import { useEffect, useMemo, useState } from 'react'
import { span } from '../../atlas/words'
import { loadOutlines } from '../../record/client'
import { frpMW } from '../../record/format'
import { critical } from '../../record/rules'
import { dayAndMonth } from '../../record/seasons'
import { useRecord } from '../../record/usePacked'
import { SENSOR_DARK, SENSOR_NAME } from '../../stage/colours'
import { describeFire, type FireHit } from '../../stage/pick'
import { useApp } from '../../state'
import { fmtNum } from '../../util'
import { useView } from '../../workspace'
import { dateOfHit, selectFire } from '../actions'
import { shortName } from '../area'
import { windowStart } from '../columns'
import { current } from '../current'
import { useGlobe } from '../store'
import { distOf } from '../surface'
import { clock } from '../time'
import { dayNumbers, type DayNumbers as Numbers } from './dayNumbers'

const megawatts = (v: number) => fmtNum(Number(v.toPrecision(2)), v < 10 ? 1 : 0) // the packed record keeps steps of 4.6 %, so more digits would be made up

export function DayPanel() {
  const date = useApp((s) => s.date), mode = useApp((s) => s.frameMode), counts = useGlobe((s) => s.counts), manifest = useGlobe((s) => s.manifest) ?? null
  // the records live outside the store; new counts say that they changed
  const all = useMemo(() => (counts && current.days && manifest ? dayNumbers(current.days, manifest) : null), [counts, manifest])
  return (
    <div className="space-y-6 text-[13px]">
      <section>
        <h2 className="display pr-10 text-lg leading-tight">{span(windowStart(date, mode), date)} in numbers</h2>
        {all ? <Table all={all} /> : <p className="mt-3 text-muted">{manifest ? 'Loading the records of this day.' : 'Not available for data that was imported here. The counts at the left still hold.'}</p>}
      </section>
      {all && all.strongest.length > 0 && <Strongest all={all} />}
      <CriticalPeriod />
    </div>
  )
}

function Table({ all }: { all: Numbers }) {
  const range = useGlobe((s) => s.manifest!.frp)
  return (
    <>
      <table className="data compact mt-3" data-testid="day-table">
        <thead><tr><th>Satellite</th><th className="text-right">Detections</th><th className="text-right">Cells</th><th className="text-right">Night</th><th className="text-right">Top MW</th></tr></thead>
        <tbody>
          {all.each.map((e) => (
            <tr key={e.platform}>
              <td className="whitespace-nowrap"><span aria-hidden className="mr-2 inline-block h-2.5 w-2.5" style={{ background: SENSOR_DARK[e.platform] }} />{SENSOR_NAME[e.platform]}</td>
              <td className="num text-right font-bold">{fmtNum(e.n)}</td><td className="num text-right">{fmtNum(e.cells)}</td><td className="num text-right">{e.n ? `${Math.round((e.night / e.n) * 100)}%` : ''}</td>
              <td className="num text-right">{e.strongest < 0 ? '' : megawatts(frpMW(current.days!.obs[e.strongest * 4], range))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2.5 leading-relaxed text-muted">{all.cells === 0 ? 'No satellite recorded a fire inside the area, with the present filters.' : <>Together they mark {fmtNum(all.cells)} cells of 0.1°, about 11 km wide. In {fmtNum(all.single)} of them only one satellite saw fire. The detections are not added up, because several satellites often see the same fire.</>}</p>
    </>
  )
}

function Strongest({ all }: { all: Numbers }) {
  const manifest = useGlobe((s) => s.manifest)!, date = useApp((s) => s.date), mode = useApp((s) => s.frameMode), hit = useGlobe((s) => s.hit), names = useProvinces()
  const fires = useMemo(() => all.strongest.map((i) => describeFire(current.days!, manifest, i)), [all, manifest])
  const show = (h: FireHit) => { current.surface?.visit({ lon: h.lon, lat: h.lat, dist: distOf(70), bearing: 0, pitch: 0 }); selectFire(current.surface, h) }
  return (
    <section>
      <h2 className="font-bold">Strongest fires</h2>
      <ol className="mt-1.5 border-b border-line" data-testid="strongest">
        {fires.map((h) => (
          <li key={h.index} className="border-t border-line">
            <button type="button" aria-pressed={hit?.index === h.index} onClick={() => show(h)} className="grid w-full grid-cols-[5.25rem_1fr] items-baseline gap-x-3 py-2 text-left hover:bg-hover active:bg-soft aria-pressed:bg-soft">
              <span className="num text-right font-bold">{megawatts(h.frp)} MW</span>
              <span className="min-w-0">{names[manifest.provinces[h.province - 1] ?? ''] ?? 'At sea or abroad'}
                <span className="num block text-xs text-muted">{SENSOR_NAME[h.platform]}, {mode > 1 && `${dayAndMonth(dateOfHit(h, date, current.days?.last ?? 0))}, `}{clock(h.minute)} UTC</span></span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs leading-relaxed text-muted">By the radiative power of a single pixel. Pixels closer than 8 km count as one fire here.</p>
    </section>
  )
}

function useProvinces(): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => { loadOutlines().then((o) => setNames(Object.fromEntries(o.map((r) => [r.id, shortName(r.name)]))), () => { /* the list then shows no province */ }) }, [])
  return names
}

/** The run of high days that holds the chosen date, by the rule of the season page. Only for areas whose record is packed. */
function CriticalPeriod() {
  const date = useApp((s) => s.date), rec = useRecord('FUSED'), { packed, values, start } = rec
  const crit = useMemo(() => (packed && values ? critical(start, values, useApp.getState().dataRange?.[1] ?? date, 90) : null), [packed, values, start, date])
  if (!crit) return null
  const now = crit.periods.find((p) => p.start <= date && date <= p.end), year = Number(date.slice(0, 4)), largest = crit.periods.find((p) => p.year === year)
  const open = () => { useView.getState().set({ year, insView: 'tracker' }); useApp.getState().set({ page: 'insights' }) }
  return (
    <section data-testid="critical-now">
      <h2 className="font-bold">{now ? 'Inside a critical period' : 'Outside the critical periods'}</h2>
      <p className="mt-1.5 leading-relaxed text-muted">{now
        ? <><span className="text-ink">{span(now.start, now.end)}</span>: {now.days} days in a row on which the harmonized index stayed above nine in ten days of the other years. Its highest day was {dayAndMonth(now.peakDate)} with {fmtNum(now.peak)}.</>
        : largest ? <>The largest one of {year} ran from {span(largest.start, largest.end)}, {largest.days} days.</> : <>{year} had none: no three days in a row were above nine in ten days of the other years.</>}</p>
      <button type="button" className="link tap mt-2 py-1" onClick={open}>How the season of {year} went</button>
    </section>
  )
}
