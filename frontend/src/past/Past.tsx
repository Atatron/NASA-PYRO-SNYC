// Any year against any other, the whole record month by month, its highest days, and a limit of your own.
import { useState } from 'react'
import { SeriesNote, STATUS_SAYS, useStatus } from '../atlas/SeriesNote'
import { Finding, Page, Sheet, WhenNear } from '../atlas/Sheet'
import { ElevatedList, ElevatedSettings } from '../components/Elevated'
import { PickWord } from '../components/PickWord'
import { ErrorNote, Loading } from '../components/ui'
import { useElevated } from '../hooks'
import { extremes, pair, pairJoin, pairSays } from '../record/spans'
import { dayAndMonth, longDate } from '../record/seasons'
import { useSatellites } from '../record/usePacked'
import { NoDetections } from '../season/Season'
import { useSeason } from '../season/useSeason'
import { useApp } from '../state'
import { fmtNum } from '../util'
import { Busiest, useBusiest } from './Busiest'
import { TwoYears } from './TwoYears'
import { WholeRecord } from './WholeRecord'
import { YearTable } from './YearTable'

export default function Past() {
  const { series, noun, rec, base } = useSeason(), sats = useSatellites(), top = useBusiest(rec.start, rec.values), [chosen, setChosen] = useState<[number, number] | null>(null), s = useApp(), fusedStatus = useStatus('FUSED', rec).status
  if (rec.error) return <Page><ErrorNote msg={`The daily record could not be loaded: ${rec.error}`} /></Page>
  if (!rec.values || !base) return <Page><Loading label={rec.packed ? 'Unpacking the record' : 'Asking the analysis server for the whole record'} /></Page>
  if (base.all.every((y) => y.total === 0)) return <NoDetections />
  const years = base.all.map((y) => y.year), ends = extremes(base.all), fall: [number, number] = ends ? [ends.most, ends.least] : [years.at(-1)!, years[0]], [a, b] = chosen && chosen.every((y) => years.includes(y)) ? chosen : fall
  const two = years.length > 1 && a !== b ? pair(rec.start, rec.values, a, b) : null, says = two ? pairSays(two.total.a, two.total.b) : ''
  // the same year twice says nothing, so the other one gives way
  const pick = (which: 0 | 1) => (v: string) => { const y = Number(v); setChosen(which === 0 ? [y, y === b ? a : b] : [y === a ? b : a, y]) }
  const word = (which: 0 | 1) => <PickWord label={which ? 'Second year' : 'First year'} testid={which ? 'year-b' : 'year-a'} value={String(which ? b : a)} options={[...years].reverse().map(String)} onChange={pick(which)} />
  const month = (first: string) => { s.goTo(first); s.set({ page: 'calendar', calendarScale: 'month' }) }
  return (
    <Page testid="past">
      <Finding lead={<><span className="text-ink">{two && `On the ${two.total.days} dates that both years have: ${fmtNum(two.total.a)} and ${fmtNum(two.total.b)}. `}{(a === base.latest || b === base.latest) && `${base.latest} counts up to ${dayAndMonth(base.last)}. `}</span><SeriesNote series={series} rec={rec} /></>}>
        {two ? <>{word(0)} {says} {noun} {pairJoin(says)} {word(1)}</> : `The record of this area holds one year, ${years[0]}`}
      </Finding>
      {two && (
        <Sheet open title={`Day by day, ${a} above and ${b} below`} testid="pair"
          notes={<p>Both halves use the same scale. The sums take only calendar dates on which both years have a record, so an incomplete year is never compared with a whole one. Without another choice the page sets the year with the most {noun} beside the year with the fewest, among years with a record of at least 80% of their days. Two years show a difference, not a trend.</p>}>
          <TwoYears pair={two} a={a} b={b} noun={noun} />
        </Sheet>
      )}
      <Sheet title="Every new satellite adds detections. One scale keeps the years comparable" testid="record"
        lead="Above, what the satellites counted in each month, one on top of the other. Below, the same months harmonized to the scale of MODIS on Aqua. Choose a month to open it in the calendar."
        notes={<><p>VIIRS sees 375 m pixels and MODIS 1 km pixels, so one fire can give VIIRS several detections and MODIS one or none. That is why the counts of different sensors are shown on top of each other here only to explain the problem, and are added up nowhere else.</p>{fusedStatus && <p>{STATUS_SAYS[fusedStatus]} The harmonized series starts on 4 July 2002, with Aqua.</p>}</>}>
        {!sats ? <Loading label="Counting every satellite" /> : sats.error ? <ErrorNote msg={`The satellites could not be counted: ${sats.error}`} /> : <WholeRecord sats={sats} onMonth={month} />}
      </Sheet>
      {top && top.days.length > 0 && (
        <Sheet title={`The highest day was ${longDate(top.days[0].start)}, the highest month ${longDate(top.months[0].start).replace(/^\d+ /, '')}`} testid="rankings" lead={`Ranked by ${noun}. A ranking of the record is not a test of whether a day was unusual for its season; “This season” does that.`}>
          <Busiest top={top} last={base.last} />
        </Sheet>
      )}
      {sats && !sats.error && <Sheet title="Every year in numbers" testid="annual" lead="Empty where the satellite was not in orbit. Counts of different sensors are not added up, because they see fires of different size."><YearTable sats={sats} /></Sheet>}
      <WhenNear height={420}><OwnLimit /></WhenNear>
    </Page>
  )
}

function OwnLimit() {
  const el = useElevated()
  return (
    <Sheet beside title="Set a limit of your own" testid="own-limit" lead="A period is listed when every one of its days is above the limit." aside={<ElevatedSettings />}
      notes={<p>The percentile is taken from the days of the chosen range itself. The seasonal limit compares each date with earlier years and needs at least five of them. Days without a record end a period. Nothing here is a warning or a danger rating.</p>}>
      <div className="max-h-[34rem] overflow-y-auto" tabIndex={0} role="region" aria-label="Periods above the limit"><ElevatedList q={el} /></div>
    </Sheet>
  )
}
