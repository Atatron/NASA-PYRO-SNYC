// Access to the static record: manifest, detections per day, daily totals, overpasses, monthly density and outlines.
// Falls back to the API when the server holds another dataset than the one that was packed (local imports, tests).
import type { ObsRecord, Observations } from '../api'
import type { AreaTest, PairTest } from '../fusion'
import { getJSON } from '../api'
import { download } from '../net'
import type { Finished } from './answers'
import { decodeDaily, decodePasses, decodePulse, gunzip, type DailyTotals, type DayColumns, type Manifest, type PassTable, type Pulse } from './format'
import type { ClimateTable } from './climate'
import { toInstances, type Instances } from './frame'
import { PLATFORMS, type Platform } from './orbit'
import { decodeRing, sharedBorders } from './outlines'
import type { Reply, Request } from './worker'
import RecordWorker from './worker?worker&inline' // inside the program: one file less that can go missing

export const RECORD_BASE = '/record/'
const DAYS_KEPT = 90

export interface Outline { id: string; name: string; kind: 'country' | 'province' | string; km2: number; bbox: [number, number, number, number]; rings: number[][] }

async function file(path: string, version = ''): Promise<Blob> {
  const r = await download(`${RECORD_BASE}${path}${version && `?v=${version}`}`)
  // single-page hosts answer unknown paths with index.html, so the type is checked as well as the status
  if (!r.ok || r.type.includes('text/html')) throw new Error(`Record file ${path} is not available`)
  return r.body
}
const json = async <T,>(path: string, version = '') => JSON.parse(await (await file(path, version)).text()) as T
const packed = async (path: string) => gunzip(new Uint8Array(await (await file(path, (await loadManifest()).build)).arrayBuffer()))

/** Runs `load` once and keeps the promise; a failure is forgotten so that the next call tries again. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null
  return () => {
    if (!p) { p = load(); p.catch(() => { p = null }) }
    return p
  }
}

export const loadManifest = once(() => json<Manifest>('manifest.json'))
export const loadPulse = once(async (): Promise<Pulse> => { const m = await loadManifest(); return decodePulse(await packed('pulse.bin'), m.pulse) })
export const loadOutlines = once(async (): Promise<Outline[]> => {
  const pack = await json<{ per_degree: number; regions: Outline[] }>('regions.json', (await loadManifest()).build)
  return pack.regions.map((r) => ({ ...r, rings: r.rings.map((ring) => decodeRing(ring, pack.per_degree)) }))
})
/** Borders between provinces, each as one line. Coasts are drawn from the outline of the country. */
export const loadBorders = once(async () => sharedBorders((await loadOutlines()).filter((o) => o.kind === 'province').map((o) => o.rings)))

export const loadClimate = once(async () => json<ClimateTable>('climate.json', (await loadManifest()).build))

/** `once` for every area, or for every year. */
function perArea<T>(load: (region: string) => Promise<T>): (region: string) => Promise<T> {
  const kept = new Map<string, () => Promise<T>>()
  return (region) => {
    if (!kept.has(region)) kept.set(region, once(() => load(region)))
    return kept.get(region)!()
  }
}

/** The overpasses of one year; each file also holds the day before and the day after. */
export const loadPasses = perArea(async (year): Promise<PassTable> => decodePasses(await packed(`passes/${year}.bin`), PLATFORMS))
export const loadDaily = perArea(async (region): Promise<DailyTotals> => { const m = await loadManifest(); return decodeDaily(await packed(`daily/${region}.bin`), m.platforms) })

// ---- finished tests of the harmonized scale and answers for the pages, in the words of the server
const packedJson = async <T,>(path: string) => JSON.parse(new TextDecoder().decode(await packed(path))) as T
export const loadTest = perArea((region) => packedJson<AreaTest>(`tests/${region}.bin`))
export const loadAnswers = perArea((region) => packedJson<Finished[]>(`answers/${region}.bin`))
export const loadHistory = perArea((region) => packedJson<Finished[]>(`history/${region}.bin`))
export const loadCounts = perArea((region) => packedJson<Finished[]>(`counts/${region}.bin`))
/** The comparison of Suomi NPP with Aqua over Indonesia, worked out in advance, so that the page can open with a result. */
export const loadPair = once(() => packedJson<PairTest>('tests/pair.bin'))

// ---- detections per day, decoded in a worker
let worker: Worker | null = null
let nextId = 1
type Body = Request extends infer R ? (R extends Request ? Omit<R, 'id'> : never) : never
const waiting = new Map<number, { resolve: (r: Instances | undefined) => void; reject: (e: Error) => void }>()

