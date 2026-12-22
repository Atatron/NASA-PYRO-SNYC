// Finds the detection under the pointer and spells out what the record says about it.
import { DEG, clamp, toVec } from '../record/geo'
import { HIDDEN, GEOMETRY_KNOWN, type Instances } from '../record/frame'
import { frpMW, isNight, platformOf, typeOf, type Manifest } from '../record/format'
import type { Platform } from '../record/orbit'
import { degreesPerPixel, groundAt, project, type Pose, type View } from './camera'

type Grid = Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms' | 'frp'>
export interface FireHit {
  index: number
  lon: number
  lat: number
  platform: Platform
  day: number // index of the day within the window
  minute: number // minutes from 00:00 UTC; from the overpass geometry where it is known
  frp: number // MW, 0: not reported
  confidence: number // MODIS 0-100; VIIRS 1 low, 2 nominal, 3 high
  night: boolean
  type: number
  scanKm: number
  trackKm: number
  exact: boolean // pixel size and time come from a matching overpass
}

const REACH = 9 // pixels

export function describeFire(d: Instances, grid: Grid, i: number): FireHit {
  const k = i * 4, flags = d.obs[k + 2] & 0x7f
  return {
    index: i, lon: grid.box[0] + (d.geo[k] + 0.5) / grid.steps_per_degree[0], lat: grid.box[1] + (d.geo[k + 1] + 0.5) / grid.steps_per_degree[1],
    platform: grid.platforms[platformOf(flags)], day: d.obs[k + 3], minute: d.geo[k + 2] / 30, frp: frpMW(d.obs[k], grid.frp), confidence: d.obs[k + 1],
    night: isNight(flags), type: typeOf(flags), scanKm: d.foot[k] / 40, trackKm: d.foot[k + 1] / 40, exact: (d.obs[k + 2] & GEOMETRY_KNOWN) !== 0,
  }
}

/** Nearest visible detection within reach of (x, y); `until` hides fires seen later than that minute of the last day. */
export function pickFire(d: Instances, grid: Grid, v: View, pose: Pose, x: number, y: number, until: number | null): FireHit | null {
  const g = groundAt(v, x, y)
  if (!g) return null
  const p = toVec(...g), dist = Math.hypot(p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2])
  const reach = (degreesPerPixel({ ...pose, dist }, v.lens) * REACH + 0.02) * 2.2 // generous: slanted views stretch the ground
  const [perLon, perLat] = grid.steps_per_degree, toStep = (deg: number, per: number) => clamp(Math.round(deg * per), 0, 65535)
  const w = toStep(g[0] - reach - grid.box[0], perLon), e = toStep(g[0] + reach - grid.box[0], perLon), s = toStep(g[1] - reach - grid.box[1], perLat), n = toStep(g[1] + reach - grid.box[1], perLat)
  const limit = until === null ? 65535 : until * 30, last = until === null ? 256 : lastDay(d)
  let best = -1, near = Infinity
  for (let i = 0, k = 0; i < d.n; i++, k += 4) {
    if (d.geo[k] < w || d.geo[k] > e || d.geo[k + 1] < s || d.geo[k + 1] > n || d.foot[k + 3] === HIDDEN || (d.obs[k + 3] === last && d.geo[k + 2] > limit)) continue
    const at = project(v, toVec(grid.box[0] + (d.geo[k] + 0.5) / perLon, grid.box[1] + (d.geo[k + 1] + 0.5) / perLat))
    if (!at) continue
    const size = ((d.foot[k] / 80 / 6371) * DEG) / degreesPerPixel({ ...pose, dist: at[2] }, v.lens) // half a pixel's width on screen
    const off = Math.hypot(at[0] - x, at[1] - y)
    if (off < Math.max(REACH, size) && off < near) { near = off; best = i }
  }
  return best < 0 ? null : describeFire(d, grid, best)
}

function lastDay(d: Instances): number {
  let m = 0
  for (let k = 3; k < d.n * 4; k += 4) if (d.obs[k] > m) m = d.obs[k]
  return m
}
