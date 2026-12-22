import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// ---- typed contracts (subset of fields used by the UI) ----
export interface Envelope {
  dataset_revision: number
  processing_version: string
  effective_filters: Record<string, unknown>
  filter_disclosure: Record<string, unknown> & { types_excluded: string[]; types_included: string[]; note: string }
  metric_definition: unknown
  warnings: string[]
}
export interface SeriesDaily {
  detections: number[]; cells: number[]; day: number[]; night: number[]
  frp_sum: (number | null)[]; frp_mean: (number | null)[]; frp_max: (number | null)[]; frp_median: (number | null)[]
  unfiltered: number[]; status: string[]; status_origin: (string | null)[]
  terra?: number[]; aqua?: number[]
}
export interface Daily extends Envelope {
  dates: string[]
  series: Record<string, SeriesDaily>
  series_labels: Record<string, string>
  status_doc: Record<string, string>
  grid_doc: Record<string, string>
}
export interface ObsRecord {
  rid: number; acq_date: string; acq_hhmm: string; acq_time_utc: string; lat: number; lon: number; instrument: string; platform: string; series: string
  source_product: string; stream: string; version: string | null; conf_raw: string; conf_cat: string; frp: number | null; daynight: string | null
  type_code: number | null; type_label: string; scan: number | null; track: number | null; modis_brightness: number | null; modis_bright_t31: number | null
  viirs_bright_ti4: number | null; viirs_bright_ti5: number | null; source_file: string; source_row: number; batch_id: string
}
export interface Observations extends Envelope { total: number; returned: number; truncated: boolean; offset: number; limit: number; records: ObsRecord[]; window: { start: string; end: string } }
export interface Region { id: string; name: string; kind: string; source: string; license: string; note: string; bbox: number[]; simplification_tolerance_deg: number }
export interface Inventory {
  dataset_revision: number; processing_version: string; observations_total: number; observations_superseded: number
  date_range: [string, string] | null; extent: { west: number; south: number; east: number; north: number } | null
  products: { series: string; series_label: string; platform: string; platform_label: string; source_product: string; stream: string; version: string; instrument: string; rows: number; superseded: number; first_date: string; last_date: string }[]
  type_counts: { instrument: string; type_code: number | null; label: string; rows: number }[]
  confidence_counts: { instrument: string; category: string; rows: number }[]
  intervals: { series: string; origin: string; count: number; first: string; last: string }[]
  available_platforms: string[]; available_series: string[]; import_batches: number
  grid: Record<string, string>; day_definition: string
}
export interface MonthRow { year: number; month: number; label: string; days_in_range: number; days_in_month: number; partial: boolean
  series: Record<string, { detections: number; sum_daily_cells: number; distinct_cells: number; frp_sum: number; frp_max: number | null; days_detections: number; days_zero: number; days_unknown: number }> }
export interface History extends Envelope { months: MonthRow[]; years: (Omit<MonthRow, 'month' | 'label' | 'days_in_month'> & { days_in_year: number })[]; series_labels: Record<string, string>; notes: string[] }
export interface Week { iso_year: number; iso_week: number; start: string; days_in_range: number; days_known: number; value: number; partial: boolean; coverage_complete: boolean; sum_daily_cells?: number; distinct_cells?: number; n_weeks_in_iso_year: number }
export interface Weeks extends Envelope { weeks: Week[]; iso_note: string; series_label: string }
export interface Compare extends Envelope { year: number; reference_year: number; months: { month: number; matched_days: number; value: number; ref_value: number; difference: number; ratio: number | null }[]; totals: { value: number; ref_value: number; matched_days: number; ratio: number | null }; notes: string[] }
export interface Period { start: string; end: string; duration_days: number; values: number[]; thresholds: number[]; peak: number; peak_date: string; total: number; coverage_notes: string[]; series: string; series_label: string; metric: string; unit: string; threshold_label: string; reason: string; label: string }
export interface Elevated extends Envelope { rule: { min_consecutive_days: number; min_activity: number; threshold: { mode: 'fixed' | 'range_percentile' | 'baseline'; value?: number; percentile?: number; config?: { upper_percentile: number } }; missing_days: string; status: string }; unavailable: string | null; periods: Period[]; unknown_coverage_days: number; disclaimer: string; series_label: string }

// ---- fetch with cache + cancellation ----
const cache = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()

