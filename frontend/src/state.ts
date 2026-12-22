import { create } from 'zustand'
import { distOf } from './globe/surface'
import { kmPerPixel } from './record/geo'
import { PICTURES } from './stage/catalogue'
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
  mapLayer: 'cells' | 'points' | 'harmonized'
  // 1.5: adaptive display grid and Click-to-Analyze
  gridMode: 'auto' | 'manual'
  analyzeMode: 'region' | 'click'
  clickAt: string // 'lat,lon' of the Click-to-Analyze centre ('' = none)
  lastRegionAoi: string // Region AOI to return to from Click-to-Analyze
  // 2.0: the globe, and a flat map with the same controls
  surface: 'globe' | 'flat'
  ground: 'places' | 'picture' | 'none' // what lies below the fires on the flat map
  picture: string // satellite picture: 'auto', 'none' or an id from stage/catalogue.ts
  light: 'sun' | 'day' | 'dim'
  colourBy: 'energy' | 'sensor'
  minute: number | null // time of day shown on the globe, minutes from 00:00 UTC; null = the whole day
  camera: string // 'lon,lat,distance,bearing,pitch' of the globe and the flat map ('' = fit the area)
  elevatedMode: ElevatedMode
  percentile: number
  threshold: number | null
  minDays: number
  minActivity: number
  baselineWindow: number
  baselineMinYears: number
  calendarScale: 'range' | 'month'
  revision: number
  selectedCell: { ci: number; cj: number } | null
  dataRange: [ISODate, ISODate] | null
  set: (p: Partial<AppState>) => void
  setDate: (d: ISODate) => void
  /** Goes to any day of the record, see atDay. */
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
  lastRegionAoi: area,
  surface: oneOf('globe', 'flat'),
  ground: oneOf('places', 'picture', 'none'),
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
  return { ...oldMap(h), ...out }
}

/** The map of 1.x links: 'view' was latitude, longitude and zoom, 'basemap' and 'imagery' what lay below the fires. */
function oldMap(h: URLSearchParams): Partial<AppState> {
  const out: Partial<AppState> = {}, v = (h.get('view') ?? '').split(',').map(Number)
  if (v.length === 3 && v.every(Number.isFinite) && Math.abs(v[0]) < 85 && v[2] >= 2 && v[2] <= 18) out.camera = [v[1], v[0], distOf(kmPerPixel(256 * 2 ** v[2], v[0]) * 700).toFixed(5), 0, 0].join()
  const picture = PICTURES.find((p) => p.gibs === h.get('imagery'))
  if (picture) return { ...out, ground: 'picture', picture: picture.id }
  if (h.has('basemap')) out.ground = h.get('basemap') === 'none' ? 'none' : 'places'
  return out
}

