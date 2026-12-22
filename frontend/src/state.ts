import { create } from 'zustand'
import { addDays, clampDate, parseISO, toISO, type ISODate } from './util'

export type Page = 'story' | 'explore' | 'insights' | 'calendar' | 'history' | 'workbench' | 'harmonization' | 'data'
export type Metric = 'cells' | 'detections' | 'frp_sum' | 'frp_max' | 'frp_mean'
export type FrameMode = 1 | 7 | 30
export type ElevatedMode = 'range_percentile' | 'fixed' | 'baseline'

export interface AppState {
  page: Page
  theme: 'light' | 'dark'
  detailsOpen: boolean
  // shared analysis state
  aoi: string
  start: ISODate
  end: ISODate
  date: ISODate
  frameMode: FrameMode
  metric: Metric
  series: string
  grid: number
  platforms: string[]
  modisMinConf: number
  viirsConf: string[]
  types: string[]
  daynight: string[]
  basemap: 'light' | 'dark' | 'none'
  imagery: string // GIBS layer id or 'off'
  imageryOverride: ISODate | null // explicit nearest-date substitution
  mapLayer: 'cells' | 'points' | 'harmonized'
  // 1.5: adaptive display grid, Click-to-Analyze and a restorable map view
  gridMode: 'auto' | 'manual'
  analyzeMode: 'region' | 'click'
  clickAt: string // 'lat,lon' of the Click-to-Analyze centre ('' = none)
  circleFrac: number // circle diameter as a fraction of the shortest visible map side
  lastRegionAoi: string // Region AOI to return to from Click-to-Analyze
  view: string // 'lat,lon,zoom' of the Explore map ('' = fit the AOI)
  // 2.0: the globe
  surface: 'globe' | 'flat'
  picture: string // satellite picture on the globe: 'auto', 'none' or an id from stage/sources.ts
  light: 'sun' | 'day' | 'dim'
  colourBy: 'energy' | 'sensor'
  minute: number | null // time of day shown on the globe, minutes from 00:00 UTC; null = the whole day
  camera: string // 'lon,lat,distance,bearing,pitch' of the globe ('' = fit the area)
  mapZoom: number
  mapBbox: string | null
  elevatedMode: ElevatedMode
  percentile: number
  threshold: number | null
  minDays: number
  minActivity: number
  baselineWindow: number
  baselineMinYears: number
  calendarScale: 'range' | 'month'
  revision: number
  mapBusy: boolean
  imageryBusy: boolean
  selectedCell: { ci: number; cj: number } | null
  dataRange: [ISODate, ISODate] | null
  set: (p: Partial<AppState>) => void
  setDate: (d: ISODate) => void
  /** Goes to any day of the record; outside the analysis range, the range becomes the year of that day. */
  goTo: (d: ISODate) => void
}

// ---- settings that travel in links and view files. Every value is checked: a link is input from outside.
type Check<T> = (v: string) => T | undefined // undefined: not valid, the default stays
const oneOf = <T extends string>(...allowed: T[]): Check<T> => (v) => allowed.find((x) => x === v)
const among = (...allowed: string[]): Check<string[]> => (v) => (v === '' ? [] : v.split(',').filter((x) => allowed.includes(x)))
const like = (pattern: RegExp): Check<string> => (v) => (pattern.test(v) ? v : undefined)
const between = (lo: number, hi: number): Check<number> => (v) => { const n = Number(v); return v !== '' && n >= lo && n <= hi ? n : undefined }
const orNull = <T,>(check: Check<T>): Check<T | null> => (v) => (v === '' ? null : check(v))
const day: Check<ISODate> = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) && toISO(parseISO(v)) === v ? v : undefined)
const N = '-?\\d{1,5}(?:\\.\\d{1,10})?'
const area = like(new RegExp(`^(?:none|region:[\\w-]{1,80}|custom:[\\w-]{1,80}|circle:${N},${N},${N})$`))

