// The oceans behind the seasons: El Niño and the Indian Ocean Dipole against the detections of every year.
import { useEffect, useMemo, useState } from 'react'
import { SeriesNote } from '../atlas/SeriesNote'
import { Finding, Page, Sheet } from '../atlas/Sheet'
import { ErrorNote, Loading, Seg } from '../components/ui'
import { loadClimate } from '../record/client'
import { FEWEST_IN_PHASE, phaseFinding, phases, type ClimateTable, type Ocean } from '../record/climate'
import { critical } from '../record/rules'
import { longDate, median } from '../record/seasons'
import { useApp } from '../state'
import { MONTHS, fmtDate, fmtNum } from '../util'
import { useView } from '../workspace'
import { MarkLegend, OceanChart } from './OceanChart'
import { useSeason } from './useSeason'

const OCEAN: Record<Ocean, string> = { enso: 'El Niño', iod: 'Indian Ocean Dipole' }

export function Climate() {
  const { series, noun, rec, base } = useSeason(), [table, setTable] = useState<ClimateTable | null>(null), [error, setError] = useState<string | null>(null), [ocean, setOcean] = useState<Ocean>('enso'), s = useApp()
  useEffect(() => { let on = true; loadClimate().then((t) => on && setTable(t), (e: Error) => on && setError(e.message)); return () => { on = false } }, [])
  const crit = useMemo(() => (rec.values && base ? critical(rec.start, rec.values, base.last, 90) : null), [rec.values, rec.start, base])
  if (rec.error || error) return <Page><ErrorNote msg={`This view could not be loaded: ${rec.error ?? error}`} /></Page>
  if (!base || !table) return <Page><Loading label="Unpacking the record" /></Page>
  const totals = base.all.map((x) => ({ year: x.year, total: x.total, complete: x.complete })), groups = { enso: phases('enso', table.years, totals, base.latest), iod: phases('iod', table.years, totals, base.latest) }
  const points = totals.filter((t) => t.complete || t.year === base.latest).flatMap((t) => { const c = table.years.find((y) => y.year === t.year); return c ? [{ year: t.year, total: t.total, c }] : [] })
  const now = table.years.find((y) => y.year === base.latest), strongest = now?.oni != null && table.years.every((y) => y.year === base.latest || y.oni === null || y.oni < now.oni!), days = new Map(crit?.byYear.map((y) => [y.year, y.days]))
  const open = (year: number) => { useView.getState().set({ year: year === base.latest ? null : year, insView: 'tracker' }); s.set({ page: 'insights' }) }
  return (
    <Page testid="climate">
      <Finding lead={<><span className="text-ink">{now?.oni != null && <>The dry season of {base.latest} had an El Niño index of {now.oni.toFixed(2)}{strongest ? `, the highest since ${table.years[0].year}` : ''}. </>}{now && !now.dmi_complete && <>Its dipole index is known up to {MONTHS[table.latest.dmi.month - 1]} only. </>}</span><SeriesNote series={series} rec={rec} /></>}>
        {phaseFinding('enso', groups.enso, noun) ?? `Too few years to compare ${noun} by the state of the ocean`}
      </Finding>
      <Sheet open title={ocean === 'enso' ? 'Every year by its El Niño index' : 'Every year by its dipole index'} testid="oceans" lead={`The number under each phase is its median, drawn as a line. Choose a year to open its season.`}
        actions={<Seg label="Ocean index" value={ocean} onChange={setOcean} options={(['enso', 'iod'] as Ocean[]).map((o) => ({ value: o, label: OCEAN[o] }))} />}
        notes={<><p>{base.latest} counts up to {longDate(base.last)} and is left out of the medians, as are years with a record of less than 80% of their days. A median needs at least {FEWEST_IN_PHASE} years.</p>
          <p>{table.rules.enso.replace(/ - | – | — /g, ', ')} {table.rules.iod.replace(/ - | – | — /g, ', ')}</p></>}>
        <OceanChart points={points} ocean={ocean} groups={groups[ocean]} year={base.latest} noun={noun} onPick={open} />
        <div className="mt-3"><MarkLegend ocean={ocean} /></div>
      </Sheet>
      <Sheet beside title="A pattern in few seasons" testid="phases" lead={`Each phase holds a handful of years, so one extreme season moves its median. It says what happened, it does not forecast. Drainage, land clearing and fire control change over the same years and are not taken out.`}
        aside={<p className="text-[13px] leading-relaxed text-muted">Indices: {table.sources.map((x, i) => <span key={x.url}>{i ? ', ' : ''}<a className="link text-ink" href={x.url} target="_blank" rel="noreferrer">{x.name.replace(/ [—–-] /g, ', ')}</a></span>)}. Read on {fmtDate(table.sources[0].retrieved)}.</p>}>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-edge text-[13px] text-muted">{['Phase of the dry season', 'Years', 'Usual detections', 'Critical days'].map((h, i) => <th key={h} scope="col" className={`py-2 font-normal ${i > 1 ? 'pl-3 text-right' : 'pr-3 text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{(['enso', 'iod'] as Ocean[]).flatMap((o) => [...groups[o]].reverse().map((g) => (
            <tr key={o + g.phase} className="border-b border-line align-top">
              <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal">{o === 'iod' ? `${g.phase[0].toUpperCase()}${g.phase.slice(1)} dipole` : g.phase === 'neutral' ? 'Neutral Pacific' : g.phase}</th>
              <td className="num py-2 pr-3 text-muted">{g.years.join(', ') || 'none'}</td>
              <td className="num py-2 pl-3 text-right">{g.median === null ? 'too few years' : fmtNum(g.median)}</td>
              <td className="num py-2 pl-3 text-right">{g.median === null || !crit ? '' : fmtNum(median(g.years.map((y) => days.get(y) ?? 0)), 1)}</td>
            </tr>
          )))}</tbody>
        </table>
      </Sheet>
    </Page>
  )
}
