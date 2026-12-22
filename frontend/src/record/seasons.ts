// Years laid over each other: running totals to the same calendar date, ranks, and the sentence that says what they show.
import { MONTHS, addDays, daysInMonth, diffDays, isoWeek, isoWeekday, parseISO, type ISODate } from '../util'
import { yearRows } from './series'

const MONTH_AT = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335]
export const SLOTS = 366
const LEAP_SLOT = 59
export const COMPLETE = 0.8 // share of days with a known value that a year needs to be compared (the rule of the analysis server)
const FEWEST_YEARS = 5

/** Place of a calendar date in a year of 366 slots, the same in leap years and others. */
export const slotOf = (d: ISODate): number => MONTH_AT[Number(d.slice(5, 7)) - 1] + Number(d.slice(8)) - 1

export interface Season {
  year: number
  sums: Float64Array // running total per slot
  last: number // slot of the last day with a record
  total: number
  toDate: number // total up to the calendar date asked for
  known: number // days with a record
  complete: boolean
}

/** Running totals of every year. Unknown days add nothing, so years with many of them are marked as not complete. */
export function seasons(start: ISODate, values: ArrayLike<number>, asOf: ISODate): Season[] {
  const at = slotOf(asOf), end = addDays(start, values.length - 1)
  return yearRows({ start, end }).map((r) => {
    const sums = new Float64Array(SLOTS)
    let sum = 0, known = 0, last = -1
    for (let slot = 0; slot < SLOTS; slot++) {
      const gap = r.days === 365 && slot === LEAP_SLOT, day = slot - (r.days === 365 && slot > LEAP_SLOT ? 1 : 0), i = r.first + day
      if (!gap && i >= 0 && i < values.length) {
        last = slot
        if (!Number.isNaN(values[i])) { sum += values[i]; known++ }
      }
      sums[slot] = sum
    }
    return { year: r.year, sums, last, total: sum, toDate: sums[at], known, complete: known / r.days >= COMPLETE }
  })
}

export interface Standing { focus: Season; others: Season[]; above: Season[]; below: Season[] }

/** One year among all other complete years, at the calendar date the seasons were summed to. */
export function standing(all: Season[], year: number): Standing | null {
  const focus = all.find((s) => s.year === year)
  if (!focus) return null
  const others = all.filter((s) => s.year !== year && s.complete)
  return { focus, others, above: others.filter((s) => s.toDate > focus.toDate), below: others.filter((s) => s.toDate < focus.toDate) }
}

export const ordinal = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const list = (years: number[]) => { const y = [...years].sort((a, b) => a - b); return y.length < 2 ? String(y[0]) : `${y.slice(0, -1).join(', ')} and ${y.at(-1)}` }

/** What the comparison shows, as one sentence. `date` is null when whole years are compared. Null when there are too few complete years to say anything. */
export function finding(s: Standing | null, date: string | null, noun: string): string | null {
  if (!s || s.others.length < FEWEST_YEARS) return null
  const year = s.focus.year, above = s.above.map((x) => x.year), below = s.below.map((x) => x.year), by = date ? ` by ${date}` : '', only = date ? `By ${date}, only` : 'Only'
  if (!above.length) return `No other year had as many ${noun}${by} as ${year}.`
  if (above.length <= 3) return `${only} ${list(above)} had more ${noun} than ${year}.`
  if (!below.length) return `Every other year had more ${noun}${by} than ${year}.`
  if (below.length <= 2) return `${only} ${list(below)} had fewer ${noun} than ${year}.`
  return `${date ? `By ${date}, ` : ''}${year} ranks ${ordinal(above.length + 1)} of ${s.others.length + 1} years for ${noun}.`
}

/** Rank of one day among all days with a known value; 1 is the highest. */
export function dayStanding(values: ArrayLike<number>, index: number): { value: number; rank: number; known: number } | null {
  const value = values[index]
  if (value === undefined || Number.isNaN(value)) return null
  let known = 0, higher = 0
  for (let i = 0; i < values.length; i++) { if (Number.isNaN(values[i])) continue; known++; if (values[i] > value) higher++ }
  return { value, rank: higher + 1, known }
}

export interface MonthTotal { year: number; total: number; known: number; days: number; complete: boolean }

