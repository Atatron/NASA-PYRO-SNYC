// Loads day blocks, unpacks them and adds overpass geometry off the main thread.
// A single day is read with an HTTP range request (about 0.1 MB); `warm` fetches the whole month for scrubbing and playback.
import { decodeDay, decodePasses, gunzip, passesOn, readMonthIndex, type Manifest, type MonthIndex, type PassTable } from './format'
import { EMPTY, toInstances, type Instances } from './frame'
import type { Pass, Platform } from './orbit'
import { download } from '../net'

export type Request =
  | { id: number; type: 'open'; base: string; manifest: Manifest }
  | { id: number; type: 'day'; date: string }
  | { id: number; type: 'warm'; month: string }
export type Reply = { id: number; ok: true; day?: Instances } | { id: number; ok: false; error: string }

type Bytes = Uint8Array<ArrayBuffer>
const MONTHS_KEPT = 6
const HEADER_BYTES = 5 + 31 * 8 // longest header: 31 days
let base = ''
let manifest: Manifest | null = null
const tables = new Map<string, Promise<PassTable | null>>()
const files = new Map<string, Bytes>()
const coming = new Map<string, Promise<void>>()
const indexes = new Map<string, Promise<MonthIndex>>()

const urlOf = (path: string) => `${base}${path}?v=${manifest?.build ?? ''}`

async function whole(path: string, heavy = false): Promise<Bytes> {
  const r = await download(urlOf(path), { heavy })
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return new Uint8Array(await r.body.arrayBuffer())
}

function keep(key: string, month: Bytes): void {
  files.delete(key)
  files.set(key, month) // most recently used last
  for (const old of files.keys()) { if (files.size <= MONTHS_KEPT) break; files.delete(old) }
}

function warm(key: string): Promise<void> {
  const there = files.get(key), p = coming.get(key)
  if (there) { keep(key, there); return Promise.resolve() }
  if (p) return p
  const next = whole(`months/${key}.bin`, true).then((b) => keep(key, b)).finally(() => coming.delete(key)) // a failed download can be tried again
  coming.set(key, next)
  return next
}

/** Bytes `from`..`to` of a month file: from memory when it is there, else by range request. A month still on its way is not waited for. */
async function part(key: string, from: number, to: number): Promise<Bytes> {
  const f = files.get(key)
  if (f) return f.slice(from, to)
  const r = await download(urlOf(`months/${key}.bin`), { headers: { Range: `bytes=${from}-${to - 1}` } })
  if (!r.ok) throw new Error(`months/${key}.bin: ${r.status}`)
  const body = new Uint8Array(await r.body.arrayBuffer())
  if (r.status === 206) return body
  keep(key, body) // the server ignored the range and sent everything
  return body.slice(from, to)
}

function monthIndex(key: string, size: number): Promise<MonthIndex> {
  let x = indexes.get(key)
  if (!x) {
    x = part(key, 0, Math.min(HEADER_BYTES, size)).then((head) => readMonthIndex(head, size))
    x.catch(() => indexes.delete(key))
    indexes.set(key, x)
  }
  return x
}

/** The overpasses of one year. They only refine times and pixel sizes: the record still works without them. */
function passesOf(year: string, platforms: readonly Platform[]): Promise<PassTable | null> {
  const there = tables.get(year)
  if (there) return there
  const table = whole(`passes/${year}.bin`).then(gunzip).then((b) => decodePasses(b, platforms)).catch(() => { tables.delete(year); return null })
  tables.set(year, table)
  return table
}

const dayNumber = (date: string, epoch: number) => Math.round((Date.parse(date) - Date.UTC(epoch, 0, 1)) / 86400000)

async function loadDay(date: string): Promise<Instances> {
  if (!manifest) throw new Error('Record is not open')
  const key = date.slice(0, 7), entry = manifest.months.find((x) => x.m === key)
  if (!entry) return EMPTY
  const [index, table] = await Promise.all([monthIndex(key, entry.bytes), passesOf(key.slice(0, 4), manifest.platforms)])
  const d = index.days[Number(date.slice(8)) - 1]
  if (!d || d.n === 0) return EMPTY
  const raw = await gunzip(await part(key, d.from, d.to))
  const passes: Partial<Record<Platform, Pass[]>> = {}
  if (table) for (const p of manifest.platforms) passes[p] = passesOn(table, p, dayNumber(date, table.epoch))
  return toInstances(decodeDay(raw, d.n, manifest.columns), manifest, passes)
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const q = e.data
  try {
    if (q.type === 'open') {
      base = q.base
      manifest = q.manifest
      self.postMessage({ id: q.id, ok: true } satisfies Reply)
      return
    }
    if (q.type === 'warm') {
      await warm(q.month)
      self.postMessage({ id: q.id, ok: true } satisfies Reply)
      return
    }
    const day = await loadDay(q.date)
    self.postMessage({ id: q.id, ok: true, day } satisfies Reply, { transfer: day.n ? [day.geo.buffer, day.obs.buffer, day.foot.buffer] : [] }) // empty days share one set of arrays
  } catch (err) {
    self.postMessage({ id: q.id, ok: false, error: (err as Error).message } satisfies Reply)
  }
}
