// Daily series of the packed record as the pages show them. NaN means unknown: the satellite has no record for that day.
import { addDays, diffDays, parseISO, type ISODate } from '../util'
import type { DailyTotals, Manifest } from './format'
import type { Platform } from './orbit'

export const SERIES_PLATFORMS: Record<string, Platform[]> = { MODIS: ['Terra', 'Aqua'], VIIRS_SNPP: ['SNPP'], VIIRS_N20: ['N20'], VIIRS_N21: ['N21'] }

/** Detections per day of one series, or the harmonized index. A sum over satellites is unknown only when none of them has a record. */
export function dailySeries(d: DailyTotals, platforms: readonly Platform[], series: string): Float32Array {
  if (series === 'FUSED') return d.fused
  const on = (SERIES_PLATFORMS[series] ?? []).map((p) => ({ p, bit: 1 << platforms.indexOf(p) }))
  const out = new Float32Array(d.days).fill(NaN)
  for (let i = 0; i < d.days; i++) for (const { p, bit } of on) if (d.known[i] & bit) out[i] = (Number.isNaN(out[i]) ? 0 : out[i]) + d.detections[p][i]
  return out
}

/** The part of a series between two dates; days outside the record are unknown. */
export function sliceDays(values: ArrayLike<number>, start: ISODate, from: ISODate, to: ISODate): Float32Array {
  const a = diffDays(start, from), n = diffDays(from, to) + 1
  return Float32Array.from({ length: Math.max(0, n) }, (_, i) => values[a + i] ?? NaN)
}

export interface YearRow { year: number; first: number; days: number } // `first`: index of 1 January in the series (negative before its start)

/** Rows of a year-by-day matrix, oldest first. */
export function yearRows(m: Pick<Manifest, 'start' | 'end'>): YearRow[] {
  const a = Number(m.start.slice(0, 4)), b = Number(m.end.slice(0, 4))
  return Array.from({ length: b - a + 1 }, (_, i) => ({ year: a + i, first: diffDays(m.start, `${a + i}-01-01`), days: diffDays(`${a + i}-01-01`, `${a + i + 1}-01-01`) }))
}

/** Value at a share of the ordered known values, for colour scales that one extreme day must not flatten. */
export function quantile(values: ArrayLike<number>, q: number): number {
  const v = Float32Array.from(Array.from(values).filter((x) => !Number.isNaN(x))).sort()
  return v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : 0
}

/** The value that gets the last colour. Where nearly every day is empty the highest day sets it. */
export function scaleTop(values: ArrayLike<number>, q: number): number {
  const at = quantile(values, q)
  return at > 0 ? at : Array.from(values).reduce<number>((m, v) => (v > m ? v : m), 0) || 1
}

/** Longest gap-free overview of one year: total of the known days and how many there are. */
export function yearTotal(values: ArrayLike<number>, row: YearRow): { total: number; known: number } {
  let total = 0, known = 0
  for (let i = Math.max(0, row.first); i < Math.min(values.length, row.first + row.days); i++) if (!Number.isNaN(values[i])) { total += values[i]; known++ }
  return { total, known }
}

const LINE = 13 // px that a line of 12 px text needs
const thinned = (rowHeight: number) => Math.max(1, Math.ceil(LINE / rowHeight))

/** The rows of a picture that get their name when rows may be thinner than text. Counted back from the last, so that the current year keeps its own. */
export function namedRows(count: number, rowHeight: number): Set<number> {
  const every = thinned(rowHeight)
  return new Set(Array.from({ length: count }, (_, i) => i).filter((i) => (count - 1 - i) % every === 0))
}

/** The same for the totals beside the rows: the last one and then the largest, which are the ones a reader looks for. */
export function numberedRows(totals: number[], rowHeight: number): Set<number> {
  const apart = thinned(rowHeight), largestFirst = totals.map((_, i) => i).sort((a, b) => totals[b] - totals[a])
  return largestFirst.reduce((out, i) => ([...out].every((k) => Math.abs(k - i) >= apart) ? new Set([...out, i]) : out), new Set([totals.length - 1]))
}

export const dayAt = (start: ISODate, index: number): ISODate => addDays(start, index)
export const dayOfYear = (d: ISODate): number => Math.round((parseISO(d) - Date.UTC(Number(d.slice(0, 4)), 0, 1)) / 86400000)
