// Turns decoded days into the buffers the globe draws, and applies the same filters as the API while counting.
import { EARTH_KM, RAD, clamp, cross, dot, normalize, toVec, type Vec3 } from './geo'
import { ORBITS, craftFrame, nearestPass, pixelSize, scanAngle, sighting, swathHalfAngle, type Pass, type Platform } from './orbit'
import { platformOf, typeOf, isNight, type DayColumns, type Manifest } from './format'

/** Four values per detection in each array (16 bytes in total), ready to be uploaded as instanced attributes. */
export interface Instances {
  n: number
  geo: Uint16Array // lon step, lat step, sighting time (2 s steps), province + 256 * group bits
  obs: Uint8Array // FRP code, confidence, flags, day index within the frame
  foot: Uint8Array // pixel size along scan and track (km * 40), scan heading (0..255 over 180°), visibility
  last: number // index of the last day of the frame, whether it has detections or not
}
export const EMPTY: Instances = { n: 0, geo: new Uint16Array(0), obs: new Uint8Array(0), foot: new Uint8Array(0), last: 0 }
export const TIME_STEPS = 43200 // 2 s steps per day
export const GEOMETRY_KNOWN = 0x80 // flag bit: an overpass explains this detection's time and position
export const HIDDEN = 0, OUTSIDE = 1, INSIDE = 2

/** A sighting that differs by more than this from the FIRMS minute belongs to an overpass missing in the catalogue. */
const MAX_TIME_GAP = 8

/** Adds scan time and pixel geometry from the overpass table. Without a matching overpass, FIRMS time and nadir size are kept. */
export function toInstances(day: DayColumns, grid: Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms'>, passes: Partial<Record<Platform, Pass[]>>): Instances {
  const { n } = day
  const geo = new Uint16Array(n * 4), obs = new Uint8Array(n * 4), foot = new Uint8Array(n * 4)
  const [lon0, lat0] = grid.box, [perLon, perLat] = grid.steps_per_degree
  for (let i = 0; i < n; i++) {
    const name = grid.platforms[platformOf(day.flags[i])], orbit = ORBITS[name]
    const g = toVec(lon0 + (day.lon[i] + 0.5) / perLon, lat0 + (day.lat[i] + 0.5) / perLat)
    let t = day.minute[i] + 0.5, size = pixelSize(orbit, 0), heading = 0, known = 0
    const pass = nearestPass(passes[name] ?? [], t)
    if (pass) {
      const s = sighting(pass, orbit, g, t)
      if (Math.abs(s.t - t) < MAX_TIME_GAP && Math.abs(s.offset) < swathHalfAngle(orbit) * 1.03) {
        t = s.t
        size = pixelSize(orbit, scanAngle(orbit, s.offset))
        heading = scanHeading(g, craftFrame(pass, orbit, s.t).ahead)
        known = GEOMETRY_KNOWN
      }
    }
    const k = i * 4
    geo[k] = day.lon[i]
    geo[k + 1] = day.lat[i]
    geo[k + 2] = clamp(Math.round(t * 30), 0, TIME_STEPS - 1)
    geo[k + 3] = day.province[i] | (day.groups[i] << 8)
    obs[k] = day.frp[i]
    obs[k + 1] = day.conf[i]
    obs[k + 2] = day.flags[i] | known
    foot[k] = Math.min(255, Math.round(size.scan * 40))
    foot[k + 1] = Math.min(255, Math.round(size.track * 40))
    foot[k + 2] = Math.round((heading / 180) * 255)
  }
  return { n, geo, obs, foot, last: 0 }
}

/** Direction of the scan line at ground point `g`, in degrees clockwise from north, folded to 0..180. */
function scanHeading(g: Vec3, ahead: Vec3): number {
  const east = normalize(cross([0, 0, 1], g)), north = cross(g, east), across = cross(ahead, g)
  return ((Math.atan2(dot(across, east), dot(across, north)) / RAD) % 180 + 180) % 180
}

export function joinDays(days: Instances[]): Instances {
  const n = days.reduce((s, d) => s + d.n, 0)
  const out: Instances = { n, geo: new Uint16Array(n * 4), obs: new Uint8Array(n * 4), foot: new Uint8Array(n * 4), last: days.length - 1 }
  let at = 0
  days.forEach((d, i) => {
    out.geo.set(d.geo, at)
    out.obs.set(d.obs, at)
    out.foot.set(d.foot, at)
    for (let k = at + 3; k < at + d.n * 4; k += 4) out.obs[k] = i
    at += d.n * 4
  })
  return out
}

export interface QualityFilter { platforms: string[]; modisMinConf: number; viirsConf: string[]; types: string[]; daynight: string[] }

/** Selection of an area: a packed region, a circle or a polygon ring list; null selects everything. */
export type Area =
  | { kind: 'group'; bit: number }
  | { kind: 'province'; index: number }
  | { kind: 'circle'; lon: number; lat: number; km: number }
  | { kind: 'polygon'; rings: [number, number][][]; bbox: [number, number, number, number] }
  | null

