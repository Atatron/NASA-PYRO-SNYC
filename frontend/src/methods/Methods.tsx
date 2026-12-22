// How the numbers are made: one day worked out, what the archive holds, what it cannot tell, the rules and the sources.
import { useEffect, useState } from 'react'
import type { Inventory } from '../api'
import { Answer, Finding, Page, Sheet } from '../atlas/Sheet'
import { useInventory } from '../hooks'
import { loadDaily } from '../record/client'
import type { DailyTotals, Manifest } from '../record/format'
import { usePacked } from '../record/usePacked'
import { ORDER } from '../sensors/side'
import { diffDays, fmtDate, fmtNum } from '../util'
import { Definitions, RULES, type Entry } from './entries'
import { Holdings } from './Holdings'
import { Sources } from './Sources'
import { countsOf, holdings, leftOut, trace, traceTitle } from './trace'
import { Worked } from './Worked'

const EXAMPLE = '2026-10-07' // the day of the opening

export function Methods() {
  const manifest = usePacked(true), inv = useInventory(), [totals, setTotals] = useState<{ d: DailyTotals | null; error: string | null }>({ d: null, error: null })
  useEffect(() => { let on = true; loadDaily('indonesia').then((d) => on && setTotals({ d, error: null }), (e: Error) => on && setTotals({ d: null, error: e.message })); return () => { on = false } }, [])
  return (
    <Page testid="methods">
      <Answer q={{ data: manifest && totals.d ? { m: manifest, d: totals.d } : null, error: manifest === null ? 'the packed record is missing' : totals.error }} what="One day of the record" height={560}>{(x) => <OneDay m={x.m} d={x.d} />}</Answer>
      <Archive inv={inv.data} error={inv.error} />
      <Limits m={manifest ?? null} inv={inv.data} />
      <Sheet testid="rules-text" title="The rules behind every page"><Definitions groups={RULES} /></Sheet>
      <Sheet testid="sources-text" title="Sources"><Sources /></Sheet>
    </Page>
  )
}

function OneDay({ m, d }: { m: Manifest; d: DailyTotals }) {
  const [day, setDay] = useState(EXAMPLE), t = trace(countsOf(d, m.platforms, diffDays(m.start, day)), m.daily.indonesia.coefficients, ORDER)
  return (
    <>
      <Finding lead={<>The five satellites see the same fires with different eyes, so their counts cannot be added up. Each count is multiplied by a ratio, learned from days on which that satellite and Aqua both looked, and the results are averaged. This is Indonesia on {fmtDate(day)}, with the default filters.</>}>{traceTitle(t)}</Finding>
      <Sheet open title={`${fmtDate(day)}, worked out`} actions={<label className="flex items-center gap-2 text-[13px] text-muted">Another day<input type="date" className="field" aria-label="Day to work out" data-testid="worked-day" value={day} min={m.start} max={m.end} onChange={(e) => e.target.value >= m.start && e.target.value <= m.end && setDay(e.target.value)} /></label>}>
        <Worked t={t} day={fmtDate(day)} />
      </Sheet>
    </>
  )
}

function Archive({ inv, error }: { inv: Inventory | null; error: string | null }) {
  const out = inv && leftOut(inv), all = inv ? holdings(inv.products, ORDER) : [], range = inv?.date_range, fresh = all.flatMap((h) => h.parts.filter((p) => p.provisional))
  return (
    <Sheet testid="archive" title={inv ? `${fmtNum(inv.observations_total)} records from ${all.length === 5 ? 'five satellites' : `${all.length} ${all.length === 1 ? 'satellite' : 'satellites'}`}` : 'What the archive holds'}
      lead={inv && <>{fresh.length > 0 && <>The hatched ends are provisional: {fmtNum(fresh.reduce((n, p) => n + p.rows, 0))} records since {fmtDate(fresh.map((p) => p.first).sort()[0])} come from NASA’s near-real-time processing. Standard processing will replace them, and counts can still change a little. </>}{out && <>The default filters leave out {fmtNum(out.low)} records of low confidence and {fmtNum(out.other)} from volcanoes, industry and offshore sites.</>}</>}
      notesLabel="Products and versions" notes={inv && <ProductTable inv={inv} />}>
      <Answer q={{ data: inv, error }} what="The contents of the archive" height={270}>{() => (range ? <Holdings all={all} start={range[0]} end={range[1]} /> : <p className="text-sm text-muted">Nothing has been imported yet.</p>)}</Answer>
      {inv && <p className="sr-only" data-testid="current-data">Records <span data-testid="obs-total">{fmtNum(inv.observations_total)}</span>, revision <span data-testid="revision">{inv.dataset_revision}</span></p>}
    </Sheet>
  )
}

