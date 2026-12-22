// Every day of the archive on one picture, then the chosen month, then the same month in all other years.
import { useMemo, useState } from 'react'
import { useApi, type Weeks } from '../api'
import { DayFacts } from '../atlas/DayFacts'
import { HeatScale } from '../atlas/HeatScale'
import { MonthGrid } from '../atlas/MonthGrid'
import { SeriesNote } from '../atlas/SeriesNote'
import { Page, Sheet } from '../atlas/Sheet'
import { Tip } from '../atlas/Tip'
import { WeekMatrix } from '../atlas/WeekMatrix'
import { YearBars } from '../atlas/YearBars'
import { amount, nounOf, periodSays } from '../atlas/words'
import { DatePick } from '../components/DatePick'
import { RecordMatrix, matrixTop } from '../components/RecordMatrix'
import { ErrorNote, Icon, Loading, Seg } from '../components/ui'
import { useElevated, useSeriesParams } from '../hooks'
import { dayFinding, dayStanding, isoWeeks, longDate, median, monthFinding, monthTotals, type WeekTotal } from '../record/seasons'
import { useRecord, type RecordSeries } from '../record/usePacked'
import { useApp } from '../state'
import { MONTHS, addDays, daysInMonth, diffDays, fmtDate } from '../util'

export default function CalendarPage() {
  const s = useApp(), rec = useRecord(s.series, s.metric), day = useMemo(() => (rec.values ? dayStanding(rec.values, diffDays(rec.start, s.date)) : null), [rec, s.date])
  const counts = s.metric === 'detections'
  return (
    <Page testid="calendar">
      <div>
        <h1 className="display flex flex-wrap items-center gap-x-[.3em] text-[clamp(1.6rem,3.2vw,2.75rem)]">
          <DatePick size="text-[1em]" after />
          <span aria-live="polite" data-testid="active-window">{rec.values ? (counts || !day ? dayFinding(day) : `ranks ${day.rank.toLocaleString('en-US')} of ${day.known.toLocaleString('en-US')} days on record`) : ' '}</span>
        </h1>
        <p className="mt-3 max-w-[80ch] text-sm leading-relaxed text-muted"><SeriesNote series={s.series} rec={rec} /></p>
      </div>
      {rec.error && <ErrorNote msg={`The daily record could not be loaded: ${rec.error}`} />}
      <WholeRecord rec={rec} />
      <Month rec={rec} />
    </Page>
  )
}

function WholeRecord({ rec }: { rec: RecordSeries }) {
  const s = useApp(), [by, setBy] = useState<'day' | 'week'>('day'), [over, setOver] = useState<{ date: string; value: number; x: number; y: number } | null>(null)
  const noun = nounOf(s.series, s.metric), format = (v: number) => amount(v, s.metric), from = longDate(rec.start).replace(/^\d+ /, '')
  return (
    <Sheet open title={by === 'day' ? `Every day since ${from}` : `Every week since ${from}`} testid="year-overview"
      actions={<><Seg label="One mark for each" value={by} onChange={setBy} options={[{ value: 'day', label: 'Days' }, { value: 'week', label: 'Weeks' }]} /></>}
      notesLabel="How to read it"
      notes={<><p>One row per year, one mark per day from 1 January to 31 December, coloured by the number of {noun}. Click a day, or move with the arrow keys, to choose it everywhere on this site.</p>
        <p>A thin line in the middle of a row means that no satellite of the series has a record for those days. They are unknown, never counted as zero. The bars at the right add up the known days of each year.</p>
        <p>In the view by weeks, a week runs from Monday to Sunday and belongs to the year that holds its Thursday (ISO 8601), so some years have 53 of them.</p></>}>
      {!rec.values ? (!rec.error && <div className="held" style={{ minHeight: 477 }}><Loading label={rec.packed ? 'Unpacking the record' : 'Asking the analysis server for the whole record'} /></div>) : by === 'day' ? (
        <>
          <RecordMatrix start={rec.start} values={rec.values} label={`Daily ${noun}, one row per year`} rowHeight={17} selected={s.date} onPick={s.goTo} onHover={setOver} />
          {over && <Tip x={over.x} y={over.y}><b>{fmtDate(over.date)}</b> {Number.isNaN(over.value) ? 'unknown' : format(over.value)}</Tip>}
          <div className="mt-4"><HeatScale top={matrixTop(rec.values)} unit={`${noun} a day`} format={format} /></div>
        </>
      ) : <WeekView rec={rec} noun={noun} format={format} />}
    </Sheet>
  )
}

/** Weekly sums are made here where a sum has a meaning; other measures come from the server with their own weekly rule. */
function WeekView({ rec, noun, format }: { rec: RecordSeries; noun: string; format: (v: number) => string }) {
  const s = useApp(), here = s.metric === 'detections' || s.metric === 'frp_sum', [lo, hi] = s.dataRange ?? [rec.start, rec.start]
  const q = useApi<Weeks>(here ? null : `/api/weeks?${useSeriesParams({ start: lo, end: hi })}`)
  const weeks = useMemo<WeekTotal[] | null>(() => (here ? (rec.values ? isoWeeks(rec.start, rec.values) : null) : q.data?.weeks.map((w) => ({ year: w.iso_year, week: w.iso_week, from: w.start, total: w.value, known: w.days_known })) ?? null), [here, rec, q.data])
  if (q.error) return <ErrorNote msg={`The weekly values could not be loaded: ${q.error}`} />
  if (!weeks) return <Loading label="Adding up the weeks" />
  const pick = (w: WeekTotal) => { const end = addDays(w.from, 6); s.set({ frameMode: 7 }); s.goTo(end > hi ? hi : end) }
  return (
    <>
      <WeekMatrix weeks={weeks} selected={s.date} onPick={pick} format={format} label={`Weekly ${noun}, one row per year`} />
      <p className="mt-3 text-[13px] text-muted">Click a week to choose its last day and the seven days before it on the map.{!here && q.data ? ` ${String((q.data.metric_definition as Record<string, string>).weekly_value)}.` : ''}</p>
    </>
  )
}