/** The same month of every year that the record touches. */
export function monthTotals(start: ISODate, values: ArrayLike<number>, month: number): MonthTotal[] {
  const end = addDays(start, values.length - 1)
  return yearRows({ start, end }).flatMap(({ year }) => {
    const first = `${year}-${String(month).padStart(2, '0')}-01`, days = daysInMonth(year, month), k = diffDays(start, first)
    if (k + days <= 0 || k >= values.length) return []
    let total = 0, known = 0
    for (let i = Math.max(0, k); i < Math.min(values.length, k + days); i++) if (!Number.isNaN(values[i])) { total += values[i]; known++ }
    return [{ year, total, known, days, complete: known / days >= COMPLETE }]
  })
}

export const longDate = (d: ISODate): string => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`
export const dayAndMonth = (d: ISODate): string => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`
export const weekdayName = (d: ISODate): string => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(parseISO(d)).getUTCDay()]

export interface WeekTotal { year: number; week: number; from: ISODate; total: number; known: number }

/** Totals of ISO weeks, Monday to Sunday. The year is the ISO year, which owns the week that holds its first Thursday. */
export function isoWeeks(start: ISODate, values: ArrayLike<number>): WeekTotal[] {
  const out: WeekTotal[] = [], lead = isoWeekday(start) - 1
  for (let i = 0; i < values.length; i++) {
    const n = Math.floor((i + lead) / 7)
    if (!out[n]) { const from = addDays(start, n * 7 - lead), [year, week] = isoWeek(from); out[n] = { year, week, from, total: 0, known: 0 } }
    if (!Number.isNaN(values[i])) { out[n].total += values[i]; out[n].known++ }
  }
  return out
}

export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b), k = s.length >> 1
  return s.length ? (s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) : NaN
}

/** One month against the same month of all other years with enough known days. */
export function monthFinding(list: MonthTotal[], year: number, month: number): string | null {
  const own = list.find((m) => m.year === year), others = list.filter((m) => m.year !== year && m.complete), name = MONTHS[month - 1]
  if (!own || !own.known || others.length < FEWEST_YEARS) return null
  if (others.every((m) => m.total < own.total)) return `No ${name} on record was busier than ${name} ${year}.`
  const usual = median(others.map((m) => m.total)), k = own.total / usual
  if (!(usual > 0)) return null
  if (k >= 0.8 && k <= 1.25) return `${name} ${year} was close to a usual ${name}.`
  if (k > 1) return `${name} ${year} had ${k.toFixed(k < 10 ? 1 : 0)} times the detections of a usual ${name}.`
  return `${name} ${year} had ${k < 0.01 ? 'less than 1' : Math.round(k * 100)}% of the detections of a usual ${name}.`
}

/** What the record says about one day; continues a sentence that starts with its date. */
export function dayFinding(d: { value: number; rank: number; known: number } | null): string {
  if (!d) return 'has no record in this series.'
  const days = `${d.known.toLocaleString('en-US')} days on record`
  if (d.value === 0) return 'passed without a detection.'
  if (d.rank === 1) return `was the busiest of ${days}.`
  if (d.rank <= 100) return `was the ${ordinal(d.rank)} busiest of ${days}.`
  const lower = Math.floor((1 - d.rank / d.known) * 100)
  return lower >= 50 ? `was busier than ${lower}% of the ${days}.` : `was quieter than ${Math.floor(((d.rank - 1) / d.known) * 100)}% of the ${days}.`
}

/** Median of the days within a week of the same calendar date in all other years. Null with too few years to call anything usual. */
export function usualFor(start: ISODate, values: ArrayLike<number>, date: ISODate, reach = 7): { median: number; years: number } | null {
  const own = Number(date.slice(0, 4)), first = Number(start.slice(0, 4)), last = Number(addDays(start, values.length - 1).slice(0, 4)), pool: number[] = []
  let years = 0
  for (let y = first; y <= last; y++) {
    if (y === own) continue
    const mid = diffDays(start, `${y}${date.slice(4) === '-02-29' ? '-02-28' : date.slice(4)}`), found = pool.length
    for (let i = Math.max(0, mid - reach); i <= Math.min(values.length - 1, mid + reach); i++) if (!Number.isNaN(values[i])) pool.push(values[i])
    if (pool.length > found) years++
  }
  return years >= FEWEST_YEARS ? { median: median(pool), years } : null
}
