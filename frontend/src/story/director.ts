// Where the camera, the clock and the light are at every scroll position of the opening. Pure functions: scroll in, frame out.
// Scroll positions are counted in screens from the top of the page.
import type { Scene } from '../globe/scene'
import type { Pass, Platform } from '../record/orbit'
import { PLATFORMS } from '../record/orbit'
import { flight, type Pose } from '../stage/camera'
import type { CraftShot } from '../stage/engine'

export const STORY_DATE = '2026-10-07' // second highest count of the record, and its picture is packed with the app
export const OLD_DATE = '2002-08-19' // highest count of the years with MODIS alone
/** Fires in the lowlands of South Sumatra: Terra and Aqua both passed almost overhead, so their pixels are close to nominal size. */
export const PLACE = { lon: 104.44, lat: -3.126, km: 5, name: 'South Sumatra' }

const ALL = [...PLATFORMS] as string[]
export const STORY_SCENE: Scene = { date: STORY_DATE, mode: 1, aoi: 'region:indonesia', layer: 'points', series: 'FUSED', picture: 'auto', light: 'sun', colourBy: 'energy',
  filter: { platforms: ALL, modisMinConf: 30, viirsConf: ['nominal', 'high'], types: ['0', 'unknown'], daynight: ['D', 'N'] } }

export type ChapterId = 'title' | 'day' | 'count' | 'modis' | 'viirs' | 'scale' | 'years' | 'terra' | 'open'
/** Height of each chapter in screens. Everything above one screen is time in which its text stands still. */
export const CHAPTERS: { id: ChapterId; screens: number }[] = [
  { id: 'title', screens: 1.15 }, { id: 'day', screens: 5.5 }, { id: 'count', screens: 1.6 }, { id: 'modis', screens: 1.7 }, { id: 'viirs', screens: 1.7 },
  { id: 'scale', screens: 2.3 }, { id: 'years', screens: 2 }, { id: 'terra', screens: 1.9 }, { id: 'open', screens: 1 },
]
export const START = CHAPTERS.reduce((at, c, i) => ({ ...at, [c.id]: i === 0 ? 0 : at[CHAPTERS[i - 1].id] + CHAPTERS[i - 1].screens }), {} as Record<ChapterId, number>)
/** Where the text of a chapter stands still and its picture is complete; the only positions shown with reduced motion. */
export const restOf = (id: ChapterId): number => START[id] + (id === 'day' ? CHAPTERS[1].screens - 1 : id === 'title' ? 0 : 0.3)

export function chapterAt(s: number): ChapterId {
  let now: ChapterId = 'title'
  for (const c of CHAPTERS) if (s >= START[c.id] - 0.5) now = c.id
  return now
}

export interface Frame {
  pose: Pose
  shot: CraftShot | null
  minute: number | null
  exposure: number
  haze: number
  fireSize: number
  craftPx: number
  lines: number
  places: boolean
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const smooth = (t: number) => { const k = clamp01(t); return k * k * (3 - 2 * k) }

/** A value that eases from key to key and holds before the first and after the last. */
export function track(keys: readonly (readonly [number, number])[], s: number): number {
  if (s <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) if (s <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; return va + (vb - va) * smooth((s - a) / (b - a)) }
  return keys[keys.length - 1][1]
}

/** Minute of the day for a scroll share. Time runs slowly while a satellite is over the archipelago and hurries in between. */
export function dayClock(passes: Partial<Record<Platform, Pass[]>>): (share: number) => number {
  const at = PLATFORMS.flatMap((p) => (passes[p] ?? []).map((q) => q.t)), sum = [0]
  for (let m = 1; m <= 1440; m++) sum.push(sum[m - 1] + (at.some((t) => Math.abs(m - t) < 7) ? 1 : 0.12))
  return (share) => {
    const want = clamp01(share) * sum[1440]
    let lo = 0, hi = 1440
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sum[mid] <= want) lo = mid; else hi = mid }
    return lo + clamp01((want - sum[lo]) / Math.max(1e-9, sum[hi] - sum[lo]))
  }
}

/** What the words of each chapter take from the bottom edge of an upright screen, in pixels. The picture gets the rest, and moves over while one chapter leaves and the next arrives. */
export function wordsAt(s: number, heights: Partial<Record<ChapterId, number>>): number {
  const keys: [number, number][] = []
  for (const { id, screens } of CHAPTERS) {
    const h = id === 'years' ? keys[keys.length - 1][1] : heights[id] ?? 0 // the record covers the picture, so the picture may as well stay
    keys.push([START[id], h], [START[id] + Math.max(0, screens - 1), h])
  }
  return track(keys, s)
}

const DAWN = 1267 // 21:07 UTC: the sun stands on the horizon behind Timor
const over = (lon: number, lat: number, dist: number, bearing = 0, pitch = 0): Pose => ({ lon, lat, dist, bearing, pitch })

