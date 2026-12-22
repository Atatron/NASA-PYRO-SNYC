// Date helpers operate on 'YYYY-MM-DD' strings in UTC only. Browser time zones never shift a day.
export type ISODate = string

export function parseISO(d: ISODate): number {
  const [y, m, dd] = d.split('-').map(Number)
  return Date.UTC(y, m - 1, dd)
}
export function toISO(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10)
}
export function addDays(d: ISODate, n: number): ISODate {
  return toISO(parseISO(d) + n * 86400000)
}
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISO(b) - parseISO(a)) / 86400000)
}
export function clampDate(d: ISODate, lo: ISODate, hi: ISODate): ISODate {
  return d < lo ? lo : d > hi ? hi : d
}
export function isoWeekday(d: ISODate): number {
  const wd = new Date(parseISO(d)).getUTCDay()
  return wd === 0 ? 7 : wd
}
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
export function isoWeek(d: ISODate): [number, number] {
  const t = new Date(parseISO(d))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const y = t.getUTCFullYear()
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7)
  return [y, w]
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MON3 = MONTHS.map((m) => m.slice(0, 3))
export function fmtDate(d: ISODate): string {
  const [y, m, dd] = d.split('-').map(Number)
  return `${dd} ${MON3[m - 1]} ${y}`
}
export function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return 'n/a'
  return v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}
/** First letter large, the rest as it is. */
export const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
/** A reason as a whole sentence; the server gives some without a full stop. */
export const closed = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`)
/** Whole numbers, except for fractions below 10: those keep two digits, so that a value above zero never reads as 0. */
export const fmtFine = (v: number | null | undefined): string =>
  v && v > 0 && v < 10 && !Number.isInteger(v) ? v.toLocaleString('en-US', { maximumSignificantDigits: 2 }) : fmtNum(v)

// Colours live in theme.ts because they follow the light and dark theme.
export { SERIES_COLOR, ramp, rampBins, rampColor } from './theme'
export const SERIES_SHORT: Record<string, string> = {
  MODIS: 'MODIS',
  VIIRS_N20: 'VIIRS NOAA-20',
  VIIRS_N21: 'VIIRS NOAA-21',
  VIIRS_SNPP: 'VIIRS S-NPP',
  UNION: 'Any selected sensor',
  FUSED: 'Harmonized (all sensors)',
}

export const METRIC_INFO: Record<string, { label: string; unit: string; short: string }> = {
  cells: { label: 'Occupied grid cells', unit: 'cells/day', short: 'cells' },
  detections: { label: 'Detections', unit: 'detections/day', short: 'detections' },
  frp_sum: { label: 'Summed FRP', unit: 'MW (sum)', short: 'MW Σ' },
  frp_max: { label: 'Maximum FRP', unit: 'MW', short: 'MW max' },
  frp_mean: { label: 'Mean FRP', unit: 'MW', short: 'MW mean' },
}

export const STATUS_LABEL: Record<string, string> = {
  detections: 'Detections recorded',
  zero_reported: 'Zero detections reported in an imported interval',
  unknown: 'Unknown coverage (not treated as zero)',
  sensor_unavailable: 'Sensor/product unavailable',
  outside_range: 'Outside imported range',
}

/** Text of the analysis server in the punctuation of these pages. */
export const plain = (text: string): string => text.replace(/(\d)\s*[–—]\s*(?=\d)/g, '$1 to ').replace(/\s*[–—]\s*/g, ', ').replace(/\s*→\s*/g, ' to ')

/** Keeps "NOAA-20" on one line: browsers may break after a hyphen, a word joiner forbids it. */
export const keep = (text: string): string => text.replace(/-(?=\d)/g, '-\u2060')

export function cls(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ')
}

/** Starts a download as if a link had been clicked. An empty name leaves the choice to the server. */
export function saveFrom(url: string, filename = '') {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function downloadBlob(data: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  saveFrom(url, filename)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
