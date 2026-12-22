// The rules for seasons, critical periods and unusual days, as backend/pyrosync/insights.py defines them.
// They run here too, so that the pages answer from the packed record before the analysis server is awake.
// rules.fixture.json holds both implementations to the same numbers.
import { MONTHS, addDays, diffDays, type ISODate } from '../util'
import { yearRows } from './series'

export const COMPLETE_YEAR = 0.8 // share of known days
export const FEWEST_YEARS = 5
const WEEKS = 52, WEEK_KNOWN = 5, SEASON_LEAST = 10
const REACH = 15, WINDOW_KNOWN = 0.8 * (2 * REACH + 1), FLOOR = 0.25, LEAST_EXCESS = 3

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
const FIRST_OF = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
/** Day 1 to 365 on a calendar without 29 February, which shares the place of the 28th. */
export const dayOf365 = (d: ISODate): number => (d.endsWith('-02-29') ? 59 : FIRST_OF[Number(d.slice(5, 7)) - 1] + Number(d.slice(8)))
/** Week 0 to 51 of the year in steps of seven days from 1 January; the last one runs to 31 December. */
export const weekOf = (d: ISODate): number => weekOfDay(diffDays(`${d.slice(0, 4)}-01-01`, d))
const weekOfDay = (index: number) => Math.min(Math.floor(index / 7), WEEKS - 1)

