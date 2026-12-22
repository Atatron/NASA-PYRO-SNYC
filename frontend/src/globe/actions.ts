// What the controls and the pointer do to the globe and the flat map.
import { circleId, circleKm, useApp } from '../state'
import { addDays } from '../util'
import type { FireHit } from '../stage/pick'
import type { Pose } from '../stage/camera'
import type { Stage } from '../stage/engine'
import { cellAt, shown } from './columns'
import { current } from './current'
import { useGlobe } from './store'
import { distOf, type Surface } from './surface'

/** Starts or stops the clock. From the whole day or its end, a run begins at 00:00 UTC. */
export function togglePlay(stage: Stage): void {
  if (stage.isPlaying) { stage.setMinute(stage.time, false); keepMinute(stage.time); return }
  const t = stage.time
  stage.setMinute(t === null || t >= 1439 ? 0 : t, true)
}
export function showMinute(stage: Stage, m: number | null): void { stage.setMinute(m, false); keepMinute(m) }
export const keepMinute = (m: number | null) => useApp.getState().set({ minute: m === null || m >= 1440 ? null : Math.round(m) })

export const spellPose = (p: Pose): string => [p.lon.toFixed(3), p.lat.toFixed(3), p.dist.toFixed(5), p.bearing.toFixed(1), p.pitch.toFixed(1)].join()

export function selectFire(stage: Surface | null, hit: FireHit | null): void { stage?.setMarker(hit); useGlobe.getState().set({ hit }) }

/** Radius for a circle that fills a useful part of the screen at this distance. */
export const radiusFor = (dist: number): number => { const km = dist * 900; return km < 5 ? 5 : km > 400 ? 400 : Math.round(km / 5) * 5 }

/** From now on a click sets the centre of a circle. */
export function startCircle(): void {
  const s = useApp.getState()
  useGlobe.getState().set({ radius: circleKm(s.aoi) ?? radiusFor(useGlobe.getState().reach) })
  s.set({ analyzeMode: 'click', lastRegionAoi: s.aoi.startsWith('circle:') ? s.lastRegionAoi : s.aoi })
}

/** Shows what lies under the pointer and returns the cursor that fits it; '' where there is nothing. */
export function pointAt(hit: FireHit | null, x: number, y: number, ground: [number, number] | null): string {
  const s = useApp.getState(), g = useGlobe.getState(), cell = s.page === 'explore' && s.mapLayer !== 'points' && ground ? cellAt(ground) : undefined
  if (hit || cell) g.set({ hover: { x, y, hit, cell: cell ? { cell: cell.cell, size: shown.size } : null } })
  else if (g.hover) g.set({ hover: null })
  return s.analyzeMode === 'click' ? 'crosshair' : hit || cell ? 'pointer' : ''
}

export function clickGround(stage: Surface | null, hit: FireHit | null, ground: [number, number] | null): void {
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

/** A square of `size` degrees around a place, as a closed ring. */
export const squareAt = (lon: number, lat: number, size: number): number[] => {
  const [w, e, s, n] = [lon - size / 2, lon + size / 2, lat - size / 2, lat + size / 2]
  return [w, s, e, s, e, n, w, n, w, s]
}

/** Opens the globe above a square of `size` degrees, high enough to see about `km` kilometres around it, and marks the square. */
export function visitPlace(lon: number, lat: number, size: number, km: number): void {
  useGlobe.getState().set({ spot: squareAt(lon, lat, size) })
  const pose: Pose = { lon, lat, dist: distOf(km), bearing: 0, pitch: 0 }
  useApp.getState().set({ page: 'explore', surface: 'globe', camera: spellPose(pose) }) // a globe that is not on screen goes there when it is
  current.surface?.visit(pose)
}

/** Date of a detection: the window ends on the chosen day. */
export function dateOfHit(hit: FireHit, date: string, last: number): string { return addDays(date, hit.day - last) }