export class ApiError extends Error {
  status: number
  constructor(status: number, msg: string) { super(msg); this.status = status }
}

/** Why a request failed, for the end of a sentence, when the server gives no reason of its own. */
export function reasonOf(status: number): string {
  if (status === 0) return 'the server cannot be reached. Check the connection.'
  if (status === 408 || status === 504) return 'the server ran out of time. A smaller area or fewer days need less of it.'
  if (status === 429) return 'too many questions at once. Try again in a minute.'
  if (status >= 500) return 'the server stopped before it was done. Try again in a minute.'
  return `the server refused the question (code ${status}).`
}

let awake = false
/** False until the server has answered once in this visit: it sleeps between visits, and the first answer takes a while. */
export const serverAwake = () => awake

// ---- loading progress: how many data requests of the current burst have finished ----
type Progress = { total: number; done: number }
let progress: Progress = { total: 0, done: 0 }
const listeners = new Set<(p: Progress) => void>()
function emit() { listeners.forEach((f) => f(progress)) }
function begin() { progress = { total: progress.total + 1, done: progress.done }; emit() }
function finish() {
  progress = { total: progress.total, done: progress.done + 1 }
  if (progress.done >= progress.total) progress = { total: 0, done: 0 } // burst complete: reset
  emit()
}
/** Live request progress for the loading bar ({total: 0} when idle). */
export function useLoadProgress(): Progress {
  const [p, setP] = useState(progress)
  useEffect(() => { listeners.add(setP); return () => { listeners.delete(setP) } }, [])
  return p
}

// ---- persistent browser cache (Cache Storage), keyed by dataset revision ----
// Answers for the same dataset revision never change, so a repeat visit reuses them without a network request.
// Live or per-request endpoints are never stored.
const NO_STORE = ['/api/health', '/api/firms', '/api/insights/now', '/api/imports', '/api/uploads', '/api/imagery', '/api/inventory', '/api/aoi', '/api/regions']
let revisionKey: string | null = null
const storable = (url: string) => revisionKey !== null && url.startsWith('/api/') && !NO_STORE.some((p) => url.startsWith(p)) && typeof caches !== 'undefined'
/** Called once the dataset is known (revision, processing version, size, app version); drops stored answers of any other key. */
export function setCacheRevision(rev: string) {
  if (revisionKey === rev) return
  revisionKey = rev
  if (typeof caches === 'undefined') return
  caches.keys().then((ks) => ks.filter((k) => k.startsWith('pyrosync-r') && k !== `pyrosync-r${rev}`).forEach((k) => { void caches.delete(k) })).catch(() => {})
}
async function fromStore<T>(url: string): Promise<T | undefined> {
  if (!storable(url)) return undefined
  try {
    const c = await caches.open(`pyrosync-r${revisionKey}`)
    const r = await c.match(url)
    return r ? (await r.json()) as T : undefined
  } catch { return undefined }
}
function toStore(url: string, body: string) {
  if (!storable(url)) return
  const key = `pyrosync-r${revisionKey}`
  caches.open(key).then((c) => c.put(url, new Response(body, { headers: { 'content-type': 'application/json' } }))).catch(() => {})
}

const pause = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))
/** Comes back a few times when the server asks for a moment, because others are waiting. */
async function patiently(ask: () => Promise<Response>): Promise<Response> {
  let r = await ask()
  for (let n = 0; n < 3 && r.status === 503; n++) {
    const wait = Number(r.headers.get('retry-after'))
    if (!(wait > 0 && wait <= 10)) break
    await pause(wait)
    r = await ask()
  }
  return r
}

let sendAreaAgain: ((url: string) => Promise<boolean>) | null = null
/** `f` hands a drawn area to a server that does not know it (another instance, or one that slept); true: ask again. */
export function onUnknownArea(f: (url: string) => Promise<boolean>): void { sendAreaAgain = f }
const unknownArea = async (r: Response) => r.status === 422 && ((await r.clone().json().catch(() => null)) as { kind?: string } | null)?.kind === 'aoi'
/** Asks, and sends a forgotten area along. Every copy of the server keeps its own list, so with each try the area goes out once more. */
async function askWithArea(url: string, ask: () => Promise<Response>): Promise<Response> {
  let r = await ask()
  for (let n = 1; n <= 3 && url.includes('aoi=custom') && await unknownArea(r); n++) {
    const sent = await Promise.all(Array.from({ length: n }, () => sendAreaAgain?.(url).catch(() => false)))
    if (!sent.some(Boolean)) break
    r = await ask()
  }
  return r
}

