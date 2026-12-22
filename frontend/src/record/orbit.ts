// Satellite geometry for one overpass: where the spacecraft was, what its scan line covered and how large a pixel was there.
// Each overpass is stored as the time and longitude of its equator crossing (fitted to NASA granule footprints, see
// backend/pyrosync/passes.py). The orbit is treated as circular with nominal inclination, period and altitude.
import { EARTH_KM, RAD, add, clamp, cross, dot, normalize, scale, type Vec3 } from './geo'

export const PLATFORMS = ['Terra', 'Aqua', 'SNPP', 'N20', 'N21'] as const
export type Platform = (typeof PLATFORMS)[number]
export type Instrument = 'MODIS' | 'VIIRS'

export interface Orbit {
  inclination: number // degrees
  period: number // minutes
  altitude: number // km
  scanEdge: number // degrees from nadir at the end of the scan
  instrument: Instrument
}

const viirs: Orbit = { inclination: 98.7, period: 101.5, altitude: 829, scanEdge: 56.28, instrument: 'VIIRS' }
export const ORBITS: Record<Platform, Orbit> = {
  Terra: { inclination: 98.2, period: 98.88, altitude: 705, scanEdge: 55, instrument: 'MODIS' },
  Aqua: { inclination: 98.2, period: 98.88, altitude: 705, scanEdge: 55, instrument: 'MODIS' },
  SNPP: viirs,
  N20: viirs,
  N21: viirs,
}

/** Equator crossing: `t` in minutes from 00:00 UTC of the day in question (may lie outside 0..1440). */
export interface Pass { t: number; lon: number; ascending: boolean }

const SPIN = 0.25 // Earth rotation relative to a sun-synchronous orbit (whose plane turns with the sun), degrees per minute

export interface CraftFrame {
  down: Vec3 // unit vector from the Earth's centre to the ground point below the spacecraft (nadir itself is the opposite direction)
  ahead: Vec3 // direction of flight
  side: Vec3 // orbit normal (left of the direction of flight)
}

/** Orbit frame `t` minutes after 00:00 UTC, expressed in the Earth-fixed frame of that moment. */
export function craftFrame(pass: Pass, orbit: Orbit, t: number): CraftFrame {
  const v = ((t - pass.t) / orbit.period) * 2 * Math.PI
  const node = (pass.lon - SPIN * (t - pass.t)) * RAD
  const inc = orbit.inclination * RAD
  const n: Vec3 = [Math.cos(node), Math.sin(node), 0]
  const m: Vec3 = [-Math.sin(node) * Math.cos(inc), Math.cos(node) * Math.cos(inc), pass.ascending ? Math.sin(inc) : -Math.sin(inc)]
  const down = add(scale(n, Math.cos(v)), scale(m, Math.sin(v)))
  const ahead = add(scale(n, -Math.sin(v)), scale(m, Math.cos(v)))
  return { down, ahead, side: cross(down, ahead) }
}

/** Earth-central half angle of the swath, in radians. */
export function swathHalfAngle(orbit: Orbit): number {
  const s = orbit.scanEdge * RAD
  return Math.asin(((EARTH_KM + orbit.altitude) / EARTH_KM) * Math.sin(s)) - s
}

export interface Sighting {
  t: number // minutes from 00:00 UTC when the scan line crossed the point
  offset: number // signed Earth-central angle from the ground track, radians (positive: left of the direction of flight)
}

/** When the scan line of this overpass crossed ground point `g`. Converges in three steps because the orbit is nearly linear here. */
export function sighting(pass: Pass, orbit: Orbit, g: Vec3, start: number): Sighting {
  let t = start
  for (let i = 0; i < 4; i++) {
    const f = craftFrame(pass, orbit, t)
    t += (Math.atan2(dot(g, f.ahead), dot(g, f.down)) / (2 * Math.PI)) * orbit.period
  }
  const f = craftFrame(pass, orbit, t)
  return { t, offset: Math.asin(clamp(dot(g, f.side), -1, 1)) }
}

/** View angle at the spacecraft (degrees from nadir) for a point at Earth-central angle `offset` from the ground track. */
export function scanAngle(orbit: Orbit, offset: number): number {
  const c = Math.abs(offset)
  return Math.atan2(Math.sin(c), 1 + orbit.altitude / EARTH_KM - Math.cos(c)) / RAD
}

/**
 * Ground size of one pixel in km, along the scan and along the track. Growth with scan angle follows the standard
 * geometry (Ichoku & Kaufman 2005); VIIRS adds its on-board aggregation of 3, 2 or 1 samples per pixel.
 */
export function pixelSize(orbit: Orbit, angleDeg: number): { scan: number; track: number } {
  const angle = Math.min(Math.abs(angleDeg), orbit.scanEdge)
  const a = angle * RAD, R = EARTH_KM, r = R + orbit.altitude
  const root = Math.sqrt((R / r) ** 2 - Math.sin(a) ** 2)
  const alongScan = R * (Math.cos(a) / root - 1), alongTrack = r * (Math.cos(a) - root)
  if (orbit.instrument === 'MODIS') return { scan: alongScan / orbit.altitude, track: alongTrack / orbit.altitude }
  const samples = angle < 31.72 ? 3 : angle < 44.86 ? 2 : 1
  return { scan: (alongScan * samples * 0.129) / orbit.altitude, track: (alongTrack * 0.371) / orbit.altitude }
}

/** The overpass closest in time to minute `t` (its equator crossing lies within half an orbit of any sighting near Indonesia). */
export function nearestPass(passes: readonly Pass[], t: number): Pass | null {
  let best: Pass | null = null
  for (const p of passes) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p
  return best
}

const mix3 = (a: Vec3, b: Vec3, w: number): Vec3 => normalize(add(scale(a, 1 - w), scale(b, w)))

/**
 * Orbit frame at any minute of the day from the overpasses around it. Between two overpasses the spacecraft is carried
 * forward from the first and back from the second; the two agree within a few degrees and are blended into one path.
 */
export function craftAt(passes: readonly Pass[], orbit: Orbit, t: number): CraftFrame | null {
  let before: Pass | null = null, after: Pass | null = null
  for (const p of passes) {
    if (p.t <= t && (!before || p.t > before.t)) before = p
    if (p.t > t && (!after || p.t < after.t)) after = p
  }
  if (!before || !after) { const only = before ?? after; return only && craftFrame(only, orbit, t) }
  const w = (t - before.t) / (after.t - before.t), k = w * w * (3 - 2 * w)
  const a = craftFrame(before, orbit, t), b = craftFrame(after, orbit, t)
  const down = mix3(a.down, b.down, k), side = mix3(a.side, b.side, k)
  return { down, ahead: normalize(cross(side, down)), side }
}
