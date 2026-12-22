// This season against all others: the race of the years, the critical weeks, unusual days, and where fire returns.
import { useMemo, useState } from 'react'
import { SeriesNote } from '../atlas/SeriesNote'
import { Finding, Page, Sheet, WhenNear } from '../atlas/Sheet'
import { nounOf } from '../atlas/words'
import { ErrorNote, Loading, Seg } from '../components/ui'
import type { InsSeries } from '../insights'
import { critical, regime, unusual, weekSpan, type CriticalPeriod } from '../record/rules'
import { dayAndMonth, finding, longDate, median, seasons, standing } from '../record/seasons'
import { useRecord } from '../record/usePacked'
import { useApp } from '../state'
import { addDays, fmtNum } from '../util'
import { CriticalWeeks, LargestPeriods } from './CriticalWeeks'
import { Race } from './Race'
import { UnusualDays } from './UnusualDays'
import { Where } from './Where'

const DISCLAIMER = 'This describes past detections. It is not a forecast, not a fire-danger rating and not an official warning. Cloud, smoke and overpass times hide some fires, so few detections do not prove few fires.'
const lastKnown = (v: ArrayLike<number>) => { let i = v.length - 1; while (i > 0 && Number.isNaN(v[i])) i--; return i }

export function Season() {
  const s = useApp(), series = (s.series === 'UNION' ? 'FUSED' : s.series) as InsSeries, rec = useRecord(series), noun = nounOf(series, 'detections')
  const [share, setShare] = useState(90), [back, setBack] = useState<90 | 180 | 365>(180), [chosen, setChosen] = useState<CriticalPeriod | null>(null)
  const base = useMemo(() => {
    if (!rec.values) return null
    const asOf = addDays(rec.start, lastKnown(rec.values)), all = seasons(rec.start, rec.values, asOf), year = Number(asOf.slice(0, 4))
    return { asOf, all, year, place: standing(all, year), usual: regime(rec.start, rec.values, asOf) }
  }, [rec.values, rec.start])
  const crit = useMemo(() => (rec.values && base ? critical(rec.start, rec.values, base.asOf, share) : null), [rec.values, rec.start, base, share])
  const odd = useMemo(() => (rec.values && base ? unusual(rec.start, rec.values, addDays(base.asOf, 1 - back), base.asOf) : null), [rec.values, rec.start, base, back])
  if (rec.error) return <Page><ErrorNote msg={`The daily record could not be loaded: ${rec.error}`} /></Page>
  if (!rec.values || !base) return <Page><Loading label={rec.packed ? 'Unpacking the record' : 'Asking the analysis server for the whole record'} /></Page>

  const { asOf, year, place } = base, own = place?.focus, others = place?.others ?? [], mid = others.length >= 5 ? median(others.map((x) => x.toDate)) : null, st = base.usual?.status
  const best = crit?.weeks.reduce((a, w, i, l) => (w.critical / (w.known || 1) > l[a].critical / (l[a].known || 1) ? i : a), 0) ?? 0
  const above = odd ? odd.byBand.exceptional + odd.byBand['well above normal'] + odd.byBand['above normal'] : 0
  const show = (date: string) => { s.goTo(date); s.set({ page: 'explore', surface: 'globe', frameMode: 1 }) }
  const choose = (p: CriticalPeriod) => setChosen((c) => (c?.start === p.start ? null : p))
  return (
    <Page testid="season">
      <Finding lead={<>{own && <span className="text-ink">{fmtNum(own.toDate)} so far{mid ? `, ${fmtNum(own.toDate / mid, 1)} times the ${fmtNum(mid)} of a usual year by this date` : ''}.{st && ` ${st.known} of ${st.days} days have a record.`}</span>} <SeriesNote series={series} rec={rec} /></>}>
        {finding(place, dayAndMonth(asOf), noun) ?? `${year} so far, counted by ${noun}`}
      </Finding>
      <Sheet open title={`Every year since ${base.all[0].year}, added up day by day`} testid="race"
        notes={<><p>Each line adds up the {noun} of one year from 1 January. A usual year is the median of all other years with a record of at least 80% of their days. Dashed lines are years with fewer; they are drawn but not ranked. Days without a record add nothing.</p><p>{DISCLAIMER}</p></>}>
        <Race all={base.all} year={year} usualSeason={base.usual?.season ?? null} noun={noun} />
      </Sheet>
      {crit && crit.periods.length > 0 ? (
        <Sheet beside title={`${weekSpan(best)} was critical in ${crit.weeks[best].critical} of ${crit.weeks[best].known} years, more than any week before it`} testid="critical"
          lead={`${crit.periods.length} runs of at least three days in a row were above the ${share}th percentile. Darker to brighter: more detections a day.`}
          actions={<Seg label="Percentile that counts as critical" value={share} onChange={(v) => { setShare(v); setChosen(null) }} options={[85, 90, 95].map((v) => ({ value: v, label: `${v}th` }))} />}
          aside={<LargestPeriods periods={crit.periods.slice(0, 5)} chosen={chosen} onChoose={choose} onShow={(p) => show(p.peakDate)} />}
          notes={<p>A run counts when every day is above the percentile of all days in all other complete years. The year itself never sets its own limit. A day without a record ends a run. The bars at the top say in how many complete years a week had at least one such day. This is a setting of the project, not a danger threshold validated by NASA.</p>}>
          <CriticalWeeks crit={crit} chosen={chosen} onChoose={choose} noun={noun} />
        </Sheet>
      ) : <Sheet title="Critical weeks"><p className="text-sm text-muted">This series has fewer than six complete years in this area, too few to say which weeks are critical.</p></Sheet>}
      {odd && <Sheet title={odd.most ? `${above} of the last ${back} days were above normal for their date` : `The last ${back} days`} testid="unusual"
        lead={odd.most && <>The most unusual was {longDate(odd.most.date)}: {fmtNum(odd.most.value)}, where {fmtNum(odd.most.median)} is usual. The grey band is the usual range of each date.</>}
        actions={<Seg label="Days shown" value={back} onChange={setBack} options={[90, 180, 365].map((v) => ({ value: v as 90 | 180 | 365, label: `${v} days` }))} />}
        notes={<p>Each day is compared with the days within 15 days of the same date in all earlier complete years, on a logarithmic scale by median and median deviation: 1 to 2 deviations are above normal, 2 to 3 well above, 3 or more exceptional. A day also has to be above the usual upper quarter and at least 3 above the median. The usual range runs from the lower to the upper quarter.</p>}>
        <UnusualDays days={odd.days} noun={noun} onPick={show} />
      </Sheet>}
      <WhenNear height={520}><Where asOf={asOf} series={series} /></WhenNear>
    </Page>
  )
}