function ProductTable({ inv }: { inv: Inventory }) {
  return (
    <div className="scroll-box max-w-[56rem]" tabIndex={0} role="region" aria-label="Products and versions">
      <table className="data"><thead><tr><th>Satellite</th><th>Product</th><th>Version</th><th>Records</th><th>First day</th><th>Last day</th></tr></thead>
        <tbody>{inv.products.map((p) => <tr key={`${p.platform}${p.source_product}${p.version}`}><td className="whitespace-nowrap">{p.platform_label}</td><td>{p.source_product}</td><td>{p.version}</td><td className="num">{fmtNum(p.rows)}</td><td className="num whitespace-nowrap">{p.first_date}</td><td className="num whitespace-nowrap">{p.last_date}</td></tr>)}</tbody></table>
    </div>
  )
}

function Limits({ m, inv }: { m: Manifest | null; inv: Inventory | null }) {
  const provinces = m ? m.provinces.length : 0, pass = m ? Object.entries(m.daily).filter(([id, d]) => id.startsWith('prov-') && d.status === 'passes').length : 0, unmarked = inv?.type_counts.filter((t) => t.type_code === null).reduce((n, t) => n + t.rows, 0)
  const items: Entry[] = [
    { term: 'How much land burned', text: <>A detection is a pixel with a fire in it at the moment of a pass. For burned area, NASA has a product of its own, <a className="link text-ink" href="https://doi.org/10.5067/MODIS/MCD64A1.061" target="_blank" rel="noreferrer">MCD64A1</a>.</> },
    { term: 'Which fires no satellite saw', text: 'The files list only what was detected. Clouds and thick smoke hide fires, even the fires that make the smoke. Each satellite crosses a place about twice in 24 hours, and a fire that starts and ends in between leaves no trace.' },
    { term: 'Who lit a fire, or why', text: 'Nothing in these records tells peat from forest, or clearing from accident.' },
    { term: 'Whether every hot spot is a wildfire', text: <>Gas flares and factories are filtered out where NASA marks them.{unmarked ? ` ${fmtNum(unmarked)} records carry no mark, as near-real-time records never do, so some remain.` : ''} In this version of the VIIRS record some static sources are marked as vegetation fires.</> },
    { term: 'The exact level of one province', text: m ? <>The shared scale passes its test for Indonesia as a whole, and for {pass} of {provinces} provinces taken alone. Everywhere else it is shown with a warning.</> : 'The shared scale passes its test for Indonesia as a whole, and not for most provinces taken alone.' },
    { term: 'What burns tomorrow', text: 'There is no forecast and no warning on these pages. For safety, follow the official services.' },
  ]
  return (
    <Sheet testid="limits" title="What these numbers cannot tell you">
      <dl className="grid gap-x-14 sm:grid-cols-2 xl:grid-cols-3">{items.map((e) => <div key={e.term} className="border-t border-line py-4"><dt className="text-[15px] font-bold">{e.term}</dt><dd className="mt-1.5 max-w-[52ch] text-sm leading-relaxed text-muted">{e.text}</dd></div>)}</dl>
    </Sheet>
  )
}
