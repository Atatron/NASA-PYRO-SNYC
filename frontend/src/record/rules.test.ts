import { describe, expect, it } from 'vitest'
import raw from './rules.fixture.json'
import { critical, dayOf365, dayOnCalendar, percentile, regime, unusual, weekOf, weekSpan } from './rules'

interface Row { [k: string]: number | string | null }
const fx = raw as unknown as {
  start: string; end: string; values: (number | null)[]
  regime: { reference_years: number[]; weeks: Row[]; focus_weeks: (number | null)[]; peak_week: number; season: Record<'onset' | 'peak' | 'end', Record<string, number>>; by_year: Row[]; variability: Record<string, number>; median: number[]; status: Row }
  critical: Record<string, { periods: Row[]; weeks: Row[]; by_year: Row[]; thresholds: Row[] }>
  anomaly: { from: string; days: Row[]; weeks: Row[]; by_band: Record<string, number>; max: string }
}
const values = Float64Array.from(fx.values, (v) => v ?? NaN)
const near = (got: number | null, want: unknown, digits = 4) => (want === null ? expect(got).toBeNull() : expect(got).toBeCloseTo(want as number, digits))

describe('the browser gives the same answers as the analysis server', () => {
  const r = regime(fx.start, values, fx.end)!, want = fx.regime

  it('uses the same complete years as reference', () => expect(r.reference).toEqual(want.reference_years))

  it('finds the same usual week', () => {
    r.weeks.forEach((w, i) => { near(w.median, want.weeks[i].median); near(w.low, want.weeks[i].p10); near(w.high, want.weeks[i].p90); expect(w.years).toBe(want.weeks[i].n_years) })
    r.focusWeeks.forEach((v, i) => near(v, want.focus_weeks[i]))
    expect(r.peakWeek).toBe(want.peak_week)
  })

  it('finds the same season', () => {
    for (const k of ['onset', 'peak', 'end'] as const) { near(r.season![k].median, want.season[k].median_doy); near(r.season![k].early, want.season[k].p10_doy); near(r.season![k].late, want.season[k].p90_doy) }
    r.byYear.forEach((y, i) => { near(y.total, want.by_year[i].total); expect([y.year, y.onset, y.peak, y.end]).toEqual([want.by_year[i].year, want.by_year[i].onset, want.by_year[i].peak, want.by_year[i].end]) })
  })

  it('places the current year the same way', () => {
    const s = r.status!
    near(s.total, want.status.cumulative); near(s.median, want.status.reference_median)
    expect([s.asOf, s.below, s.of, s.known, s.days, s.band]).toEqual([want.status.as_of, want.status.years_below, want.status.n_reference_years, want.status.known_days, want.status.days, want.status.band])
    r.usual.forEach((v, i) => near(v, want.median[i]))
    near(r.cv, want.variability.cv)
  })

  it.each(['85', '90', '95'])('finds the same critical periods at the %sth percentile', (p) => {
    const c = critical(fx.start, values, fx.end, Number(p))!, w = fx.critical[p]
    expect(c.periods.map((x) => [x.start, x.end, x.days, x.peakDate])).toEqual(w.periods.map((x) => [x.start, x.end, x.duration_days, x.peak_date]))
    c.periods.forEach((x, i) => { near(x.peak, w.periods[i].peak); near(x.total, w.periods[i].total, 2); near(x.excess, w.periods[i].excess, 2) })
    expect(c.weeks.map((x) => [x.known, x.critical])).toEqual(w.weeks.map((x) => [x.years_known, x.years_critical]))
    expect(c.byYear.map((x) => [x.year, x.days, x.periods])).toEqual(w.by_year.map((x) => [x.year, x.critical_days, x.periods]))
    for (const t of w.thresholds) near(c.thresholds.get(t.year as number)!, t.threshold)
  })

  it('scores the same days and weeks as unusual', () => {
    const a = unusual(fx.start, values, fx.anomaly.from, fx.end), w = fx.anomaly
    expect(a.days.map((d) => [d.date, d.state, d.band])).toEqual(w.days.map((d) => [d.date, d.state, d.band]))
    a.days.forEach((d, i) => { if (w.days[i].z === null) return expect(d.z).toBeNull(); near(d.z, w.days[i].z, 2); near(d.median!, w.days[i].reference_median); near(d.p25!, w.days[i].reference_p25); near(d.p75!, w.days[i].reference_p75); near(d.higherThan!, w.days[i].higher_than_pct, 1) })
    expect(a.weeks.map((d) => [d.year, d.week, d.state, d.band])).toEqual(w.weeks.map((d) => [d.year, d.week, d.state, d.band]))
    expect(a.byBand).toEqual(w.by_band)
    expect(a.most?.date).toBe(w.max)
  })
})

describe('calendar of the rules', () => {
  it('lets 29 February share the place of 28 February', () => {
    expect([dayOf365('2024-02-28'), dayOf365('2024-02-29'), dayOf365('2024-03-01'), dayOf365('2023-03-01'), dayOf365('2024-12-31')]).toEqual([59, 59, 60, 60, 365])
  })
  it('keeps the last days of December in the last week', () => {
    expect([weekOf('2023-01-07'), weekOf('2023-01-08'), weekOf('2024-12-31'), weekOf('2023-12-24')]).toEqual([0, 1, 51, 51])
  })
  it('names weeks and days without a year', () => {
    expect(weekSpan(38)).toBe('24 to 30 September')
    expect(weekSpan(8)).toBe('26 February to 4 March')
    expect(weekSpan(51)).toBe('24 to 31 December')
    expect(dayOnCalendar(238)).toBe('26 August')
  })
})

describe('percentile', () => {
  it('interpolates like numpy', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5)
    expect(percentile([4, 1, 3, 2], 90)).toBeCloseTo(3.7, 9)
    expect(percentile([7], 10)).toBe(7)
  })
})

describe('too little history', () => {
  const short = Float64Array.from({ length: 900 }, (_, i) => (i % 40 === 0 ? 30 : 1))
  it('says nothing about seasons or critical periods', () => {
    expect(regime('2020-01-01', short, '2022-06-18')).toBeNull()
    expect(critical('2020-01-01', short, '2022-06-18', 90)).toBeNull()
  })
  it('scores no day', () => {
    const a = unusual('2020-01-01', short, '2022-06-01', '2022-06-18')
    expect(a.days.every((d) => d.state === 'insufficient history' && d.z === null)).toBe(true)
    expect(a.most).toBeNull()
  })
})
