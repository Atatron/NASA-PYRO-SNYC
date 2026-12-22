// Sums over months, weeks and pairs of years of one daily series. NaN is a day without a record and is never counted as zero.
import { addDays, daysInMonth, diffDays, fmtFine, isoWeekday, type ISODate } from '../util'
import { SLOTS, slotOf } from './seasons'

export interface MonthSum { label: string; year: number; month: number; start: ISODate; total: number; known: number; days: number }

function add(start: ISODate, values: ArrayLike<number>, from: ISODate, days: number): { total: number; known: number } {
  const a = diffDays(start, from)
  let total = 0, known = 0
  for (let i = Math.max(0, a); i < Math.min(values.length, a + days); i++) if (!Number.isNaN(values[i])) { total += values[i]; known++ }
  return { total, known }
}

export function monthSums(start: ISODate, values: ArrayLike<number>): MonthSum[] {
  const end = addDays(start, values.length - 1), out: MonthSum[] = []
  for (let year = Number(start.slice(0, 4)), month = Number(start.slice(5, 7)); ; month === 12 ? (year++, month = 1) : month++) {
    const label = `${year}-${String(month).padStart(2, '0')}`, first = `${label}-01`, days = daysInMonth(year, month)
    if (first > end) return out
    out.push({ label, year, month, start: first, days, ...add(start, values, first, days) })
  }
}

export interface Peak { start: ISODate; end: ISODate; total: number; known: number; days: number }

const top = (all: Peak[], n: number) => all.filter((p) => p.total > 0).sort((a, b) => b.total - a.total || (a.start < b.start ? -1 : 1)).slice(0, n)

/** The highest days, weeks from Monday to Sunday, and calendar months. */
export function busiest(start: ISODate, values: ArrayLike<number>, n: number): { days: Peak[]; weeks: Peak[]; months: Peak[] } {
  const days = Array.from({ length: values.length }, (_, i) => i).filter((i) => values[i] > 0).map((i) => { const d = addDays(start, i); return { start: d, end: d, total: values[i], known: 1, days: 1 } })
  const monday = addDays(start, 1 - isoWeekday(start)), weeks: Peak[] = []
  for (let w = monday; diffDays(start, w) < values.length; w = addDays(w, 7)) weeks.push({ start: w, end: addDays(w, 6), days: 7, ...add(start, values, w, 7) })
  const months = monthSums(start, values).map((m) => ({ start: m.start, end: addDays(m.start, m.days - 1), total: m.total, known: m.known, days: m.days }))
  return { days: top(days, n), weeks: top(weeks, n), months: top(months, n) }
}

export interface Pair { a: Float32Array; b: Float32Array; months: { a: number; b: number; days: number }[]; total: { a: number; b: number; days: number } }

const yearSlots = (start: ISODate, values: ArrayLike<number>, year: number): Float32Array => {
  const out = new Float32Array(SLOTS).fill(NaN), first = diffDays(start, `${year}-01-01`), n = diffDays(`${year}-01-01`, `${year + 1}-01-01`)
  for (let i = 0; i < n; i++) if (first + i >= 0 && first + i < values.length) out[slotOf(addDays(`${year}-01-01`, i))] = values[first + i]
  return out
}

/** Two years by calendar date. The sums take only dates on which both have a record. */
export function pair(start: ISODate, values: ArrayLike<number>, yearA: number, yearB: number): Pair {
  const a = yearSlots(start, values, yearA), b = yearSlots(start, values, yearB), months = Array.from({ length: 12 }, () => ({ a: 0, b: 0, days: 0 })), total = { a: 0, b: 0, days: 0 }
  for (let slot = 0; slot < SLOTS; slot++) {
    if (Number.isNaN(a[slot]) || Number.isNaN(b[slot])) continue
    const m = months[Number(addDays('2000-01-01', slot).slice(5, 7)) - 1]
    for (const sum of [m, total]) { sum.a += a[slot]; sum.b += b[slot]; sum.days++ }
  }
  return { a, b, months, total }
}

/** Two years compared in a sentence, as the words before the first year, between the two and after the second. */
export function pairSentence(a: number, b: number, noun: string): [string, string, string] {
  if (a === 0 && b === 0) return ['Neither ', ' nor ', ` had any ${noun}`]
  if (b === 0) return ['', ` had ${fmtFine(a)} ${a === 1 ? noun.replace(/s$/, '') : noun}, `, ' had none']
  if (a === 0) return ['', ` had no ${noun}, `, ` had ${fmtFine(b)}`]
  const r = a / b
  if (r >= 9.95) return ['', ` had ${Math.round(r)} times the ${noun} of `, '']
  if (r >= 1.95) return ['', ` had ${r.toLocaleString('en-US', { maximumFractionDigits: 1 })} times the ${noun} of `, '']
  if (Math.abs(r - 1) < 0.05) return ['', ` had about as many ${noun} as `, '']
  if (r < 0.3) return ['', ` had ${Math.max(1, Math.round(r * 100))}% of the ${noun} of `, '']
  return ['', ` had ${Math.round(Math.abs(r - 1) * 100)}% ${r > 1 ? 'more' : 'fewer'} ${noun} than `, '']
}

export function extremes(years: { year: number; total: number; complete: boolean }[]): { most: number; least: number } | null {
  const fit = years.filter((y) => y.complete).sort((a, b) => b.total - a.total)
  return fit.length < 2 ? null : { most: fit[0].year, least: fit.at(-1)!.year }
}