const THEME_KEY = 'pyrosync-theme-2' // the 1.x key was written on every visit, so it says nothing about a choice
function storedTheme(): 'light' | 'dark' {
  try { return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}
/** Opening, globe and flat map are pictures of the Earth from space with panels on top: dark in both themes. */
export const themeShown = (s: Pick<AppState, 'page' | 'theme'>): 'light' | 'dark' => (s.page === 'explore' || s.page === 'story' ? 'dark' : s.theme)
const showTheme = (s: AppState) => { document.documentElement.classList.toggle('dark', themeShown(s) === 'dark') }

/** Range of the packed record, used until the server has told its own. */
const RECORD: [ISODate, ISODate] = ['2000-11-01', '2026-11-14']

/** What a first visit starts with. */
export const DEFAULTS: Omit<AppState, 'set' | 'setDate' | 'goTo'> = {
  page: 'explore',
  theme: storedTheme(),
  detailsOpen: false,
  aoi: 'region:indonesia',
  start: '2026-01-01',
  end: '2026-11-14',
  date: '2026-10-07', // a day of the 2026 season with a record of all five satellites
  frameMode: 1,
  metric: 'detections',
  series: 'FUSED',
  grid: 0.1,
  platforms: ['Terra', 'Aqua', 'N20', 'N21', 'SNPP'],
  modisMinConf: 30,
  viirsConf: ['nominal', 'high'],
  types: ['0', 'unknown'], // 1.3: FIRMS NRT rows carry no type column; excluding them would read recent weeks as zero
  daynight: ['D', 'N'],
  mapLayer: 'points',
  gridMode: 'auto',
  analyzeMode: 'region',
  clickAt: '',
  lastRegionAoi: 'region:indonesia',
  surface: 'globe',
  ground: 'places',
  picture: 'auto',
  light: 'sun',
  colourBy: 'energy',
  minute: null,
  camera: '',
  elevatedMode: 'range_percentile',
  percentile: 90,
  threshold: null,
  minDays: 3,
  minActivity: 1,
  baselineWindow: 15,
  baselineMinYears: 5,
  calendarScale: 'range',
  revision: 0,
  selectedCell: null,
  dataRange: null,
}

export const useApp = create<AppState>((set, get) => ({
  ...DEFAULTS,
  ...readHash(typeof window === 'undefined' ? '' : window.location.hash),
  set: (p) => {
    if (p.theme) try { localStorage.setItem(THEME_KEY, p.theme) } catch { /* storage unavailable: the choice lasts for this visit */ }
    set(p)
  },
  setDate: (d) => {
    const s = get()
    set({ date: clampDate(d, s.start, s.end) })
  },
  goTo: (d) => set(atDay(get(), d)),
}))

/** The settings for a day of the record. Outside the analysis range, the range becomes the year of that day. */
export function atDay(s: Pick<AppState, 'start' | 'end' | 'dataRange'>, d: ISODate): Partial<AppState> {
  const [lo, hi] = s.dataRange ?? RECORD, date = clampDate(d, lo, hi), y = date.slice(0, 4)
  return { date, ...(date < s.start || date > s.end ? { start: clampDate(`${y}-01-01`, lo, hi), end: clampDate(`${y}-12-31`, lo, hi) } : {}) }
}

const TRAVELS = SHARED_KEYS.filter((k) => k !== 'theme') // the theme belongs to the reader; older links may still name one
const ALWAYS = new Set<SharedKey>(['page', 'aoi', 'start', 'end', 'date']) // named even where they are as on a first visit, which moves on with the record

/** The settings of a link: the place and the days, and whatever differs from a first visit. */
export function serializeState(s: AppState): string {
  const h = new URLSearchParams()
  for (const k of TRAVELS) if (ALWAYS.has(k) || spell(s[k]) !== spell(DEFAULTS[k])) h.set(k, spell(s[k]))
  if (h.has('grid')) h.set('gridMode', s.gridMode) // a grid alone means a fixed one, see readHash
  return h.toString().replace(/%3A/g, ':').replace(/%2C/g, ',')
}

/** Everything that a link sets: what it names, and the values of a first visit for the rest. Null: this is no link of PyroSync. */
export function settingsOf(hash: string): Partial<AppState> | null {
  const named = readHash(hash)
  if (named.page === 'story') return hash.length > 1 && !hash.includes('page=') ? null : { page: 'story' }
  return { ...Object.fromEntries(TRAVELS.map((k) => [k, DEFAULTS[k]])), ...named }
}

export function viewConfig(s: AppState) {
  const o: Record<string, unknown> = {}
  for (const k of TRAVELS) o[k] = s[k]
  return { pyrosync_view_config: 1, settings: o }
}

export function applyViewConfig(cfg: unknown): Partial<AppState> {
  if (!cfg || typeof cfg !== 'object' || !('settings' in cfg)) throw new Error('Not a PyroSync view configuration file.')
  const s = (cfg as { settings: unknown }).settings
  if (!s || typeof s !== 'object') throw new Error('Not a PyroSync view configuration file.')
  return readSettings((k) => (k in s ? spell((s as Record<string, unknown>)[k]) : null))
}

if (typeof window !== 'undefined') useApp.subscribe(showTheme) // before the pages hear of the change: charts read the colours of the page while they draw
if (typeof document !== 'undefined') showTheme(useApp.getState())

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

/** Cell sizes of the density layer, in degrees. */
export const GRID_CHOICES = [0.25, 0.1, 0.05, 0.01] as const
export function circleKm(aoi: string): number | null {
  if (!aoi.startsWith('circle:')) return null
  const r = Number(aoi.split(',')[2])
  return Number.isFinite(r) ? r : null
}
export function circleId(lat: number, lon: number, km: number): string {
  const r = Math.min(2000, Math.max(0.1, Number(km.toPrecision(3))))
  return `circle:${lat.toFixed(4)},${lon.toFixed(4)},${r}`
}
