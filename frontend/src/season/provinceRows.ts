// The year of every province against its own past, from the packed daily totals.
import type { Outline } from '../record/client'
import type { DailyTotals } from '../record/format'
import type { Platform } from '../record/orbit'
import { median, seasons, standing, type Season } from '../record/seasons'
import { dailySeries } from '../record/series'
import { shortName } from '../globe/area'

export const FEWEST = 10 // detections in a usual year, below which "times the usual" says nothing

export interface Province { id: string; name: string; toDate: number; usual: number; times: number | null; place: number; of: number; density: number; years: { year: number; toDate: number; complete: boolean }[] }

export function provinceRow(o: Pick<Outline, 'id' | 'name' | 'km2'>, all: Season[], year: number): Province | null {
  const s = standing(all, year)
  if (!s) return null
  const usual = s.others.length ? median(s.others.map((x) => x.toDate)) : NaN
  return {
    id: o.id, name: shortName(o.name), toDate: s.focus.toDate, usual, times: usual >= FEWEST ? s.focus.toDate / usual : null, place: s.above.length + 1, of: s.others.length + 1,
    density: (s.focus.toDate / o.km2) * 1000, years: all.map((x) => ({ year: x.year, toDate: x.toDate, complete: x.complete })),
  }
}

export function provinceRows(list: { outline: Outline; daily: DailyTotals }[], platforms: readonly Platform[], start: string, series: string, year: number, asOf: string): Province[] {
  return list.flatMap(({ outline, daily }) => provinceRow(outline, seasons(start, dailySeries(daily, platforms, series), asOf).filter((x) => x.known > 0), year) ?? [])
}

export type Order = 'times' | 'toDate' | 'density' | 'name'
export function inOrder(rows: Province[], by: Order): Province[] {
  return [...rows].sort((a, b) => (by === 'name' ? a.name.localeCompare(b.name) : (b[by] ?? -1) - (a[by] ?? -1)))
}

/** What the table shows, in one sentence. */
export function provinceFinding(rows: Province[], year: number, date: string): string {
  const fit = rows.filter((r) => r.times !== null), first = fit.filter((r) => r.place === 1), more = fit.filter((r) => r.times! > 1)
  if (!fit.length) return `Every province in ${year}`
  if (first.length > 1) return `In ${first.length} of ${fit.length} provinces, no year had as many detections by ${date} as ${year}`
  if (first.length === 1) return `In ${first[0].name}, no year had as many detections by ${date} as ${year}`
  return `${more.length} of ${fit.length} provinces were above their usual count by ${date} ${year}`
}
