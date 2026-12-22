// One fire season against all others: the race of the years, the critical weeks, unusual days, provinces, and where fire returns.
import { useMemo, useState } from 'react'
import { SeriesNote } from '../atlas/SeriesNote'
import { Finding, Page, Sheet, WhenNear } from '../atlas/Sheet'
import { detections } from '../atlas/words'
import { PickWord, withWord } from '../components/PickWord'
import { ErrorNote, Loading, Seg } from '../components/ui'
import { critical, unusual, type CriticalPeriod } from '../record/rules'
import { dayAndMonth, finding, longDate, median } from '../record/seasons'
import { usePacked } from '../record/usePacked'
import { useApp } from '../state'
import { addDays, fmtFine, fmtNum } from '../util'
import { useView } from '../workspace'
import { CriticalWeeks, LargestPeriods } from './CriticalWeeks'
import { LastDays } from './LastDays'
import { Provinces } from './Provinces'
import { Race } from './Race'
import { TakeAway } from './TakeAway'
import { UnusualDays } from './UnusualDays'
import { useSeason, type SeasonOf } from './useSeason'
import { Where } from './Where'
import { aboveNormal, criticalFinding } from './words'

export const DISCLAIMER = 'This describes past detections. It is not a forecast, not a fire-danger rating and not an official warning. Cloud, smoke and overpass times hide some fires, so few detections do not prove few fires.'
type Back = 90 | 180 | 365

export function Season() {
  const season = useSeason(), { rec, base } = season
  if (rec.error) return <Page><ErrorNote msg={`The daily record could not be loaded: ${rec.error}`} /></Page>
  if (!rec.values || !base) return <Page><Loading label={rec.packed ? 'Unpacking the record' : 'Asking the analysis server for the whole record'} /></Page>
  if (base.all.every((y) => y.total === 0)) return <NoDetections />
  return <Filled season={season} />
}

export const NoDetections = () => <Page><Finding lead="The archive holds detections inside Indonesia only. An area at sea, or beyond the border, stays empty. Choose another area or another series.">No detection in this area in the whole record</Finding></Page>

function Filled({ season }: { season: SeasonOf }) {
  const s = useApp(), { series, noun, rec } = season, base = season.base!, values = rec.values!, packed = usePacked(), [share, setShare] = useState(90), [back, setBack] = useState<Back>(180), [chosen, setChosen] = useState<CriticalPeriod | null>(null)
  const { year, latest, asOf, last, place } = base, past = year !== latest
  const crit = useMemo(() => critical(rec.start, values, last, share), [values, rec.start, last, share])
  const from = past ? `${year}-01-01` : addDays(asOf, 1 - back), odd = useMemo(() => unusual(rec.start, values, from, asOf), [values, rec.start, from, asOf])
  const own = place?.focus, others = place?.others ?? [], mid = others.length >= 5 ? median(others.map((x) => x.toDate)) : null, times = own && mid ? own.toDate / mid : null
  const above = odd.byBand.exceptional + odd.byBand['well above normal'] + odd.byBand['above normal'], ofDays = past ? `${odd.days.length} days of ${year}` : `the last ${back} days`
  const show = (date: string) => { s.goTo(date); s.set({ page: 'explore', surface: 'globe', frameMode: 1 }) }
  const choose = (p: CriticalPeriod) => setChosen((c) => (c?.start === p.start ? null : p))
  const pick = <PickWord label="Year" testid="season-year" value={String(year)} options={[...base.all].reverse().map((y) => String(y.year))} onChange={(v) => useView.getState().set({ year: Number(v) === latest ? null : Number(v) })} />
  return (
    <Page testid="season">
      <Finding lead={<>{own && <span className="text-ink">{detections(own.toDate)}{times ? `, ${times >= 1 ? `${fmtNum(times, 1)} times` : `${fmtNum(times * 100)}% of`} the ${fmtFine(mid!)} of a usual year${past ? '' : ' by this date'}` : ''}. {own.known} days have a record.{past && ` ${latest} counts up to ${dayAndMonth(last)}.`}</span>} <SeriesNote series={series} rec={rec} /></>}>
        {withWord(finding(place, past ? null : dayAndMonth(asOf), noun) ?? `The ${noun} of ${year}, counted day by day`, String(year), pick)}
      </Finding>
      <Sheet open title={`Every year since ${base.all[0].year}, added up day by day`} testid="race"
        notes={<><p>Each line adds up the {noun} of one year from 1 January. A usual year is the median of all other years with a record of at least 80% of their days. Dashed lines are years with fewer; they are drawn but not ranked. Days without a record add nothing.</p><p>{DISCLAIMER}</p></>}>
        <Race all={base.all} year={year} usualSeason={base.usual?.season ?? null} noun={noun} />
      </Sheet>
      {!past && <LastDays last={last} />}
      {crit && crit.periods.length > 0 ? (
        <Sheet beside title={criticalFinding(crit.weeks)} testid="critical"
          lead={`${crit.periods.length} runs of at least three days in a row were above the ${share}th percentile. The stronger its colour, the more detections a day.`}
          actions={<Seg label="Percentile that counts as critical" value={share} onChange={(v) => { setShare(v); setChosen(null) }} options={[85, 90, 95].map((v) => ({ value: v, label: `${v}th` }))} />}
          aside={<LargestPeriods periods={crit.periods.slice(0, 5)} chosen={chosen} onChoose={choose} onShow={(p) => show(p.peakDate)} />}
          notes={<p>A run counts when every day is above the percentile of all days in all other complete years. The year itself never sets its own limit. A day without a record ends a run. The bars at the top say in how many complete years a week had at least one such day. This is a setting of the project, not a danger threshold validated by NASA.</p>}>
          <CriticalWeeks crit={crit} chosen={chosen} onChoose={choose} noun={noun} year={year} />
        </Sheet>
      ) : <Sheet title="Critical weeks"><p className="text-sm text-muted">This series has fewer than six complete years with fire in this area, too few to say which weeks are critical.</p></Sheet>}
      <Sheet title={odd.most ? aboveNormal(above, ofDays) : past ? `The days of ${year}` : `The last ${back} days`} testid="unusual"
        lead={odd.most ? <>The most unusual was {longDate(odd.most.date)}: {fmtFine(odd.most.value)}, where {fmtFine(odd.most.median)} is usual. The pale band is the usual range of each date.</> : 'Too few earlier years to say what is usual for these dates.'}
        actions={!past && <Seg label="Days shown" value={back} onChange={setBack} options={([90, 180, 365] as Back[]).map((v) => ({ value: v, label: `${v} days` }))} />}
        notes={<p>Each day is compared with the days within 15 days of the same date in all earlier complete years, on a logarithmic scale by median and median deviation: 1 to 2 deviations are above normal, 2 to 3 well above, 3 or more exceptional. A day also has to be above the usual upper quarter and at least 3 above the median. The usual range runs from the lower to the upper quarter.</p>}>
        <UnusualDays days={odd.days} byBand={odd.byBand} noun={noun} onPick={show} />
      </Sheet>
      {packed && rec.packed && <WhenNear height={900}><Provinces manifest={packed} series={series} year={year} asOf={asOf} /></WhenNear>}
      <WhenNear height={520}><Where asOf={asOf} series={series} /></WhenNear>
      <TakeAway season={season} crit={crit} share={share} />
    </Page>
  )
}
