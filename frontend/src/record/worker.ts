// Loads day blocks, unpacks them and adds overpass geometry off the main thread.
// A single day is read with an HTTP range request (about 0.1 MB); `warm` fetches the whole month for scrubbing and playback.
import { decodeDay, decodePasses, gunzip, passesOn, readMonthIndex, type Manifest, type MonthIndex, type PassTable } from './format'
import { toInstances, type Instances } from './frame'
import type { Pass, Platform } from './orbit'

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
let passTable: Promise<PassTable | null> = Promise.resolve(null)
const files = new Map<string, Promise<Bytes>>()
const indexes = new Map<string, Promise<MonthIndex>>()

const urlOf = (path: string) => `${base}${path}?v=${manifest?.build ?? ''}`

async function whole(path: string): Promise<Bytes> {
  const r = await fetch(urlOf(path))
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}

function monthFile(key: string): Promise<Bytes> {
  const f = files.get(key) ?? whole(`months/${key}.bin`)
  f.catch(() => files.delete(key)) // a failed download can be tried again
  files.delete(key)
  files.set(key, f) // most recently used last
  for (const old of files.keys()) { if (files.size <= MONTHS_KEPT) break; files.delete(old) }
  return f
}

/** Bytes `from`..`to` of a month file: from memory when it is there, else by range request. */
async function part(key: string, from: number, to: number): Promise<Bytes> {
  const f = files.get(key)
  if (f) return (await f).slice(from, to)
  const r = await fetch(urlOf(`months/${key}.bin`), { headers: { Range: `bytes=${from}-${to - 1}` } })
  if (!r.ok) throw new Error(`months/${key}.bin: ${r.status}`)
  const body = new Uint8Array(await r.arrayBuffer())
  if (r.status === 206) return body
  files.set(key, Promise.resolve(body)) // the server ignored the range and sent everything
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

const dayNumber = (date: string, epoch: number) => Math.round((Date.parse(date) - Date.UTC(epoch, 0, 1)) / 86400000)

async function loadDay(date: string): Promise<Instances> {
  if (!manifest) throw new Error('Record is not open')
  const key = date.slice(0, 7), entry = manifest.months.find((x) => x.m === key)
  const none: Instances = { n: 0, geo: new Uint16Array(0), obs: new Uint8Array(0), foot: new Uint8Array(0) }
  if (!entry) return none
  const [index, table] = await Promise.all([monthIndex(key, entry.bytes), passTable])
  const d = index.days[Number(date.slice(8)) - 1]
  if (!d || d.n === 0) return none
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
      // the table only refines times and pixel sizes: the record still works without it
      passTable = whole('passes.bin').then(gunzip).then((b) => decodePasses(b, q.manifest.platforms)).catch(() => null)
      self.postMessage({ id: q.id, ok: true } satisfies Reply)
      return
    }
    if (q.type === 'warm') {
      await monthFile(q.month)
      self.postMessage({ id: q.id, ok: true } satisfies Reply)
      return
    }
    const day = await loadDay(q.date)
    self.postMessage({ id: q.id, ok: true, day } satisfies Reply, { transfer: [day.geo.buffer, day.obs.buffer, day.foot.buffer] })
  } catch (err) {
    self.postMessage({ id: q.id, ok: false, error: (err as Error).message } satisfies Reply)
  }
}