const halfEven = (x: number) => { const r = Math.round(x); return x % 1 === 0.5 && r % 2 ? r - 1 : r }
/** "26 August" for day 238. */
export function dayOnCalendar(day: number): string {
  const d = halfEven(day), m = FIRST_OF.filter((f) => f < d).length - 1
  return `${d - FIRST_OF[m]} ${MONTHS[m]}`
}
/** "24 to 30 September" for week 38. */
export function weekSpan(week: number): string {
  const a = dayOnCalendar(week * 7 + 1), b = dayOnCalendar(week === WEEKS - 1 ? 365 : week * 7 + 7)
  return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]} to ${b}` : `${a} to ${b}`
}

const ascending = (v: ArrayLike<number>) => Float64Array.from(v).sort()
function at(sorted: Float64Array, q: number): number {
  const k = (q / 100) * (sorted.length - 1), i = Math.floor(k)
  return sorted[i] + (sorted[Math.min(sorted.length - 1, i + 1)] - sorted[i]) * (k - i)
}
export const percentile = (v: ArrayLike<number>, q: number): number => at(ascending(v), q)

interface Year { year: number; first: number; days: number; known: number; total: number; complete: boolean }
interface History { start: ISODate; values: ArrayLike<number>; n: number; years: Year[] }

function history(start: ISODate, all: ArrayLike<number>, asOf: ISODate): History {
  const n = Math.min(all.length, diffDays(start, asOf) + 1)
  const years = yearRows({ start, end: addDays(start, n - 1) }).map((r) => {
    let known = 0, total = 0
    for (let i = Math.max(0, r.first); i < Math.min(n, r.first + r.days); i++) if (!Number.isNaN(all[i])) { known++; total += all[i] }
    return { ...r, known, total, complete: known / r.days >= COMPLETE_YEAR }
  })
  return { start, values: all, n, years }
}
const value = (h: History, i: number) => (i >= 0 && i < h.n ? h.values[i] : NaN)

/** Mean of the known days per week; null with fewer than five of them. */
function weekly(h: History, y: Year): (number | null)[] {
  const sum = new Float64Array(WEEKS), known = new Uint8Array(WEEKS)
  for (let d = 0; d < y.days; d++) { const v = value(h, y.first + d); if (!Number.isNaN(v)) { sum[weekOfDay(d)] += v; known[weekOfDay(d)]++ } }
  return Array.from(sum, (s, w) => (known[w] >= WEEK_KNOWN ? s / known[w] : null))
}

/** Running total on the 365-day calendar. Unknown days add nothing. */
function running(h: History, y: Year): Float64Array {
  const out = new Float64Array(365), long = leap(y.year)
  for (let d = 0; d < y.days; d++) { const v = value(h, y.first + d); if (!Number.isNaN(v)) out[long && d > 58 ? d - 1 : d] += v }
  for (let i = 1; i < 365; i++) out[i] += out[i - 1]
  return out
}

export interface SeasonPoint { median: number; early: number; late: number } // days of a 365-day year
export interface SeasonYear { year: number; total: number; onset: number | null; peak: number | null; end: number | null }
export interface UsualWeek { median: number | null; low: number | null; high: number | null; years: number }
export interface Status { asOf: ISODate; total: number; median: number; below: number; of: number; known: number; days: number; band: string }
export interface Regime {
  year: number; reference: number[]; weeks: UsualWeek[]; focusWeeks: (number | null)[]; peakWeek: number | null
  season: Record<'onset' | 'peak' | 'end', SeasonPoint> | null; byYear: SeasonYear[]; usual: number[]; cv: number | null; status: Status | null
}

function seasonOf(sums: Float64Array): { onset: number; peak: number; end: number } | null {
  const total = sums[364], day = (share: number) => sums.findIndex((v) => v >= share * total) + 1
  return total < SEASON_LEAST ? null : { onset: day(0.1), peak: day(0.5), end: day(0.9) }
}

const bandOf = (p: number) => (p >= 90 ? 'among the highest on record' : p >= 75 ? 'above the usual range' : p > 25 ? 'within the usual range' : p > 10 ? 'below the usual range' : 'among the lowest on record')

function statusOf(h: History, y: Year | undefined, own: Float64Array | null, sums: Float64Array[]): Status | null {
  let last = -1
  if (y) for (let d = 0; d < y.days; d++) if (!Number.isNaN(value(h, y.first + d))) last = d
  if (!y || !own || last < 0) return null
  const asOf = addDays(h.start, y.first + last), i = dayOf365(asOf) - 1, total = own[i], others = sums.map((s) => s[i])
  const below = others.filter((v) => v < total).length, same = others.filter((v) => v === total).length
  return { asOf, total, median: percentile(others, 50), below, of: others.length, known: y.known, days: last + 1, band: bandOf((100 * (below + same / 2)) / others.length) }
}

/** The usual year of an area and where the year of `asOf` stands in it. Null with fewer than five complete other years. */
export function regime(start: ISODate, values: ArrayLike<number>, asOf: ISODate): Regime | null {
  const h = history(start, values, asOf), year = Number(asOf.slice(0, 4)), refs = h.years.filter((y) => y.complete && y.year !== year), focus = h.years.find((y) => y.year === year)
  if (refs.length < FEWEST_YEARS) return null
  const byWeek = refs.map((y) => weekly(h, y)), sums = refs.map((y) => running(h, y)), own = focus ? running(h, focus) : null
  const weeks = Array.from({ length: WEEKS }, (_, w): UsualWeek => {
    const v = byWeek.map((x) => x[w]).filter((x): x is number => x !== null), enough = v.length >= FEWEST_YEARS, s = ascending(v)
    return { years: v.length, median: enough ? at(s, 50) : null, low: enough ? at(s, 10) : null, high: enough ? at(s, 90) : null }
  })
  const byYear = refs.map((y, i): SeasonYear => ({ year: y.year, total: y.total, ...(seasonOf(sums[i]) ?? { onset: null, peak: null, end: null }) }))
  const point = (k: 'onset' | 'peak' | 'end'): SeasonPoint | null => {
    const v = ascending(byYear.map((y) => y[k]).filter((x): x is number => x !== null))
    return v.length >= FEWEST_YEARS ? { median: at(v, 50), early: at(v, 10), late: at(v, 90) } : null
  }
  const onset = point('onset'), peak = point('peak'), end = point('end'), totals = refs.map((y) => y.total), mean = totals.reduce((a, b) => a + b, 0) / totals.length
  const spread = Math.sqrt(totals.reduce((a, b) => a + (b - mean) ** 2, 0) / (totals.length - 1))
  return {
    year, reference: refs.map((y) => y.year), weeks, focusWeeks: focus ? weekly(h, focus) : Array<null>(WEEKS).fill(null), byYear,
    peakWeek: weeks.reduce<number | null>((best, w, i) => (w.median !== null && (best === null || w.median > weeks[best].median!) ? i : best), null),
    season: onset && peak && end ? { onset, peak, end } : null, usual: Array.from({ length: 365 }, (_, i) => percentile(sums.map((s) => s[i]), 50)),
    cv: mean > 0 ? spread / mean : null, status: statusOf(h, focus, own, sums),
  }
}

export interface CriticalPeriod { year: number; start: ISODate; end: ISODate; days: number; peak: number; peakDate: ISODate; total: number; excess: number; threshold: number; open: boolean }
export interface Critical { percentile: number; periods: CriticalPeriod[]; weeks: { known: number; critical: number }[]; byYear: { year: number; days: number; periods: number }[]; thresholds: Map<number, number>; years: number[] }

/** The percentile of all known days in all other complete years. The year under test never sets its own threshold. */
function thresholds(h: History, q: number): Map<number, number> {
  const full = h.years.filter((y) => y.complete), days = new Map(full.map((y) => [y.year, Float64Array.from({ length: y.days }, (_, d) => value(h, y.first + d)).filter((v) => !Number.isNaN(v))]))
  return new Map(h.years.map((y) => {
    const others = full.filter((o) => o.year !== y.year), pool = new Float64Array(others.reduce((a, o) => a + days.get(o.year)!.length, 0))
    let k = 0
    for (const o of others) { pool.set(days.get(o.year)!, k); k += days.get(o.year)!.length }
    return [y.year, at(pool.sort(), q)]
  }))
}

function periodsAbove(h: History, limit: Map<number, number>, fewestDays: number): CriticalPeriod[] {
  const out: CriticalPeriod[] = [], years = h.years.flatMap((y) => Array<number>(y.days).fill(y.year)), offset = h.years[0].first
  let from = -1
  const close = (to: number) => {
    if (from < 0 || to - from + 1 < fewestDays) return
    let peak = from, total = 0, excess = 0
    for (let i = from; i <= to; i++) { const v = h.values[i]; total += v; excess += v - limit.get(years[i - offset])!; if (v > h.values[peak]) peak = i }
    const open = to === h.n - 1 || from === 0 || Number.isNaN(value(h, from - 1)) || Number.isNaN(value(h, to + 1))
    out.push({ year: years[from - offset], start: addDays(h.start, from), end: addDays(h.start, to), days: to - from + 1, peak: h.values[peak], peakDate: addDays(h.start, peak), total, excess, threshold: limit.get(years[from - offset])!, open })
  }
  for (let i = 0; i <= h.n; i++) {
    const v = value(h, i), above = i < h.n && v > limit.get(years[i - offset])! && v >= 1
    if (above && from < 0) from = i
    if (!above) { close(i - 1); from = -1 }
  }
  return out
}

/** Runs of at least three days above the percentile, the largest first, and how often each week of the year was in one. */
export function critical(start: ISODate, values: ArrayLike<number>, asOf: ISODate, q: number, fewestDays = 3): Critical | null {
  const h = history(start, values, asOf), full = h.years.filter((y) => y.complete)
  if (full.length < FEWEST_YEARS + 1) return null
  const limit = thresholds(h, q), found = periodsAbove(h, limit, fewestDays), inside = new Uint8Array(h.n)
  for (const p of found) inside.fill(1, diffDays(start, p.start), diffDays(start, p.end) + 1)
  const weeks = Array.from({ length: WEEKS }, () => ({ known: 0, critical: 0 }))
  const byYear = full.map((y) => {
    const known = new Uint8Array(WEEKS), hit = new Uint8Array(WEEKS)
    let days = 0
    for (let d = 0; d < y.days; d++) { const i = y.first + d, w = weekOfDay(d); if (!Number.isNaN(value(h, i))) known[w]++; if (inside[i]) { hit[w] = 1; days++ } }
    for (let w = 0; w < WEEKS; w++) if (known[w] >= WEEK_KNOWN) { weeks[w].known++; weeks[w].critical += hit[w] }
    return { year: y.year, days, periods: found.filter((p) => p.year === y.year).length }
  })
  return { percentile: q, periods: [...found].sort((a, b) => b.excess - a.excess), weeks, byYear, thresholds: limit, years: full.map((y) => y.year) }
}

export type Band = 'exceptional' | 'well above normal' | 'above normal' | 'normal' | 'below normal'
export const BANDS: Band[] = ['exceptional', 'well above normal', 'above normal', 'normal', 'below normal']
export interface Scored { value: number | null; z: number | null; band: Band | null; state: 'scored' | 'unknown coverage' | 'insufficient history'; median?: number; p25?: number; p75?: number; higherThan?: number; years?: number }
export type DayScore = Scored & { date: ISODate }
export type WeekScore = Scored & { year: number; week: number }

/** Distance from the usual on a logarithmic scale, by median and median deviation, so that a few extreme years do not hide the next one. */
function score(x: number, refs: ArrayLike<number>, years: number): Scored {
  const s = ascending(refs), logs = s.map(Math.log1p), mid = at(logs, 50), dev = at(logs.map((v) => Math.abs(v - mid)).sort(), 50)
  const z = (Math.log1p(x) - mid) / Math.max(1.4826 * dev, FLOOR), median = at(s, 50), p25 = at(s, 25), p75 = at(s, 75)
  let band: Band = z >= 3 ? 'exceptional' : z >= 2 ? 'well above normal' : z >= 1 ? 'above normal' : 'normal'
  if (!(x > p75 && x - median >= LEAST_EXCESS)) band = 'normal' // one or two detections in an empty season stay normal
  if (z <= -1 && median > 0 && x < p25) band = 'below normal'
  return { value: x, z, band, state: 'scored', median, p25, p75, higherThan: (100 * s.filter((v) => v < x).length) / s.length, years }
}

export interface Unusual { days: DayScore[]; weeks: WeekScore[]; byBand: Record<Band, number>; most: DayScore | null }

/** Compares every day between two dates with the days around the same date in earlier complete years. */
export function unusual(start: ISODate, values: ArrayLike<number>, from: ISODate, to: ISODate): Unusual {
  const h = history(start, values, to), full = h.years.filter((y) => y.complete), a = Math.max(0, diffDays(start, from))
  const days = Array.from({ length: Math.max(0, h.n - a) }, (_, k): DayScore => {
    const date = addDays(start, a + k), v = value(h, a + k), year = Number(date.slice(0, 4))
    if (Number.isNaN(v)) return { date, value: null, z: null, band: null, state: 'unknown coverage' }
    const pool: number[] = []
    let years = 0
    for (const y of full) {
      if (y.year >= year) break
      const mid = diffDays(start, `${y.year}${date.endsWith('-02-29') && !leap(y.year) ? '-02-28' : date.slice(4)}`), near: number[] = []
      for (let i = mid - REACH; i <= mid + REACH; i++) { const x = value(h, i); if (!Number.isNaN(x)) near.push(x) }
      if (near.length >= WINDOW_KNOWN) { years++; pool.push(...near) }
    }
    return years < FEWEST_YEARS ? { date, value: v, z: null, band: null, state: 'insufficient history', years } : { date, ...score(v, pool, years) }
  })
  const byWeek = new Map(h.years.map((y) => [y.year, weekly(h, y)])), weeks: WeekScore[] = []
  for (const d of days) {
    const year = Number(d.date.slice(0, 4)), week = weekOf(d.date)
    if (weeks.at(-1)?.year === year && weeks.at(-1)?.week === week) continue
    const v = byWeek.get(year)![week], refs = full.filter((y) => y.year < year).map((y) => byWeek.get(y.year)![week]).filter((x): x is number => x !== null)
    weeks.push({ year, week, ...(v === null ? { value: null, z: null, band: null, state: 'unknown coverage' } : refs.length < FEWEST_YEARS ? { value: v, z: null, band: null, state: 'insufficient history' } : score(v, refs, refs.length)) })
  }
  const scored = days.filter((d) => d.z !== null)
  return { days, weeks, byBand: Object.fromEntries(BANDS.map((b) => [b, scored.filter((d) => d.band === b).length])) as Record<Band, number>, most: scored.reduce<DayScore | null>((m, d) => (!m || d.z! > m.z! ? d : m), null) }
}
