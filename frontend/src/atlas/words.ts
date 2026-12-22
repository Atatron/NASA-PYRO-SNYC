// Names of what is counted, for use inside sentences.
import type { Elevated, Period } from '../api'
import type { Metric } from '../state'
import { MONTHS, fmtFine, fmtNum } from '../util'

const SENSOR: Record<string, string> = { FUSED: 'harmonized', MODIS: 'MODIS', VIIRS_SNPP: 'Suomi NPP', VIIRS_N20: 'NOAA-20', VIIRS_N21: 'NOAA-21', UNION: 'any sensor' }

/** "harmonized detections", "occupied cells of NOAA-20", "MW of fire power seen by MODIS". */
export function nounOf(series: string, metric: Metric): string {
  const by = SENSOR[series] ?? series
  if (metric === 'detections') return `${by} detections`
  if (metric === 'cells') return series === 'UNION' ? 'cells with fire' : `cells with ${by} detections`
  return { frp_sum: `MW of fire power, ${by}`, frp_max: `MW, the strongest ${by} fire`, frp_mean: `MW on average, ${by}` }[metric]
}

export const amount = (v: number, metric: Metric): string => (metric === 'frp_max' || metric === 'frp_mean' ? fmtNum(v, 1) : fmtFine(v))

/** "1 place", "475 places". */
export const count = (n: number, one: string): string => `${fmtFine(n)} ${one}${n === 1 ? '' : 's'}`
export const detections = (n: number): string => count(n, 'detection')

/** The band of latitude a cell covers, from its southern edge: "6.75° to 7.00° S". A cell never crosses the equator. */
export function latitudes(south: number, size: number): string {
  const [near, far] = south < 0 ? [-south - size, -south] : [south, south + size]
  return `${Math.abs(near).toFixed(2)}° to ${far.toFixed(2)}° ${south < 0 ? 'S' : 'N'}`
}

const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`
/** "4 to 8 October 2026", "28 September to 3 October 2026", "30 December 2015 to 2 January 2016". */
export function span(a: string, b: string): string {
  if (a === b) return `${day(a)} ${a.slice(0, 4)}`
  if (a.slice(0, 7) === b.slice(0, 7)) return `${Number(a.slice(8))} to ${day(b)} ${b.slice(0, 4)}`
  return a.slice(0, 4) === b.slice(0, 4) ? `${day(a)} to ${day(b)} ${b.slice(0, 4)}` : `${day(a)} ${a.slice(0, 4)} to ${day(b)} ${b.slice(0, 4)}`
}

/** The limit that was really used, as a rule for one day. */
export function limitSays(limit: Elevated['rule']['threshold'], metric: Metric): string {
  const value = limit.value === undefined ? '' : amount(limit.value, metric)
  if (limit.mode === 'fixed') return `A day counts when it is above ${value}, the number you entered.`
  if (limit.mode === 'range_percentile') return limit.value === 0
    ? `A day counts when it has any at all, because at least ${limit.percentile}% of the days in the chosen range have none.`
    : `A day counts when it is above ${value}. ${limit.percentile}% of the days in the chosen range stay below that, so the limit moves with the range.`
  return `A day counts when it is above the level that ${limit.config?.upper_percentile ?? 95}% of the days around its date stayed below in earlier years.`
}

/** A period of elevated activity in one sentence. */
export function periodSays(p: Pick<Period, 'start' | 'end' | 'duration_days' | 'thresholds' | 'peak' | 'peak_date'>, metric: Metric): string {
  const steady = p.thresholds.every((t) => t === p.thresholds[0])
  return `${p.duration_days} days in a row, ${span(p.start, p.end)}, ${steady ? `each above ${amount(p.thresholds[0], metric)}` : 'each above the usual high of its date'}. The highest was ${amount(p.peak, metric)} on ${day(p.peak_date)}.`
}