/** The stops of the camera for wide and for upright screens. */
function stops(portrait: boolean): [number, Pose][] {
  const S = START, p = portrait
  const hero = p ? over(111, -5, 0.5, 72, 65) : over(112, -4.5, 0.42, 76, 67)
  const land = p ? over(113, -2.2, 1.5) : over(117.5, -2.2, 1.02)
  const drift = p ? over(119, -2.2, 1.5) : over(119, -2.2, 0.98)
  const near = p ? over(PLACE.lon, PLACE.lat, 0.0062, 0, 25) : over(PLACE.lon, PLACE.lat, 0.0042, 20, 35)
  const tilt = p ? over(113, -3.5, 1.15, 0, 42) : over(114, -4, 0.8, 0, 50)
  const turn = p ? over(115, -3.5, 1.1, 16, 46) : over(117, -4, 0.78, 18, 54)
  const far = p ? over(118, -14, 5) : over(121, -24, 2.9)
  return [
    [0, hero], [S.day - 0.05, land], [S.count - 1, drift], [S.modis - 0.75, drift], [S.modis - 0.05, near], [S.scale - 0.85, { ...near, bearing: near.bearing - 6 }],
    [S.scale - 0.1, tilt], [S.years, turn], [S.terra - 0.45, turn], [S.terra - 0.449, far], [S.open + 0.5, { ...far, lon: far.lon + 6 }],
  ]
}
const paths = new Map<string, ReturnType<typeof flight>>()
function poseAt(s: number, portrait: boolean): Pose {
  const list = stops(portrait)
  if (s <= list[0][0]) return list[0][1]
  for (let i = 1; i < list.length; i++) {
    const [a, from] = list[i - 1], [b, to] = list[i]
    if (s > b) continue
    const key = `${portrait}|${i}`, path = paths.get(key) ?? flight(from, to)
    paths.set(key, path)
    return path.at((s - a) / (b - a))
  }
  return list[list.length - 1][1]
}

/** Terra seen from the side, turning slowly; the text stands left of it, above it on upright screens. */
const terra = (s: number, portrait: boolean): CraftShot => ({ platform: 'Terra', yaw: -146 + 16 * clamp01((s - START.terra + 0.5) / 2), pitch: 27, dist: portrait ? 3.7 : 1.95, size: 0.02 })
const TERRA_MINUTE = 108 // 01:48 UTC, on its way over Sumatra in the morning light

export function direct(s: number, portrait: boolean, clock: (share: number) => number): Frame {
  const S = START, end = S.count - 1, shot = s >= S.terra - 0.45 && s < S.open - 0.5
  const minute = s < 0.12 ? DAWN
    : s < S.day ? DAWN * (1 - smooth((s - 0.12) / (S.day - 0.12)))
      : s < end ? clock((s - S.day) / (end - S.day))
        : shot ? TERRA_MINUTE : s >= S.open - 0.5 ? 300 : null
  return {
    pose: poseAt(s, portrait), shot: shot ? terra(s, portrait) : null, minute,
    // two dips to black hide the changes between the ground and the spacecraft
    exposure: track([[S.scale + 0.9, 1], [S.years - 0.1, 0.2], [S.terra - 0.8, 0.2], [S.terra - 0.46, 0], [S.terra - 0.1, 1], [S.open - 0.85, 1], [S.open - 0.51, 0], [S.open - 0.05, 1]], s),
    haze: track([[S.modis - 0.6, 0.5], [S.modis - 0.1, 0.04], [S.scale - 0.8, 0.04], [S.scale - 0.2, 0.5]], s),
    fireSize: track([[0, 0.72], [S.day, 1]], s),
    craftPx: s > S.day - 0.2 && s < S.count - 0.6 ? 84 : 0,
    lines: track([[0.3, 0], [S.day - 0.2, 0.8], [S.modis - 0.7, 0.8], [S.modis - 0.3, 0], [S.scale - 0.6, 0], [S.scale - 0.2, 0.7]], s),
    places: (s > S.day - 0.25 && s < S.modis - 0.3) || (s > S.scale - 0.4 && s < S.scale + 1),
  }
}

const DIM: Scene = { ...STORY_SCENE, light: 'dim' }
const SENSORS: Scene = { ...DIM, colourBy: 'sensor' }
const MODIS_ONLY: Scene = { ...SENSORS, filter: { ...STORY_SCENE.filter, platforms: ['Terra', 'Aqua'] } }
const HARMONIZED: Scene = { ...DIM, layer: 'harmonized' }

/** The parts of the scene that switch instead of moving. Always the same objects, so an unchanged scene costs nothing. */
export function sceneAt(s: number): Scene {
  const S = START
  if (s < S.count - 0.75) return STORY_SCENE
  if (s < S.modis - 0.55) return DIM
  if (s < S.viirs - 0.45) return MODIS_ONLY
  if (s < S.scale - 0.6) return SENSORS
  if (s < S.terra - 0.5) return HARMONIZED
  return STORY_SCENE
}