const FIELDS = {
  page: oneOf('story', 'explore', 'insights', 'calendar', 'history', 'workbench', 'harmonization', 'data'),
  aoi: area,
  start: day,
  end: day,
  date: day,
  frameMode: (v: string) => ([1, 7, 30] as const).find((x) => String(x) === v),
  metric: oneOf('cells', 'detections', 'frp_sum', 'frp_max', 'frp_mean'),
  series: oneOf('MODIS', 'VIIRS_N20', 'VIIRS_N21', 'VIIRS_SNPP', 'UNION', 'FUSED'),
  grid: (v: string) => ([0.25, 0.1, 0.05, 0.01] as const).find((x) => x === Number(v)),
  platforms: among('Terra', 'Aqua', 'N20', 'N21', 'SNPP'),
  modisMinConf: between(0, 100),
  viirsConf: among('low', 'nominal', 'high'),
  types: among('0', '1', '2', '3', 'unknown'),
  daynight: among('D', 'N'),
  basemap: oneOf('light', 'dark', 'none'),
  imagery: like(/^\w{1,80}$/),
  mapLayer: oneOf('cells', 'points', 'harmonized'),
  elevatedMode: oneOf('range_percentile', 'fixed', 'baseline'),
  percentile: between(50, 100),
  threshold: orNull(between(0, 1e9)),
  minDays: between(1, 366),
  minActivity: between(0, 1e9),
  baselineWindow: between(0, 183),
  baselineMinYears: between(1, 60),
  calendarScale: oneOf('range', 'month'),
  theme: oneOf('light', 'dark'),
  gridMode: oneOf('auto', 'manual'),
  analyzeMode: oneOf('region', 'click'),
  clickAt: like(new RegExp(`^(?:${N},${N})?$`)),
  circleFrac: between(0.05, 0.8),
  lastRegionAoi: area,
  view: like(new RegExp(`^(?:${N},${N},${N})?$`)),
  surface: oneOf('globe', 'flat'),
  picture: like(/^\w{1,40}$/),
  light: oneOf('sun', 'day', 'dim'),
  colourBy: oneOf('energy', 'sensor'),
  minute: orNull(between(0, 1440)),
  camera: like(new RegExp(`^(?:${N}(?:,${N}){4})?$`)),
} satisfies { [K in keyof AppState]?: Check<AppState[K]> }
export type SharedKey = keyof typeof FIELDS
const SHARED_KEYS = Object.keys(FIELDS) as SharedKey[]

const spell = (v: unknown): string => (Array.isArray(v) ? v.join(',') : v === null || v === undefined ? '' : String(v))

/** Keeps the valid settings of a link or a view file and drops everything else. */
export function readSettings(get: (key: SharedKey) => string | null): Partial<AppState> {
  const out: Record<string, unknown> = {}
  for (const k of SHARED_KEYS) {
    const v = get(k), ok = v === null ? undefined : FIELDS[k](v)
    if (ok !== undefined) out[k] = ok
  }
  return out as Partial<AppState>
}

