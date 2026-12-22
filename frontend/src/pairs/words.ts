// The results of a comparison in words, and the days that a comparison can use.
import type { AggEval, Err, HarmonizationRun } from '../harmonization'
import { within, type Dot, type RatioRow } from '../harmony/ratios'
import { times } from '../harmony/verdict'
import { fmtNum, type ISODate } from '../util'

export const VIIRS = { 'Suomi NPP': 'VIIRS_SNPP', 'NOAA-20': 'VIIRS_N20', 'NOAA-21': 'VIIRS_N21' } as const
export const MODIS = { Aqua: 'Aqua', Terra: 'Terra', 'Aqua and Terra': 'Aqua,Terra' } as const
export const nameOf = (options: Record<string, unknown>, value: unknown): string => Object.keys(options).find((k) => options[k] === value) ?? String(value)
const PLATFORM: Record<string, string> = { VIIRS_SNPP: 'SNPP', VIIRS_N20: 'N20', VIIRS_N21: 'N21' }

/** The days that both have a record of: from the later start to the earlier end. Null when they never flew together. */
export function together(records: Record<string, [ISODate, ISODate]>, viirs: string, modis: string): [ISODate, ISODate] | null {
  const v = records[PLATFORM[viirs]], m = modis.split(',').flatMap((p) => (records[p] ? [records[p]] : []))
  if (!v || !m.length) return null
  const from = [v[0], m.map((r) => r[0]).sort()[0]].sort()[1], to = [v[1], m.map((r) => r[1]).sort()[m.length - 1]].sort()[0]
  return from <= to ? [from, to] : null
}

const percent = (x: number) => (x > 0 && x < 0.01 ? 'fewer than 1%' : `${Math.round(x * 100)}%`)

export function matchedFinding(r: HarmonizationRun): string {
  const { events, class_counts: n } = r.stage2
  if (!events.modis || !events.viirs) return `${events.modis ? 'VIIRS' : 'MODIS'} has no detection to compare in these days`
  return n.matched ? `Fire by fire, ${percent(n.matched / events.modis)} of what MODIS saw has a partner` : 'The two never saw the same place within this time'
}

export interface Miss { name: string; err: Err; own: boolean }
/** Mean miss per pair of the equation and of its simple rivals, smallest first. */
export function misses(r: HarmonizationRun): Miss[] {
  const h = r.stage3.evaluation?.held_out
  if (!h) return []
  const all: (Miss | null)[] = [{ name: 'Equation', err: h.calibrated, own: true }, h.training_median_reference ? { name: 'Always the usual count', err: h.training_median_reference, own: false } : null,
    { name: 'Always the mean count', err: h.training_mean_reference, own: false }, { name: 'VIIRS count as it is', err: h.unadjusted, own: false }]
  return all.filter((m): m is Miss => m !== null).sort((a, b) => a.err.mae - b.err.mae)
}

export function equationFinding(r: HarmonizationRun): string {
  const all = misses(r), own = all.find((m) => m.own), rival = all.find((m) => !m.own && m.name.startsWith('Always'))
  if (!own || !rival) return 'Too few pairs for an equation'
  const gain = 1 - own.err.mae / rival.err.mae
  if (gain <= 0) return 'An equation for single fires is worse than one fixed number'
  return gain < 0.1 ? 'An equation for single fires is barely better than one fixed number' : `An equation for single fires misses ${Math.round(gain * 100)}% less than one fixed number`
}

export function daysFinding(e: AggEval): string {
  if (e.gate.status === 'insufficient' || !e.c) return 'Too few days with fire to compare whole days'
  return e.gate.status === 'passes' ? 'By whole days, one ratio is enough' : 'By whole days, one ratio is not enough here'
}

/** One VIIRS count per day divided by the ratio, against MODIS, over the later days. */
export function daysLead(e: AggEval): string {
  const h = e.held_out?.day_ratio, years = e.rolling_origin?.years ?? [], close = years.filter((y) => y.within_level).length
  if (!e.c || !h || h.ratio === null) return e.reason ?? 'The two satellites share too few days with fire in this area.'
  return `VIIRS counts divided by ${(1 / e.c).toFixed(1)} give ${times(h.ratio)} the MODIS total over ${fmtNum(h.n)} later days, and ${close} of ${years.length} years come close. ${e.gate.status === 'passes' ? 'That is why the shared scale is built on whole days.' : 'The harmonized index leaves such a satellite out.'}`
}

/** Four edges that part the values into classes of about equal size, rounded so that a legend can name them. */
export function edges(values: number[]): number[] {
  const v = [...values].sort((a, b) => a - b), two = (x: number) => Number(x.toPrecision(2))
  return v.length ? [...new Set([0.2, 0.4, 0.6, 0.8].map((q) => two(v[Math.min(v.length - 1, Math.floor(q * v.length))])))] : []
}
export const classOf = (v: number, at: number[]): number => at.filter((e) => v >= e).length

/** The test of one ratio per day on the scale of all ratios: whole period, days with many fires, single years. */
export function dayRows(e: AggEval): RatioRow[] {
  const h = e.held_out?.day_ratio, high = e.activity?.high.day_ratio, years = (e.rolling_origin?.years ?? []).filter((y) => y.ratio !== null)
  const row = (id: string, label: string, dots: Dot[]): RatioRow => ({ id, label, dots, inside: dots.filter((d) => within(d.ratio)).length })
  return [
    row('all', 'All later days together', h?.ratio != null ? [{ ratio: h.ratio, name: `${fmtNum(h.n)} days` }] : []),
    row('high', 'Days with the most fires', high?.ratio != null ? [{ ratio: high.ratio, name: `${fmtNum(high.n)} days with at least ${fmtNum(e.activity!.threshold)} MODIS detections` }] : []),
    row('years', 'Each year, estimated from the years before', years.map((y) => ({ ratio: y.ratio!, name: String(y.year) }))),
  ].filter((r) => r.dots.length > 0)
}