function ask(body: Body): Promise<Instances | undefined> {
  if (!worker) {
    worker = new RecordWorker()
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const w = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if (!w) return
      if (e.data.ok) w.resolve(e.data.day)
      else w.reject(new Error(e.data.error))
    }
    worker.onerror = () => { for (const w of waiting.values()) w.reject(new Error('The record could not be decoded')); waiting.clear() }
  }
  const id = nextId++
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker!.postMessage({ id, ...body }) })
}
const openWorker = once(async () => { await ask({ type: 'open', base: new URL(RECORD_BASE, location.href).href, manifest: await loadManifest() }) })

export type DaySource = 'pack' | 'api'
const days = new Map<string, Promise<Instances>>()

/** All detections of one UTC day (every confidence and type; filters are applied later). */
export function loadDay(date: string, source: DaySource, revision: number): Promise<Instances> {
  const key = `${source}:${source === 'api' ? revision : ''}:${date}`
  let d = days.get(key)
  if (d) days.delete(key)
  else {
    d = source === 'pack' ? openWorker().then(() => ask({ type: 'day', date })).then((x) => x!) : dayFromApi(date, revision)
    d.catch(() => days.delete(key))
  }
  days.set(key, d)
  for (const old of days.keys()) { if (days.size <= DAYS_KEPT) break; days.delete(old) }
  return d
}

/** Downloads the month around `date` in the background, so that scrubbing and playback do not wait for the network. */
export function warmMonth(date: string): void {
  openWorker().then(() => ask({ type: 'warm', month: date.slice(0, 7) })).catch(() => { /* only a preload: loadDay reports errors */ })
}

// ---- fallback: the same columns built from the API's observation records
const PAGE = 10000
const GRID: Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms' | 'frp'> = { box: [94, -12, 142, 7], steps_per_degree: [1300, 3400], platforms: [...PLATFORMS], frp: { min: 0.1, max: 10000 } }
export const DEFAULT_GRID = GRID

async function dayFromApi(date: string, revision: number): Promise<Instances> {
  const q = new URLSearchParams({ start: date, end: date, window_start: date, window_end: date, platforms: PLATFORMS.join(','), modis_min_conf: '0',
    viirs_conf: 'low,nominal,high', types: '0,1,2,3,unknown', daynight: 'D,N', aoi: 'none', grid: '0.1', bbox: GRID.box.join(','), limit: String(PAGE), _rev: String(revision) })
  const rows: ObsRecord[] = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await getJSON<Observations>(`/api/observations?${q}&offset=${offset}`)
    rows.push(...page.records)
    if (rows.length >= page.total || page.records.length === 0) break
  }
  const table = await loadPasses(date.slice(0, 4)).catch(() => null)
  const { passesOn } = await import('./format')
  const day = table ? Math.round((Date.parse(date) - Date.UTC(table.epoch, 0, 1)) / 86400000) : 0
  return toInstances(columnsFromRows(rows), GRID, table ? Object.fromEntries(PLATFORMS.map((p) => [p, passesOn(table, p, day)])) : {})
}

const VIIRS_CODE: Record<string, number> = { low: 1, nominal: 2, high: 3 }
export function columnsFromRows(rows: ObsRecord[]): DayColumns {
  const [lon0, lat0] = GRID.box, [perLon, perLat] = GRID.steps_per_degree, { min, max } = GRID.frp
  const list = rows.filter((r) => PLATFORMS.includes(r.platform as Platform))
  const u16 = (f: (r: ObsRecord) => number) => Uint16Array.from(list, f), u8 = (f: (r: ObsRecord) => number) => Uint8Array.from(list, f)
  const steps = (v: number, origin: number, per: number) => Math.floor(((Math.round(v * 1e5) - Math.round(origin * 1e5)) * per) / 1e5)
  return {
    n: list.length,
    lon: u16((r) => steps(r.lon, lon0, perLon)),
    lat: u16((r) => steps(r.lat, lat0, perLat)),
    minute: u16((r) => Number(r.acq_hhmm.slice(0, 2)) * 60 + Number(r.acq_hhmm.slice(2, 4))),
    frp: u8((r) => (r.frp && r.frp > 0 ? 1 + Math.round((Math.log(Math.min(max, Math.max(min, r.frp)) / min) / Math.log(max / min)) * 254) : 0)),
    conf: u8((r) => (r.instrument === 'MODIS' ? Number(r.conf_raw) || 0 : VIIRS_CODE[r.conf_cat] ?? 0)),
    flags: u8((r) => PLATFORMS.indexOf(r.platform as Platform) | (r.daynight === 'N' ? 8 : 0) | ((r.type_code ?? 4) << 4)),
    groups: new Uint8Array(list.length),
    province: new Uint8Array(list.length),
  }
}
