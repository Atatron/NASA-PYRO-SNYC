// Every province with its own years beside each other. Choosing one turns the page to it.
import { useEffect, useMemo, useState } from 'react'
import { Sheet } from '../atlas/Sheet'
import { chooseArea } from '../components/AreaSelect'
import { ErrorNote, Loading } from '../components/ui'
import { loadDaily, loadOutlines } from '../record/client'
import type { Manifest } from '../record/format'
import { dayAndMonth, ordinal } from '../record/seasons'
import { ramp } from '../theme'
import { cls, fmtFine, fmtNum } from '../util'
import { inOrder, provinceFinding, provinceRows, type Order, type Province } from './provinceRows'

type Loaded = Parameters<typeof provinceRows>[0]
const HEADS: { by: Order; label: (year: number) => string; className?: string }[] = [
  { by: 'toDate', label: (y) => `Detections ${y}` }, { by: 'times', label: () => 'Against usual' }, { by: 'density', label: () => 'Per 1,000 km²', className: 'max-md:hidden' },
]

export function Provinces({ manifest, series, year, asOf }: { manifest: Manifest; series: string; year: number; asOf: string }) {
  const [got, setGot] = useState<Loaded | null>(null), [error, setError] = useState<string | null>(null), [by, setBy] = useState<Order>('toDate')
  useEffect(() => {
    let on = true
    loadOutlines().then((all) => Promise.all(all.filter((o) => o.kind === 'province' && o.id in manifest.daily).map(async (outline) => ({ outline, daily: await loadDaily(outline.id) }))))
      .then((x) => on && setGot(x), (e: Error) => on && setError(e.message))
    return () => { on = false }
  }, [manifest])
  const rows = useMemo(() => (got ? provinceRows(got, manifest.platforms, manifest.start, series, year, asOf) : null), [got, manifest, series, year, asOf])
  if (error) return <Sheet title="Every province"><ErrorNote msg={`The provinces could not be loaded: ${error}`} /></Sheet>
  if (!rows) return <Sheet title="Every province"><div className="held" style={{ minHeight: 900 }}><Loading label="Unpacking 38 provinces" /></div></Sheet>
  const passed = rows.filter((r) => manifest.daily[r.id].status === 'passes').length
  const fit = inOrder(rows.filter((r) => r.times !== null), by), few = inOrder(rows.filter((r) => r.times === null), 'name'), date = dayAndMonth(asOf)
  return (
    <Sheet title={provinceFinding(rows, year, date)} testid="provinces" lead={`Each strip holds the years since ${rows[0]?.years[0]?.year}, every bar counted from 1 January to ${date} and scaled to the highest year of its own province. Choose a province to turn this page to it.`}
      notes={<p>Usual is the median of all other complete years by the same date. The number per 1,000 km² uses the land area of the outline. {few.length > 0 && <>Fewer than ten detections in a usual year, so not compared: {few.map((r) => r.name).join(', ')}.</>} {series === 'FUSED' && <>Every province has its own harmonization coefficients. They passed the project’s tests in {passed} of {rows.length} provinces and are experimental in the others, so compare a province with its own past before you compare provinces with each other.</>}</p>}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-edge text-left text-[13px] text-muted">
            <th scope="col" className="py-2 pr-3 font-normal"><Head by="name" label="Province" on={by} set={setBy} /></th>
            <th scope="col" className="w-[30%] py-2 pr-6 font-normal max-md:w-[32%] max-md:pr-3 xl:w-[38%]">{rows[0]?.years[0]?.year} to {year}</th>
            {HEADS.map((h) => <th key={h.by} scope="col" aria-sort={by === h.by ? 'descending' : undefined} className={cls('py-2 pl-3 text-right font-normal', h.className)}><Head by={h.by} label={h.label(year)} on={by} set={setBy} right /></th>)}
            <th scope="col" className="py-2 pl-3 text-right font-normal max-md:hidden">Rank</th>
          </tr>
        </thead>
        <tbody>{fit.map((r) => <Row key={r.id} r={r} year={year} />)}</tbody>
      </table>
    </Sheet>
  )
}

function Head({ by, label, on, set, right }: { by: Order; label: string; on: Order; set: (o: Order) => void; right?: boolean }) {
  return <button type="button" onClick={() => set(by)} className={cls('py-1 underline-offset-4 hover:text-ink hover:underline', on === by && 'font-bold text-ink', right && 'text-right')}>{label}</button>
}

function Row({ r, year }: { r: Province; year: number }) {
  const max = Math.max(1, ...r.years.map((y) => y.toDate)), n = r.years.length, first = r.place === 1
  return (
    <tr className="border-b border-line hover:bg-hover">
      <th scope="row" className="py-1.5 pr-3 text-left font-normal"><button type="button" className="py-1 text-left underline-offset-4 hover:underline" onClick={() => { chooseArea(`region:${r.id}`); window.scrollTo(0, 0); document.querySelector('main')?.scrollTo(0, 0) }}>{r.name}</button></th>
      <td className="py-1.5 pr-6 max-md:pr-3">
        <svg viewBox={`0 0 ${n * 10} 30`} preserveAspectRatio="none" className="block h-[30px] w-full" role="img" aria-label={`${r.name}: ${r.years.map((y) => `${y.year} ${fmtNum(y.toDate)}`).join(', ')}`}>
          {r.years.map((y, i) => { const h = Math.max(y.toDate ? 0.8 : 0, (y.toDate / max) * 30); return <rect key={y.year} x={i * 10 + 1} y={30 - h} width={8} height={h} fill={y.year === year ? ramp()[4] : 'var(--c-edge)'} opacity={y.complete || y.year === year ? 1 : 0.45}><title>{`${y.year}: ${fmtNum(y.toDate)}`}</title></rect> })}
        </svg>
      </td>
      <td className="num py-1.5 pl-3 text-right">{fmtFine(r.toDate)}</td>
      <td className={cls('num py-1.5 pl-3 text-right', first && 'font-bold')}>{fmtNum(r.times, r.times! < 10 ? 1 : 0)}×</td>
      <td className="num py-1.5 pl-3 text-right max-md:hidden">{fmtNum(r.density, r.density < 10 ? 1 : 0)}</td>
      <td className={cls('num whitespace-nowrap py-1.5 pl-3 text-right max-md:hidden', !first && 'text-muted')}>{first ? 'highest' : ordinal(r.place)} of {r.of}</td>
    </tr>
  )
}
