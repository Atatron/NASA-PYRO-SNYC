// The test without Aqua, put into spans of days and into one year.
import type { LeftOut } from '../fusion'
import { SLOTS, slotOf } from '../record/seasons'
import { addDays, type ISODate } from '../util'

export interface Span { start: ISODate; days: number; aqua: number; estimate: number }

/** Means per tested day over spans of equal length. A span without a tested day keeps zero days and no value, so that nobody reads it as a time without fire. */
export function testedSpans(t: LeftOut, length: number): Span[] {
  if (!t.start) return []
  return Array.from({ length: Math.ceil(t.aqua.length / length) }, (_, k) => {
    let days = 0, aqua = 0, estimate = 0
    for (let i = k * length; i < Math.min(t.aqua.length, (k + 1) * length); i++) {
      if (t.aqua[i] === null) continue
      days++
      aqua += t.aqua[i]!
      estimate += t.estimate[i]!
    }
    return { start: addDays(t.start!, k * length), days, aqua: days ? aqua / days : NaN, estimate: days ? estimate / days : NaN }
  })
}

/** One year in 366 places; days without a test are NaN. */
export function testedDays(t: LeftOut, year: number): { aqua: Float32Array; estimate: Float32Array } {
  const aqua = new Float32Array(SLOTS).fill(NaN), estimate = new Float32Array(SLOTS).fill(NaN)
  if (!t.start) return { aqua, estimate }
  const from = Math.round((Date.UTC(year, 0, 1) - Date.parse(t.start)) / 86400000)
  for (let i = 0, d = `${year}-01-01`; d.startsWith(String(year)); i++, d = addDays(d, 1)) {
    const a = t.aqua[from + i], e = t.estimate[from + i]
    if (a == null || e == null) continue
    aqua[slotOf(d)] = a
    estimate[slotOf(d)] = e
  }
  return { aqua, estimate }
}
