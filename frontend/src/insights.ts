// Requests to the insights part of the server and their answers. Everything describes detections that were made; nothing is a forecast.
import type { Envelope } from './api'
import { filterParams, type AppState } from './state'
import { addDays, type ISODate } from './util'

export type InsSeries = 'MODIS' | 'VIIRS_SNPP' | 'VIIRS_N20' | 'VIIRS_N21' | 'FUSED'

const SERIES_PLATFORMS: Record<InsSeries, string[]> = { MODIS: ['Terra', 'Aqua'], VIIRS_SNPP: ['SNPP'], VIIRS_N20: ['N20'], VIIRS_N21: ['N21'], FUSED: ['Terra', 'Aqua', 'SNPP', 'N20', 'N21'] }

/** Query string for an insights request. The history always starts at the first imported day (server side);
 *  `start` only sets the scored window where one is used. All platforms of the chosen series are included. */
export function insQS(s: AppState, series: InsSeries, start: ISODate, end: ISODate, extra: Record<string, string | number> = {}): string {
  const p = filterParams(s)
  p.set('start', start)
  p.set('end', end)
  p.set('platforms', SERIES_PLATFORMS[series].join(','))
  p.set('series', series)
  for (const [k, v] of Object.entries(extra)) p.set(k, String(v))
  return p.toString()
}

const WIDE = new Set(['region:indonesia', 'region:sumatra', 'region:kalimantan', 'none']) // WIDE in backend/pyrosync/packs.py names the same areas
/** Size in degrees of the squares in which results per place are counted. */
export const squareOf = (aoi: string) => (WIDE.has(aoi) ? 0.25 : 0.1)

/** A cell-anomaly window may not start or end on 29 February (the same window must exist in earlier years). */
export function cellWindow(asOf: ISODate, days: number): [ISODate, ISODate] {
  let end = asOf
  if (end.endsWith('-02-29')) end = addDays(end, -1)
  let start = addDays(end, -(days - 1))
  if (start.endsWith('-02-29')) start = addDays(start, 1)
  return [start, end]
}

interface Disclaimed { method_version: string; disclaimer: string }
interface Score {
  value: number; z: number; band: string; reference_median: number; reference_p25: number; reference_p75: number; n_reference: number
  scale: number; floor_applied: boolean; higher_than_pct: number
}
export interface AnomCell extends Score { ci: number; cj: number; lon: number; lat: number; years_with_fire: number }
export interface CellAnomaly extends Envelope, Disclaimed {
  available: boolean; reason: string | null; cells: AnomCell[]; cells_total?: number; truncated?: boolean; grid_size: number
  window: { start: string; end: string }; reference_years: number[]; window_known_days?: number; window_days?: number; notes?: string[]
}
export interface RecCell { ci: number; cj: number; lon: number; lat: number; fire_years: number; share: number; longest_run: number; first_year: number; last_year: number; detections: number; chronic: boolean }
export interface Recurrence extends Envelope, Disclaimed {
  available: boolean; reason: string | null; series_label: string; eligible_years: number[]; n_eligible_years: number; chronic_share: number
  grid_size: number; cells: RecCell[]; cells_total: number; truncated: boolean; chronic_cells: number; histogram: { fire_years: number; cells: number }[]; notes: string[]
}
interface ClimateLatest { oni: { season: string; year: number; value: number }; dmi: { year: number; month: number; value: number } }
export interface NowRes extends Disclaimed {
  available: boolean; detail?: string; series_label: string; source: string; aoi: string; window: { start: string; end: string; days: number }
  days: (Partial<Score> & { date: string; nrt_detections: number | null; reference_years: number; state: string; z: number | null; band: string | null })[]
  total: number | null; days_with_record: number; window_score: (Score & { days: number; higher_than_years: number; n_years: number; sentence: string }) | null
  reference_windows: { year: number; total: number }[]; climate_now: ClimateLatest
  counts: { rows_fetched: number; rejected_rows: number; outside_aoi: number; filtered_out: number }; notes: string[]
}
