// Density columns: detections of one satellite per grid cell, or the harmonized index per cell.
import { useEffect, useMemo, useState } from 'react'
import { getJSON } from '../api'
import type { FusionFrame } from '../fusion'
import { DEFAULT_GRID, loadDaily } from '../record/client'
import type { Manifest } from '../record/format'
import { gridCells, type Cell, type QualityFilter } from '../record/frame'
import type { Platform } from '../record/orbit'
import { SERIES_PLATFORMS } from '../record/series'
import { GRID_CHOICES, filterParams, isDefaultFilter, useApp, type AppState } from '../state'
import { SERIES_SHORT, addDays, diffDays } from '../util'
import type { Scene } from './scene'
import { current } from './current'
import { useGlobe } from './store'
import type { Surface } from './surface'

/** Cell size for a camera distance in Earth radii: about 12 to 40 pixels per cell on a laptop. */
export const gridForDistance = (dist: number): number => (dist > 0.6 ? 0.25 : dist > 0.2 ? 0.1 : dist > 0.07 ? 0.05 : 0.01)

/** The satellite whose cells are shown: the chosen series, or the one with most detections when none is chosen. */
export function densitySeries(series: string, counts: Record<Platform, number> | null): string {
  if (series in SERIES_PLATFORMS) return series
  const total = (s: string) => SERIES_PLATFORMS[s].reduce((n, p) => n + (counts?.[p] ?? 0), 0)
  return Object.keys(SERIES_PLATFORMS).reduce((best, s) => (total(s) > total(best) ? s : best), 'VIIRS_N20')
}

/** The cells on screen, for the pointer. */
export const shown: { cells: Map<string, { cell: Cell; index: number }>; size: number } = { cells: new Map(), size: 0.25 }

export const cellAt = ([lon, lat]: [number, number]) => shown.cells.get(`${Math.floor((lon + 180) / shown.size)},${Math.floor((lat + 90) / shown.size)}`)

export function useColumns(stage: Surface | null, scene: Scene, version: number): void {
  const { counts, shape } = useGlobe(), app = useApp()
  const dist = useGlobe((s) => s.reach), size = app.gridMode === 'manual' ? app.grid : gridForDistance(dist)
  const harmonized = scene.layer === 'harmonized', series = harmonized ? 'FUSED' : densitySeries(scene.series, counts?.inside ?? null)
  const fused = useFusedCells(harmonized && version > 0 && !!stage, scene, size, app)
  useEffect(() => {
    if (!stage) return
    if (scene.layer === 'points') { stage.setLayer('fires'); useGlobe.getState().set({ columns: null }); return }
    if (!current.days || !version || (harmonized && !fused)) return
    const manifest = useGlobe.getState().manifest, grid = manifest ?? DEFAULT_GRID, on = SERIES_PLATFORMS[series]?.map((p) => grid.platforms.indexOf(p)) ?? []
    const cells = fused?.cells ?? gridCells(current.days, grid, size, (p) => (on.includes(p) ? 1 : 0)).filter((c) => c.value > 0)
    const max = cells.reduce((m, c) => Math.max(m, c.value), 0), at = fused?.size ?? size
    shown.cells = new Map(cells.map((cell, index) => [`${cell.ci},${cell.cj}`, { cell, index }]))
    shown.size = at
    stage.setColumns(cells.map((c) => ({ lon: c.ci * at - 180, lat: c.cj * at - 90, value: c.value })), at, max, heightAt(dist))
    stage.setLayer('columns')
    stage.pickColumn(-1)
    useGlobe.getState().set({ hover: null, cell: null, columns: { max, size: at, name: harmonized ? 'Harmonized' : SERIES_SHORT[series], unit: harmonized ? 'on the MODIS Aqua scale' : 'detections', status: fused?.status ?? null, source: fused?.source ?? null } })
  }, [stage, scene.layer, version, series, size, fused, harmonized, dist, shape])
}
const heightAt = (dist: number) => Math.min(0.06, 0.065 * dist)

export interface Fused { cells: Cell[]; size: number; total: number | null; status: string; label: string; source: string; daysKnown: number; days: number }

/** Harmonized value of the window: from the packed daily record where it applies, else from the API. */
export function useHarmonized(scene: Pick<Scene, 'date' | 'mode' | 'aoi' | 'filter'>): { value: number | null; status: string | null; label: string | null; source: string | null; loading: boolean; error: string | null } {
  const { manifest, ready } = useGlobe(), app = useApp()
  const region = packedRegion(scene.aoi, scene.filter, manifest)
  const [state, setState] = useState<{ key: string; value: number | null; status: string | null; label: string | null; source: string | null; error: string | null } | null>(null)
  const key = [scene.date, scene.mode, scene.aoi, JSON.stringify(scene.filter), region, app.revision].join('|')
  useEffect(() => {
    if (!ready) return // not known yet whether the packed record may answer
    let stale = false
    const put = (v: { value: number | null; status: string | null; label: string | null; source: string | null; error: string | null }) => { if (!stale) setState({ key, ...v }) }
    const work = region && manifest
      ? packedTotal(manifest, region, scene).then((value) => ({ value, status: manifest.daily[region].status, label: manifest.daily[region].status_label, source: manifest.daily[region].source.label, error: null }))
      : fusionFrame(app, scene, 0.25).then((f) => ({ value: f.days_known ? f.fused_total : null, status: f.validation_status as string, label: f.validation_label, source: f.coefficient_source.label, error: null }))
    work.then(put, (e: unknown) => put({ value: null, status: null, label: null, source: null, error: (e as Error).message }))
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, manifest, ready])
  const now = state?.key === key ? state : null
  return { value: now?.value ?? null, status: now?.status ?? null, label: now?.label ?? null, source: now?.source ?? null, loading: !now, error: now?.error ?? null }
}