export async function getJSON<T>(url: string, signal?: AbortSignal, quiet = false): Promise<T> {
  if (cache.has(url)) return cache.get(url) as T
  let p = inflight.get(url) as Promise<T> | undefined
  if (!p) {
    if (!quiet) begin()
    p = (async () => {
      const stored = await fromStore<T>(url)
      if (stored !== undefined) return stored
      const ask = () => patiently(() => fetch(url).catch(() => { throw new ApiError(0, reasonOf(0)) }))
      const r = await askWithArea(url, ask)
      if (r.status < 500) awake = true
      const text = await textOf(r).catch(async (e) => { if (e instanceof ApiError) throw e; return textOf(await ask()) }) // it broke off on the way
        .catch((e) => { throw e instanceof ApiError ? e : new ApiError(0, reasonOf(0)) })
      toStore(url, text)
      return JSON.parse(text) as T
    })()
    inflight.set(url, p)
    p.then((v) => { cache.set(url, v); if (cache.size > 300) cache.delete(cache.keys().next().value as string) })
      .catch(() => {}).finally(() => { inflight.delete(url); if (!quiet) finish() })
  }
  if (!signal) return p
  return new Promise<T>((res, rej) => {
    signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))
    p!.then(res, rej)
  })
}

/** A file for the visitor, fetched by the page. For files about a drawn area: a plain link could not send the area along. */
export async function getFile(url: string): Promise<{ data: Blob; name: string }> {
  begin()
  try {
    const r = await askWithArea(url, () => patiently(() => fetch(url)))
    if (!r.ok) throw new ApiError(r.status, await detailOf(r))
    return { data: await r.blob(), name: /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'pyrosync' }
  } finally { finish() }
}

async function textOf(r: Response): Promise<string> {
  if (!r.ok) throw new ApiError(r.status, await detailOf(r))
  return r.text()
}

async function detailOf(r: Response): Promise<string> {
  try {
    const { detail } = (await r.json()) as { detail?: unknown }
    return typeof detail === 'string' ? detail : detail ? JSON.stringify(detail) : reasonOf(r.status)
  } catch { return reasonOf(r.status) } // a host that stops the server answers with a page of its own
}

export function clearCache() { cache.clear() } // memory only; stored answers are keyed by revision
/** Keeps an answer that came with another question, so that nobody asks for it again. */
export const remember = (url: string, answer: unknown) => { cache.set(url, answer) }

export interface Q<T> { data: T | null; loading: boolean; error: string | null; url: string | null; retry?: () => void }

/** What a section may show for a question: its own answer. The answer to the question before would stand under the wrong name. */
export function answerTo<T>(state: Q<T>, url: string | null): Q<T> {
  if (state.url === url) return state
  const known = url !== null && cache.has(url)
  return { data: known ? (cache.get(url) as T) : null, loading: url !== null && !known, error: null, url }
}

/** Returns data only for the CURRENT url: results of outdated requests are discarded. */
export function useApi<T>(url: string | null): Q<T> {
  const [state, setState] = useState<Q<T>>({ data: null, loading: !!url, error: null, url: null })
  const cur = useRef<string | null>(null), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    cur.current = url
    if (!url) { setState({ data: null, loading: false, error: null, url: null }); return }
    const ac = new AbortController()
    if (cache.has(url)) { setState({ data: cache.get(url) as T, loading: false, error: null, url }); return }
    setState((s) => ({ ...s, loading: true, error: null }))
    getJSON<T>(url, ac.signal).then(
      (d) => { if (cur.current === url) setState({ data: d, loading: false, error: null, url }) },
      (e: unknown) => {
        if ((e as Error).name === 'AbortError') return
        if (cur.current === url) setState({ data: null, loading: false, error: (e as Error).message || 'Request failed', url })
      },
    )
    return () => ac.abort()
  }, [url, attempt])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return useMemo(() => ({ ...answerTo(state, url), retry }), [state, url, retry])
}

export async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(r.status, typeof j.detail === 'string' ? j.detail : reasonOf(r.status))
  return j as T
}
