// What the controls and the pointer do to the globe.
import { EARTH_KM } from '../record/geo'
import { circleId, useApp } from '../state'
import { addDays } from '../util'
import type { FireHit } from '../stage/pick'
import type { Pose } from '../stage/camera'
import type { Stage } from '../stage/engine'
import { cellAt, shown } from './columns'
import { useGlobe } from './store'

/** Starts or stops the clock. From the whole day or its end, a run begins at 00:00 UTC. */
export function togglePlay(stage: Stage): void {
  if (stage.isPlaying) { stage.setMinute(stage.time, false); keepMinute(stage.time); return }
  const t = stage.time
  stage.setMinute(t === null || t >= 1439 ? 0 : t, true)
}
export function showMinute(stage: Stage, m: number | null): void { stage.setMinute(m, false); keepMinute(m) }
export const keepMinute = (m: number | null) => useApp.getState().set({ minute: m === null || m >= 1440 ? null : Math.round(m) })

export const spellPose = (p: Pose): string => [p.lon.toFixed(3), p.lat.toFixed(3), p.dist.toFixed(5), p.bearing.toFixed(1), p.pitch.toFixed(1)].join()

export function selectFire(stage: Stage | null, hit: FireHit | null): void { stage?.setMarker(hit); useGlobe.getState().set({ hit }) }

/** Radius for a circle that fills a useful part of the screen at this distance. */
export const radiusFor = (dist: number): number => { const km = dist * 900; return km < 5 ? 5 : km > 400 ? 400 : Math.round(km / 5) * 5 }

export function clickGlobe(stage: Stage | null, hit: FireHit | null, ground: [number, number] | null): void {
  const s = useApp.getState()
  if (s.analyzeMode === 'click') {
    if (!ground) return
    s.set({ aoi: circleId(ground[1], ground[0], useGlobe.getState().radius), clickAt: `${ground[1].toFixed(4)},${ground[0].toFixed(4)}`, lastRegionAoi: s.aoi.startsWith('circle:') ? s.lastRegionAoi : s.aoi })
    return
  }
  if (s.mapLayer !== 'points') {
    const cell = ground && cellAt(ground)
    stage?.pickColumn(cell ? cell.index : -1)
    s.set({ selectedCell: cell ? { ci: cell.cell.ci, cj: cell.cell.cj } : null })
    useGlobe.getState().set({ cell: cell ? { cell: cell.cell, size: shown.size } : null })
    return
  }
  selectFire(stage, hit)
}

/** Opens the globe above a place, high enough to see about `km` kilometres of it. */
export function visitPlace(lon: number, lat: number, km: number): void {
  const pose: Pose = { lon, lat, dist: (km * 1.6) / EARTH_KM, bearing: 0, pitch: 0 }
  useGlobe.getState().set({ goal: pose })
  useApp.getState().set({ page: 'explore', surface: 'globe', camera: spellPose(pose) })
}

/** Date of a detection: the window ends on the chosen day. */
export function dateOfHit(hit: FireHit, date: string, last: number): string { return addDays(date, hit.day - last) }