function Month({ rec }: { rec: RecordSeries }) {
  const s = useApp(), el = useElevated(), [y, m] = s.date.split('-').map(Number), noun = nounOf(s.series, s.metric), format = (v: number) => amount(v, s.metric)
  const flagged = useMemo(() => new Map((el.data?.periods ?? []).flatMap((p) => Array.from({ length: p.duration_days }, (_, i) => [addDays(p.start, i), periodSays(p, s.metric)] as [string, string]))), [el.data, s.metric])
  const sums = useMemo(() => (rec.values ? monthTotals(rec.start, rec.values, m) : []), [rec, m]), added = s.metric === 'detections'
  const own = rec.values?.slice(Math.max(0, diffDays(rec.start, `${s.date.slice(0, 7)}-01`)), Math.max(0, diffDays(rec.start, `${s.date.slice(0, 7)}-01`) + daysInMonth(y, m))) ?? new Float32Array()
  const monthMax = Math.max(0, ...Array.from(own).filter((v) => !Number.isNaN(v))), top = rec.values ? (s.calendarScale === 'month' ? monthMax : matrixTop(rec.values)) : 1
  const others = sums.filter((x) => x.year !== y && x.complete), usual = others.length >= 5 ? median(others.map((x) => x.total)) : null
  const go = (k: number) => { const n = y * 12 + m - 1 + k, yy = Math.floor(n / 12), mm = (n % 12) + 1; s.goTo(`${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(Number(s.date.slice(8)), daysInMonth(yy, mm))).padStart(2, '0')}`) }
  const [lo, hi] = s.dataRange ?? [rec.start, rec.start], years = Array.from({ length: Number(hi.slice(0, 4)) - Number(lo.slice(0, 4)) + 1 }, (_, i) => Number(lo.slice(0, 4)) + i)
  return (
    <Sheet title={(added && monthFinding(sums, y, m)) || `${MONTHS[m - 1]} ${y}, day by day`}
      actions={
        <div className="flex flex-wrap items-center gap-2" data-testid="calendar-nav" role="group" aria-label="Month">
          <button type="button" className="btn w-9 px-0" aria-label="Previous month" disabled={s.date.slice(0, 7) <= lo.slice(0, 7)} onClick={() => go(-1)}><Icon name="prev" /></button>
          <select className="field" aria-label="Month" value={m} onChange={(e) => go(Number(e.target.value) - m)}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
          <select className="field" aria-label="Year" value={y} onChange={(e) => go((Number(e.target.value) - y) * 12)}>{years.map((v) => <option key={v}>{v}</option>)}</select>
          <button type="button" className="btn w-9 px-0" aria-label="Next month" disabled={s.date.slice(0, 7) >= hi.slice(0, 7)} onClick={() => go(1)}><Icon name="next" /></button>
        </div>}
      notes={<><p>“Usual” is the median of the same month in all other years with at least 80% of the days on record. Outlined bars are months with fewer known days; they are drawn but not compared.</p>
        <p>A flag marks days in a period of elevated activity: by default at least three days in a row above the 90th percentile of the analysis range. The rule can be changed under Insights, Past years. It describes the record and is not a warning.</p></>}>
      {!rec.values ? <div className="held" style={{ minHeight: 520 }} /> : (
        <div className="grid gap-x-12 gap-y-10 wide:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
          <div>
            <MonthGrid start={rec.start} values={rec.values} max={top} metric={s.metric} noun={noun} flagged={flagged} />
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
              <Seg label="Colour scale" value={s.calendarScale} onChange={(v) => s.set({ calendarScale: v })} options={[{ value: 'range', label: 'Same colours for all months' }, { value: 'month', label: 'Only this month' }]} />
              {s.calendarScale === 'month' && <span>Colours run up to {format(monthMax)}, the highest day of this month, and cannot be compared with other months.</span>}
            </div>
          </div>
          <div className="wide:col-start-2 wide:row-span-2 wide:row-start-1"><DayFacts rec={rec} flag={flagged.get(s.date)} /></div>
          {added && sums.length > 0 && (
            <div>
              <h3 className="mb-3 text-[15px]"><b>{MONTHS[m - 1]} in every year</b><span className="text-muted">, {noun}{usual !== null && `. Dotted: the median of the other years, ${format(usual)}`}</span></h3>
              <YearBars bars={sums.filter((x) => x.known > 0)} focus={y} usual={usual} onPick={(yy) => go((yy - y) * 12)} label={`${noun} in ${MONTHS[m - 1]} of each year`} />
            </div>)}
        </div>
      )}
    </Sheet>
  )
}
