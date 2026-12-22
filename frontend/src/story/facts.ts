// Every number of the opening comes from the packed record at run time, so text and data cannot drift apart.
import { useEffect, useState } from 'react'
import { loadDaily, loadDay, loadManifest } from '../record/client'
import type { Manifest } from '../record/format'
import { platformOf } from '../record/format'
import { EARTH_KM, RAD } from '../record/geo'
import type { Instances } from '../record/frame'
import type { Platform } from '../record/orbit'
import { diffDays } from '../util'
import { OLD_DATE, PLACE, STORY_DATE } from './director'

export interface DayFacts { date: string; raw: number; fused: number; by: Record<Platform, number>; satellites: number }
export interface Facts {
  manifest: Manifest
  now: DayFacts
  old: DayFacts
  days: number
  /** Detections of all satellites per day, and the same days on the scale of MODIS on Aqua. */
  counted: Float32Array
  fused: Float32Array
  /** Detections around PLACE by MODIS and by VIIRS. */
  place: { modis: number; viirs: number }
  day: (date: string) => DayFacts
}

/** Detections within `km` of a point, with the quality limits of the opening (MODIS 30 or more, VIIRS nominal or high). */
export function countNear(d: Instances, m: Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms'>, at: { lon: number; lat: number; km: number }): { modis: number; viirs: number } {
  const [w, s] = m.box, [sx, sy] = m.steps_per_degree, out = { modis: 0, viirs: 0 }, kx = EARTH_KM * RAD * Math.cos(at.lat * RAD), ky = EARTH_KM * RAD
  for (let k = 0; k < d.n * 4; k += 4) {
    const x = (w + (d.geo[k] + 0.5) / sx - at.lon) * kx, y = (s + (d.geo[k + 1] + 0.5) / sy - at.lat) * ky
    if (x * x + y * y > at.km * at.km) continue
    const p = m.platforms[platformOf(d.obs[k + 2] & 0x7f)], modis = p === 'Terra' || p === 'Aqua'
    if (modis ? d.obs[k + 1] >= 30 : d.obs[k + 1] >= 2) out[modis ? 'modis' : 'viirs']++
  }
  return out
}

async function gather(): Promise<Facts> {
  const m = await loadManifest(), [d, detections] = await Promise.all([loadDaily('indonesia'), loadDay(STORY_DATE, 'pack', 0)])
  const counted = Float32Array.from({ length: d.days }, (_, i) => (d.known[i] ? m.platforms.reduce((n, p, k) => n + ((d.known[i] >> k) & 1 ? d.detections[p][i] : 0), 0) : NaN))
  const day = (date: string): DayFacts => {
    const i = diffDays(m.start, date), on = m.platforms.filter((_, k) => (d.known[i] >> k) & 1)
    return { date, raw: counted[i], fused: d.fused[i], by: Object.fromEntries(on.map((p) => [p, d.detections[p][i]])) as Record<Platform, number>, satellites: on.length }
  }
  return { manifest: m, now: day(STORY_DATE), old: day(OLD_DATE), days: d.days, counted, fused: d.fused, place: countNear(detections, m, PLACE), day }
}

export function useFacts(): { facts: Facts | null; error: boolean } {
  const [state, setState] = useState<{ facts: Facts | null; error: boolean }>({ facts: null, error: false })
  useEffect(() => {
    let stale = false
    gather().then((facts) => { if (!stale) setState({ facts, error: false }) }, () => { if (!stale) setState({ facts: null, error: true }) })
    return () => { stale = true }
  }, [])
  return state
}