/** The packed fusion covers the 41 regions with the default filters and all satellites. */
function packedRegion(aoi: string, filter: QualityFilter, manifest: Manifest | null): string | null {
  const id = aoi.startsWith('region:') ? aoi.slice(7) : ''
  return manifest && id in manifest.daily && filter.platforms.length === manifest.platforms.length && isDefaultFilter(filter) ? id : null
}

async function packedTotal(m: Manifest, region: string, { date, mode }: Pick<Scene, 'date' | 'mode'>): Promise<number | null> {
  const d = await loadDaily(region), last = diffDays(m.start, date)
  const values = Array.from({ length: mode }, (_, i) => d.fused[last - i]).filter((v) => Number.isFinite(v))
  return values.length ? values.reduce((a, b) => a + b, 0) : null
}

function fusionFrame(app: AppState, scene: Pick<Scene, 'date' | 'mode' | 'aoi' | 'filter'>, size: number): Promise<FusionFrame> {
  const q = filterParams({ ...app, aoi: scene.aoi, platforms: scene.filter.platforms, start: scene.date < app.start ? scene.date : app.start, end: scene.date > app.end ? scene.date : app.end, grid: size })
  return getJSON<FusionFrame>(`/api/fusion/map?${q}&date=${scene.date}&mode=${scene.mode}`)
}

/** Weight of one detection in the harmonized index: coefficient of its satellite over the number of satellites with data that day. */
export function fusedWeights(m: Manifest, region: string, known: Uint8Array, lastDay: number, mode: number): (platform: number, day: number) => number {
  const c = m.platforms.map((p) => (p === 'Aqua' ? 1 : m.daily[region].coefficients[p] ?? 0))
  const share = Array.from({ length: mode }, (_, i) => {
    const bits = known[lastDay - mode + 1 + i] ?? 0, n = c.filter((v, p) => v > 0 && (bits >> p) & 1).length
    return n ? 1 / n : 0
  })
  return (p, day) => c[p] * share[day]
}

function useFusedCells(on: boolean, scene: Scene, size: number, app: AppState): Fused | null {
  const { manifest, ready, shape } = useGlobe(), region = packedRegion(scene.aoi, scene.filter, manifest), step = GRID_CHOICES.find((g) => g === size) ?? 0.1
  const key = useMemo(() => [on, scene.date, scene.mode, scene.aoi, JSON.stringify(scene.filter), region, step, app.revision, shape?.id].join('|'), [on, scene, region, step, app.revision, shape])
  const [state, setState] = useState<{ key: string; fused: Fused } | null>(null)
  const counts = useGlobe((s) => s.counts)
  useEffect(() => {
    if (!on || !ready || shape?.id !== scene.aoi) return
    let stale = false
    const put = (fused: Fused) => { if (!stale) setState({ key, fused }) }
    const fail = (e: unknown) => { if (!stale) useGlobe.getState().set({ error: `The harmonized layer could not be loaded: ${(e as Error).message}` }) }
    if (region && manifest) {
      loadDaily(region).then((d) => {
        if (!current.days || stale) return
        const last = diffDays(manifest.start, scene.date), info = manifest.daily[region]
        const cells = gridCells(current.days, manifest, step, fusedWeights(manifest, region, d.known, last, scene.mode)).filter((c) => c.value > 0)
        put({ cells, size: step, total: null, status: info.status, label: info.status_label, source: info.source.label, daysKnown: scene.mode, days: scene.mode })
      }).catch(fail)
    } else {
      fusionFrame(app, scene, step).then((f) => put({ cells: f.cells.map((c) => ({ ci: c.ci, cj: c.cj, value: c.value, by: DEFAULT_GRID.platforms.map((p) => c.observed[p] ?? 0) })),
        size: f.grid_size, total: f.fused_total, status: f.validation_status, label: f.validation_label, source: f.coefficient_source.label, daysKnown: f.days_known, days: f.days })).catch(fail)
    }
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, counts, ready])
  return on && state?.key === key ? state.fused : null
}

/** First day of the window, for labels. */
export const windowStart = (date: string, mode: number) => addDays(date, 1 - mode)