export function areaTest(area: Area): (lon: number, lat: number, tag: number) => boolean {
  if (!area) return () => true
  if (area.kind === 'group') return (_x, _y, tag) => ((tag >> (8 + area.bit)) & 1) === 1
  if (area.kind === 'province') return (_x, _y, tag) => (tag & 255) === area.index
  if (area.kind === 'circle') {
    const c = toVec(area.lon, area.lat), limit = Math.cos(area.km / EARTH_KM)
    return (x, y) => dot(c, toVec(x, y)) >= limit
  }
  const [w, s, e, n] = area.bbox
  return (x, y) => x >= w && x <= e && y >= s && y <= n && insideRings(area.rings, x, y)
}

/** Even-odd rule over all rings, so holes work without marking them. */
function insideRings(rings: [number, number][][], x: number, y: number): boolean {
  let hit = false
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}

const VIIRS_CLASS = ['', 'low', 'nominal', 'high']

/** The API's quality filter (backend/pyrosync/query.py, `filtered_sql`) on packed codes. */
export function qualityTest(f: QualityFilter, platforms: Platform[]): (conf: number, flags: number) => boolean {
  const on = platforms.map((p) => f.platforms.includes(p)), modis = platforms.map((p) => ORBITS[p].instrument === 'MODIS')
  const cls = VIIRS_CLASS.map((c) => f.viirsConf.includes(c))
  const types = [0, 1, 2, 3].map((t) => f.types.includes(String(t))).concat(f.types.includes('unknown'))
  const day = f.daynight.includes('D'), night = f.daynight.includes('N')
  return (conf, flags) => {
    const p = platformOf(flags)
    return on[p] && (modis[p] ? conf >= f.modisMinConf : cls[conf]) && types[typeOf(flags)] && (isNight(flags) ? night : day)
  }
}

export interface FrameCounts { inside: Record<Platform, number>; visible: number; lastDay: Record<Platform, number> }

/** Writes the visibility byte of every detection and counts what is inside the area. */
export function applyFilters(d: Instances, grid: Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms'>, f: QualityFilter, area: Area): FrameCounts {
  const ok = qualityTest(f, grid.platforms), inside = areaTest(area)
  const [lon0, lat0] = grid.box, [perLon, perLat] = grid.steps_per_degree
  const count = new Array(grid.platforms.length).fill(0), last = new Array(grid.platforms.length).fill(0)
  let visible = 0
  for (let i = 0, k = 0; i < d.n; i++, k += 4) {
    let v = HIDDEN
    if (ok(d.obs[k + 1], d.obs[k + 2] & 0x7f)) {
      const hit = inside(lon0 + (d.geo[k] + 0.5) / perLon, lat0 + (d.geo[k + 1] + 0.5) / perLat, d.geo[k + 3])
      v = hit ? INSIDE : OUTSIDE
      visible++
      if (hit) {
        const p = platformOf(d.obs[k + 2])
        count[p]++
        if (d.obs[k + 3] === d.last) last[p]++
      }
    }
    d.foot[k + 3] = v
  }
  const named = (a: number[]) => Object.fromEntries(grid.platforms.map((p, i) => [p, a[i]])) as Record<Platform, number>
  return { inside: named(count), visible, lastDay: named(last) }
}

export interface Cell { ci: number; cj: number; by: number[]; value: number } // `by`: counts per platform, in manifest order

/**
 * Counts per grid cell, with the API's cell indices (`GRID_DOC` in query.py). Only detections inside the area.
 * `value` adds up `weight(platform, day)` of every detection (1 without a weight): one satellite, or the harmonized index.
 */
export function gridCells(d: Instances, grid: Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms'>, size: number, weight: (platform: number, day: number) => number = () => 1): Cell[] {
  const hundredths = Math.round(size * 100), np = grid.platforms.length
  const [lon0, lat0] = grid.box, [perLon, perLat] = grid.steps_per_degree
  const x0 = Math.round((lon0 + 180) * 100), y0 = Math.round((lat0 + 90) * 100), sx = perLon / 100, sy = perLat / 100
  const cells = new Map<number, Cell>()
  for (let i = 0, k = 0; i < d.n; i++, k += 4) {
    if (d.foot[k + 3] !== INSIDE) continue
    const ci = Math.floor((x0 + Math.floor(d.geo[k] / sx)) / hundredths), cj = Math.floor((y0 + Math.floor(d.geo[k + 1] / sy)) / hundredths)
    const key = ci * 40000 + cj
    let c = cells.get(key)
    if (!c) { c = { ci, cj, by: new Array(np).fill(0), value: 0 }; cells.set(key, c) }
    const p = platformOf(d.obs[k + 2])
    c.by[p]++
    c.value += weight(p, d.obs[k + 3])
  }
  return [...cells.values()]
}
