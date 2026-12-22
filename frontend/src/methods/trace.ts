// How the counts of one day become one number. The page shows this sum, and a test holds it against the packed record.
import type { Inventory } from '../api'
import type { DailyTotals } from '../record/format'
import { detections } from '../atlas/words'
import { fmtFine } from '../util'

export interface TraceRow { key: string; count: number | null; factor: number | null; value: number | null }
export interface Trace { rows: TraceRow[]; total: number; mean: number | null; used: number }

/** `counts`: null when the satellite has no record of that day. A satellite without a factor is listed and left out. */
export function trace(counts: Record<string, number | null>, factors: Record<string, number>, order: string[]): Trace {
  const all: Record<string, number> = { Aqua: 1, ...factors }
  const rows = order.filter((key) => key in counts).map((key): TraceRow => {
    const count = counts[key], factor = all[key] ?? null
    return { key, count, factor, value: count === null || factor === null ? null : count * factor }
  })
  const values = rows.flatMap((r) => (r.value === null ? [] : [r.value]))
  return { rows, total: rows.reduce((n, r) => n + (r.count ?? 0), 0), used: values.length, mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null }
}

export function countsOf(d: DailyTotals, platforms: readonly string[], day: number): Record<string, number | null> {
  return Object.fromEntries(platforms.map((p, k) => [p, d.known[day] & (1 << k) ? (d.detections as Record<string, ArrayLike<number>>)[p][day] : null]))
}

export const traceTitle = (t: Trace): string =>
  t.total === 0 ? 'No detections on this day' : t.mean === null ? `${detections(t.total)}, and no harmonized number` : `How ${detections(t.total)} ${t.total === 1 ? 'becomes' : 'become'} ${fmtFine(t.mean)}`

export interface Holding { platform: string; rows: number; parts: { stream: string; provisional: boolean; first: string; last: string; rows: number }[] }

/** What the archive holds of every satellite: final processing first, then the provisional months. */
export function holdings(products: Inventory['products'], order: string[]): Holding[] {
  return order.map((platform) => {
    const own = products.filter((p) => p.platform === platform), streams = [...new Set(own.map((p) => p.stream))]
    const parts = streams.map((stream) => {
      const of = own.filter((p) => p.stream === stream)
      return { stream, provisional: stream !== 'SP', first: of.map((p) => p.first_date).sort()[0], last: of.map((p) => p.last_date).sort().at(-1)!, rows: of.reduce((n, p) => n + p.rows, 0) }
    }).sort((a, b) => a.first.localeCompare(b.first))
    return { platform, rows: parts.reduce((n, p) => n + p.rows, 0), parts }
  }).filter((h) => h.parts.length > 0)
}

export interface LeftOut { low: number; other: number }
/** What the default filters remove. The two groups overlap, so they are named apart and never added. */
export function leftOut(inv: Pick<Inventory, 'type_counts' | 'confidence_counts'>): LeftOut {
  return {
    low: inv.confidence_counts.filter((c) => c.category === 'low').reduce((n, c) => n + c.rows, 0),
    other: inv.type_counts.filter((t) => t.type_code !== null && t.type_code !== 0).reduce((n, t) => n + t.rows, 0),
  }
}