/** Settings from the address. Without any, the visit starts with the opening. */
export function readHash(hash: string): Partial<AppState> {
  const h = new URLSearchParams(hash.replace(/^#/, ''))
  if (!SHARED_KEYS.some((k) => h.has(k))) return { page: 'story' }
  const out = readSettings((k) => h.get(k))
  // links made before 1.5 name a grid but no grid mode: they keep that manual grid
  if (out.grid !== undefined && !h.has('gridMode')) out.gridMode = 'manual'
  return out
}

const THEME_KEY = 'pyrosync-theme-2' // the 1.x key was written on every visit, so it says nothing about a choice
function storedTheme(): 'light' | 'dark' {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}
/** Switches the page at once, so that charts drawn in the same render read the new colours. */
export function showTheme(theme: 'light' | 'dark'): void { document.documentElement.classList.toggle('dark', theme === 'dark') }

/** Range of the packed record, used until the server has told its own. */
const RECORD: [ISODate, ISODate] = ['2000-11-01', '2026-11-14']

export const useApp = create<AppState>((set, get) => ({
  page: 'explore',
  theme: storedTheme(),
  detailsOpen: false,
  aoi: 'region:indonesia',
  start: '2026-01-01',
  end: '2026-11-14',
  date: '2026-10-07', // the day with the most detections on record, all five satellites together
  frameMode: 1,
  metric: 'detections',
  series: 'FUSED',
  grid: 0.1,
  platforms: ['Terra', 'Aqua', 'N20', 'N21', 'SNPP'],
  modisMinConf: 30,
  viirsConf: ['nominal', 'high'],
  types: ['0', 'unknown'], // 1.3: FIRMS NRT rows carry no type column; excluding them would read recent weeks as zero
  daynight: ['D', 'N'],
  basemap: 'dark',
  imagery: 'off',
  imageryOverride: null,
  mapLayer: 'points',
  gridMode: 'auto',
  analyzeMode: 'region',
  clickAt: '',
  circleFrac: 0.22,
  lastRegionAoi: 'region:indonesia',
  view: '',
  surface: 'globe',
  picture: 'auto',
  light: 'sun',
  colourBy: 'energy',
  minute: null,
  camera: '',
  mapZoom: 5,
  mapBbox: null,
  elevatedMode: 'range_percentile',
  percentile: 90,
  threshold: null,
  minDays: 3,
  minActivity: 1,
  baselineWindow: 15,
  baselineMinYears: 5,
  calendarScale: 'range',
  revision: 0,
  mapBusy: false,
  imageryBusy: false,
  selectedCell: null,
  dataRange: null,
  ...readHash(typeof window === 'undefined' ? '' : window.location.hash),
  set: (p) => {
    if (p.theme) { showTheme(p.theme); try { localStorage.setItem(THEME_KEY, p.theme) } catch { /* storage unavailable: the choice lasts for this visit */ } }
    set(p)
  },
  setDate: (d) => {
    const s = get()
    set({ date: clampDate(d, s.start, s.end), imageryOverride: null })
  },
  goTo: (d) => {
    const s = get(), [lo, hi] = s.dataRange ?? RECORD, date = clampDate(d, lo, hi), y = date.slice(0, 4)
    const range = date < s.start || date > s.end ? { start: clampDate(`${y}-01-01`, lo, hi), end: clampDate(`${y}-12-31`, lo, hi) } : {}
    set({ date, imageryOverride: null, ...range })
  },
}))

export function serializeState(s: AppState): string {
  const h = new URLSearchParams()
  for (const k of SHARED_KEYS) h.set(k, spell(s[k]))
  return h.toString()
}

export function viewConfig(s: AppState) {
  const o: Record<string, unknown> = {}
  for (const k of SHARED_KEYS) o[k] = s[k]
  return { pyrosync_view_config: 1, settings: o }
}

export function applyViewConfig(cfg: unknown): Partial<AppState> {
  if (!cfg || typeof cfg !== 'object' || !('settings' in cfg)) throw new Error('Not a PyroSync view configuration file.')
  const s = (cfg as { settings: unknown }).settings
  if (!s || typeof s !== 'object') throw new Error('Not a PyroSync view configuration file.')
  return readSettings((k) => (k in s ? spell((s as Record<string, unknown>)[k]) : null))
}

// Keep the URL hash in sync (no data, no credentials; custom AOIs are referenced by server-side id only).
// The opening keeps the plain address, so that a reload shows it again.
let t: number | undefined
if (typeof window !== 'undefined') useApp.subscribe((s) => {
  window.clearTimeout(t)
  t = window.setTimeout(() => {
    const h = s.page === 'story' ? '' : '#' + serializeState(s)
    if (window.location.hash !== h) history.replaceState(null, '', h || window.location.pathname + window.location.search)
  }, 150)
})

export function frameWindow(date: ISODate, mode: FrameMode): [ISODate, ISODate] {
  return [addDays(date, -(mode - 1)), date]
}

/** Whether the quality filters are the ones the packed daily totals were made with. */
export function isDefaultFilter(s: Pick<AppState, 'modisMinConf' | 'viirsConf' | 'types' | 'daynight'>): boolean {
  const same = (a: string[], b: string) => [...a].sort().join() === b
  return s.modisMinConf === 30 && same(s.viirsConf, 'high,nominal') && same(s.types, '0,unknown') && same(s.daynight, 'D,N')
}

export function filterParams(s: AppState): URLSearchParams {
  const p = new URLSearchParams()
  p.set('start', s.start)
  p.set('end', s.end)
  p.set('platforms', s.platforms.join(','))
  p.set('modis_min_conf', String(s.modisMinConf))
  p.set('viirs_conf', s.viirsConf.join(','))
  p.set('types', s.types.join(','))
  p.set('daynight', s.daynight.join(','))
  p.set('aoi', s.aoi)
  p.set('grid', String(s.grid))
  p.set('_rev', String(s.revision))
  return p
}

export function selectedSeries(platforms: string[]): string[] {
  const order = ['MODIS', 'VIIRS_N20', 'VIIRS_N21', 'VIIRS_SNPP']  // the harmonized series (FUSED) is never a per-sensor column
  const map: Record<string, string> = { Terra: 'MODIS', Aqua: 'MODIS', N20: 'VIIRS_N20', N21: 'VIIRS_N21', SNPP: 'VIIRS_SNPP' }
  const set_ = new Set(platforms.map((p) => map[p]))
  return order.filter((x) => set_.has(x))
}

// ---- 1.5: adaptive display grid (presentation only; analysis statistics keep the analysis grid `grid`)
export const GRID_CHOICES = [0.25, 0.1, 0.05, 0.01] as const
export function gridForZoom(z: number): number {
  if (z <= 5) return 0.25
  if (z <= 7) return 0.1
  if (z <= 10) return 0.05
  return 0.01
}
export function displayGrid(s: Pick<AppState, 'gridMode' | 'grid' | 'mapZoom'>): number {
  return s.gridMode === 'auto' ? gridForZoom(Math.round(s.mapZoom)) : s.grid
}
/** Bounding box for map requests on fine grids: the viewport snapped outward to 0.5° (better cache reuse), or null when the grid is coarse. */
export function displayBbox(s: Pick<AppState, 'mapBbox'>, grid: number): string | null {
  if (grid > 0.05 || !s.mapBbox) return null
  const [w, so, e, n] = s.mapBbox.split(',').map(Number)
  const f = (x: number) => Math.floor(x * 2) / 2, c = (x: number) => Math.ceil(x * 2) / 2
  return [Math.max(-180, f(w)), Math.max(-90, f(so)), Math.min(180, c(e)), Math.min(90, c(n))].join(',')
}
export function circleKm(aoi: string): number | null {
  if (!aoi.startsWith('circle:')) return null
  const r = Number(aoi.split(',')[2])
  return Number.isFinite(r) ? r : null
}
export function circleId(lat: number, lon: number, km: number): string {
  const r = Math.min(2000, Math.max(0.1, Number(km.toPrecision(3))))
  return `circle:${lat.toFixed(4)},${lon.toFixed(4)},${r}`
}
