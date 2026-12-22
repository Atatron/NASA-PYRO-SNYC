// What every satellite counted by itself in the chosen days: sums, one comparison on shared days, and the daily curve in as many steps as the screen has room for.
import type { Daily } from '../api'
import { MON3, addDays, diffDays, type ISODate } from '../util'

/** The satellites by the start of their record, on every figure. */
export const ORDER = ['Terra', 'Aqua', 'MODIS', 'SNPP', 'VIIRS_SNPP', 'N20', 'VIIRS_N20', 'N21', 'VIIRS_N21']

export interface Side { key: string; name: string; values: Float32Array; sum: number; days: number; peak: number; first: number; last: number } // `first`, `last`: days with a record, -1 without any

export function sides(each: { key: string; values: ArrayLike<number> }[], names: Record<string, string>, from: number, to: number): Side[] {
  return each.map(({ key, values }) => {
    const v = Float32Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => values[from + i] ?? NaN), known = Array.from(v, (_, i) => i).filter((i) => !Number.isNaN(v[i]))
    return { key, name: names[key] ?? key, values: v, sum: known.reduce((s, i) => s + v[i], 0), days: known.length, peak: known.reduce((m, i) => Math.max(m, v[i]), 0), first: known[0] ?? -1, last: known[known.length - 1] ?? -1 }
  })
}

/** Sum of `a` divided by the sum of `b` over the days that both have a record of. */
export function onSharedDays(a: Side, b: Side): { ratio: number | null; days: number } {
  let x = 0, y = 0, days = 0
  for (let i = 0; i < a.values.length; i++) {
    if (Number.isNaN(a.values[i]) || Number.isNaN(b.values[i])) continue
    x += a.values[i]
    y += b.values[i]
    days++
  }
  return { ratio: y > 0 ? x / y : null, days }
}

/** The largest count against Aqua, or against the smallest count when Aqua has no record. */
export function sideFinding(all: Side[]): string {
  const seen = all.filter((s) => s.days > 0)
  if (!seen.length) return 'No satellite has a record of these days'
  if (seen.length === 1) return `Only ${seen[0].name} has a record of these days`
  const perDay = (s: Side) => s.sum / s.days, order = [...seen].sort((a, b) => perDay(b) - perDay(a)), base = seen.find((s) => s.key === 'Aqua' && s.sum > 0) ?? order[order.length - 1], top = order.find((s) => s !== base)!
  const { ratio } = onSharedDays(top, base)
  if (ratio === null) return seen.some((s) => s.sum > 0) ? `${top.name} counted fires on these days, ${base.name} none` : 'No satellite counted a fire on these days'
  if (ratio < 1.1 && ratio > 0.9) return `${top.name} and ${base.name} counted about the same`
  return ratio >= 1.1 ? `${top.name} counted ${ratio.toFixed(1)} times what ${base.name} did` : `${base.name} counted more than any other satellite`
}

/** Mean per day of equal steps; a step without a known day is NaN. */
export function steps(values: ArrayLike<number>, size: number): Float32Array {
  return Float32Array.from({ length: Math.ceil(values.length / size) }, (_, k) => {
    let sum = 0, n = 0
    for (let i = k * size; i < Math.min(values.length, (k + 1) * size); i++) if (!Number.isNaN(values[i])) { sum += values[i]; n++ }
    return n ? sum / n : NaN
  })
}

/** Dates to write under a time axis: days, months or years, as many as have room. `at`: days since `start`. */
export function dateTicks(start: ISODate, end: ISODate, room: number): { at: number; label: string }[] {
  const span = diffDays(start, end) + 1, y0 = Number(start.slice(0, 4)), m0 = Number(start.slice(5, 7)) - 1, months = (Number(end.slice(0, 4)) - y0) * 12 + Number(end.slice(5, 7)) - 1 - m0 + 1
  if (span <= 62) {
    const step = [1, 2, 5, 7, 14, 31].find((s) => span / s <= room) ?? 62
    return Array.from({ length: Math.ceil(span / step) }, (_, i) => ({ at: i * step, d: addDays(start, i * step) })).map(({ at, d }) => ({ at, label: `${Number(d.slice(8))} ${MON3[Number(d.slice(5, 7)) - 1]}` }))
  }
  const step = [1, 2, 3, 6, 12, 24, 60, 120].find((s) => months / s <= room) ?? 240
  return Array.from({ length: months }, (_, i) => m0 + i).filter((m) => m % step === 0 && (step < 24 || (y0 + m / 12) % (step / 12) === 0)).map((m) => {
    const y = y0 + Math.floor(m / 12), first = `${y}-${String((m % 12) + 1).padStart(2, '0')}-01`
    return { at: diffDays(start, first), label: step >= 12 || m % 12 === 0 ? String(y) : MON3[m % 12] }
  }).filter((t) => t.at >= 0)
}

export interface Share { key: string; name: string; cells: number; share: number; night: number | null }
export interface Shares { union: number; sum: number; each: Share[] }

/** How many of all cells with fire each sensor found by itself. A cell that burns on two days counts twice. */
export function shares(d: Daily, names: Record<string, string>): Shares {
  const total = (xs: ArrayLike<number>) => Array.from(xs).reduce((a, b) => a + b, 0), union = total(d.series.UNION?.cells ?? [])
  const each = Object.entries(d.series).filter(([k]) => k !== 'UNION' && k !== 'FUSED').map(([key, s]) => {
    const cells = total(s.cells), seen = total(s.detections)
    return { key, name: names[key] ?? key, cells, share: union ? cells / union : 0, night: seen ? total(s.night) / seen : null }
  }).filter((s) => s.cells > 0).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
  return { union, sum: each.reduce((a, s) => a + s.cells, 0), each }
}
