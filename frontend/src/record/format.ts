// Binary formats of the static record (written by backend/pyrosync/packs.py and passes.py). Pure decoding, no I/O.
import type { Pass, Platform } from './orbit'

export interface Manifest {
  format: number
  build: string // hash of the pack files, part of every URL
  dataset_revision: number
  start: string
  end: string
  detections: number
  box: [number, number, number, number] // west, south, east, north
  steps_per_degree: [number, number]
  platforms: Platform[]
  columns: [string, 'u1' | 'u2', boolean][]
  frp: { min: number; max: number }
  groups: string[]
  provinces: string[]
  months: { m: string; n: number; bytes: number }[]
  daily: Record<string, RegionInfo>
  pulse: { months: number; cols: number; rows: number; step: number; entries: number }
  records: Record<Platform, [string, string]>
}
export interface RegionInfo {
  bytes: number
  coefficients: Partial<Record<Platform, number>>
  status: string
  status_label: string
  source: { aoi: string; label: string }
}

/** One day of detections, column by column. Values are the packed codes; see `unpack` helpers below. */
export interface DayColumns {
  n: number
  lon: Uint16Array
  lat: Uint16Array
  minute: Uint16Array
  frp: Uint8Array
  conf: Uint8Array
  flags: Uint8Array
  groups: Uint8Array
  province: Uint8Array
}

export async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export interface MonthIndex { days: { n: number; from: number; to: number }[] }

/** Header of a month file: the byte range of every day. `file` may be the first bytes only; `size` is the length of the file. */
export function readMonthIndex(file: Uint8Array, size = file.byteLength): MonthIndex {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  if (String.fromCharCode(...file.subarray(0, 4)) !== 'PYR2') throw new Error('Not a PyroSync month file')
  const nd = view.getUint8(4)
  let at = 5 + nd * 8
  const days = Array.from({ length: nd }, (_, d) => {
    const n = view.getUint32(5 + d * 8, true), length = view.getUint32(9 + d * 8, true)
    const day = { n, from: at, to: at + length }
    at += length
    return day
  })
  if (at !== size) throw new Error('Month file is truncated')
  return { days }
}

/** Column layout of a decompressed day: 16-bit columns store low bytes, then high bytes; delta columns store differences. */
export function decodeDay(raw: Uint8Array, n: number, columns: Manifest['columns']): DayColumns {
  const out: Record<string, Uint8Array | Uint16Array> = {}
  let at = 0
  for (const [name, type, delta] of columns) {
    if (type === 'u1') { out[name] = raw.slice(at, at + n); at += n; continue }
    const col = new Uint16Array(n)
    let sum = 0
    for (let i = 0; i < n; i++) {
      const v = raw[at + i] | (raw[at + n + i] << 8)
      sum = delta ? (sum + v) & 0xffff : v
      col[i] = sum
    }
    out[name] = col
    at += 2 * n
  }
  if (at !== raw.length) throw new Error('Unexpected day length')
  return { n, ...out } as unknown as DayColumns
}

export const platformOf = (flags: number) => flags & 7
export const isNight = (flags: number) => (flags & 8) !== 0
export const typeOf = (flags: number) => (flags >> 4) & 7 // 4 = the source file has no type

/** Packed FRP (0 = none, 1..255 log scale) to MW. */
export function frpMW(code: number, range: Manifest['frp']): number {
  return code === 0 ? 0 : range.min * (range.max / range.min) ** ((code - 1) / 254)
}

export interface DailyTotals {
  days: number
  detections: Record<Platform, Uint16Array>
  known: Uint8Array // bit per platform, in manifest order
  fused: Float32Array // NaN where no harmonized value exists
}

export function decodeDaily(raw: Uint8Array<ArrayBuffer>, platforms: Platform[]): DailyTotals {
  const days = raw.byteLength / (platforms.length * 2 + 1 + 4)
  if (!Number.isInteger(days)) throw new Error('Unexpected daily file length')
  const u16 = new Uint16Array(raw.slice(0, platforms.length * days * 2).buffer)
  const at = platforms.length * days * 2
  return {
    days,
    detections: Object.fromEntries(platforms.map((p, i) => [p, u16.subarray(i * days, (i + 1) * days)])) as Record<Platform, Uint16Array>,
    known: raw.slice(at, at + days),
    fused: new Float32Array(raw.slice(at + days, at + days * 5).buffer),
  }
}

export interface Pulse { edges: Uint32Array; cell: Uint32Array; count: Uint16Array }

export function decodePulse(raw: Uint8Array<ArrayBuffer>, shape: Manifest['pulse']): Pulse {
  const a = (shape.months + 1) * 4, b = a + shape.entries * 4
  return { edges: new Uint32Array(raw.slice(0, a).buffer), cell: new Uint32Array(raw.slice(a, b).buffer), count: new Uint16Array(raw.slice(b).buffer) }
}

/** All overpasses, per satellite, ordered by time. `day` counts from 1 January of `epoch`. */
export interface PassTable { epoch: number; sats: Record<Platform, { day: Uint32Array; t: Float32Array; lon: Float32Array; ascending: Uint8Array }> }

export function decodePasses(raw: Uint8Array<ArrayBuffer>, platforms: readonly Platform[]): PassTable {
  if (String.fromCharCode(...raw.subarray(0, 4)) !== 'PYP1') throw new Error('Not a PyroSync pass table')
  const view = new DataView(raw.buffer)
  let at = 6
  const sats = {} as PassTable['sats']
  for (const p of platforms) {
    const n = view.getUint32(at, true)
    at += 4
    const day = new Uint32Array(raw.slice(at, at + n * 4).buffer)
    for (let i = 1; i < n; i++) day[i] += day[i - 1]
    at += n * 4
    const step = new Uint16Array(raw.slice(at, at + n * 2).buffer)
    at += n * 2
    const lon = new Uint16Array(raw.slice(at, at + n * 2).buffer)
    at += n * 2
    sats[p] = { day, t: Float32Array.from(step, (v) => (v * 1.5) / 60), lon: Float32Array.from(lon, (v) => (v / 65535) * 360 - 180), ascending: raw.slice(at, at + n) }
    at += n
  }
  return { epoch: view.getUint16(4, true), sats }
}

/** Overpasses with an equator crossing from `margin` minutes before to `margin` minutes after a UTC day. */
export function passesOn(table: PassTable, platform: Platform, day: number, margin = 60): Pass[] {
  const s = table.sats[platform], out: Pass[] = []
  if (!s) return out
  let lo = 0, hi = s.day.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (s.day[mid] < day - 1) lo = mid + 1; else hi = mid }
  for (let i = lo; i < s.day.length && s.day[i] <= day + 1; i++) {
    const t = (s.day[i] - day) * 1440 + s.t[i]
    if (t >= -margin && t <= 1440 + margin) out.push({ t, lon: s.lon[i], ascending: s.ascending[i] === 1 })
  }
  return out
}
