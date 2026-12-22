// Pushes the chosen scene (day, sensors, filters, area, picture) into the globe or the flat map and reports what came out of it.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInventory } from '../hooks'
import { DEFAULT_GRID, loadDay, loadManifest, loadOutlines, loadPasses, warmMonth } from '../record/client'
import { passesOn, platformOf } from '../record/format'
import { EMPTY, INSIDE, TIME_STEPS, applyFilters, joinDays, type Instances, type QualityFilter } from '../record/frame'
import { PLATFORMS, type Platform } from '../record/orbit'
import type { Light } from '../stage/engine'
import { pictureFor } from '../stage/catalogue'
import { useApp, type AppState, type FrameMode } from '../state'
import { addDays, parseISO } from '../util'
import { resolveArea } from './area'
import { useColumns } from './columns'
import { current } from './current'
import { useGlobe } from './store'
import type { Surface } from './surface'

export interface Scene {
  date: string
  mode: FrameMode
  filter: QualityFilter
  aoi: string
  layer: AppState['mapLayer']
  series: string
  picture: string
  light: Light
  colourBy: 'energy' | 'sensor'
}
export const BINS = 144 // ten minutes each

export const sceneOf = (s: AppState): Scene => ({ date: s.date, mode: s.frameMode, aoi: s.aoi, layer: s.mapLayer, series: s.series, picture: s.picture, light: s.light, colourBy: s.colourBy,
  filter: { platforms: s.platforms, modisMinConf: s.modisMinConf, viirsConf: s.viirsConf, types: s.types, daynight: s.daynight } })

interface Options {
  active: boolean // on screen. The globe stays alive behind other pages and must not write over what they show
  fly: boolean // the camera follows the area
  packed: boolean // always use the packed record, whatever the server holds
}

export function useScene(surface: Surface | null, scene: Scene, { active, fly, packed }: Options): void {
  const stage = active ? surface : null
  useEffect(() => {
    current.surface = stage
    return () => { if (current.surface === stage) current.surface = null }
  }, [stage])
  useSource(active, packed)
  useSky(stage, scene, packed)
  useShape(stage, scene.aoi, fly)
  useOverpasses(stage, scene.date, scene.filter.platforms)
  const version = useFires(stage, scene, active)
  useColumns(stage, scene, version)
}

/** The packed record is used unless the server says that it holds other data. */
function useSource(active: boolean, fixed: boolean) {
  const inv = useInventory().data
  const [packed, setPacked] = useState<Awaited<ReturnType<typeof loadManifest>> | null | undefined>(undefined)
  useEffect(() => { loadManifest().then(setPacked, () => setPacked(null)) }, [])
  useEffect(() => {
    if (!active || packed === undefined) return
    const same = packed !== null && (fixed || !inv || (inv.dataset_revision === packed.dataset_revision && inv.observations_total === packed.detections && inv.date_range?.join() === `${packed.start},${packed.end}`))
    useGlobe.getState().set({ manifest: same ? packed : null, source: same ? 'pack' : 'api', ready: true })
  }, [active, packed, inv, fixed])
}

/** Daily picture and light. While dates fly by, only the coarse overview follows; tiles come when the date rests. */
function useSky(stage: Surface | null, { date, picture, light, colourBy }: Scene, atOnce: boolean) {
  useEffect(() => { stage?.setLight(light) }, [stage, light])
  useEffect(() => { stage?.setColourBy(colourBy) }, [stage, colourBy])
  useEffect(() => {
    if (!stage) return
    const p = picture === 'none' ? null : pictureFor(date, picture)
    useGlobe.getState().set({ picture: p && { name: p.name, date } })
    stage.setPicture(p?.source ?? null, false)
    const t = window.setTimeout(() => stage.setPicture(p?.source ?? null, true), 320)
    return () => window.clearTimeout(t)
  }, [stage, date, picture])
  useEffect(() => { // city lights, stars and spacecraft: after the first picture, or with it when a still one bridges the wait
    if (!stage) return
    const t = window.setTimeout(() => { Promise.all([stage.loadSky(), stage.loadCraft()]).catch(() => { /* decoration: the globe works without it */ }) }, atOnce ? 0 : 500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage])
}

function useShape(stage: Surface | null, aoi: string, fly: boolean) {
  const manifest = useGlobe((s) => s.manifest), ready = useGlobe((s) => s.ready), first = useRef(true), at = useRef<string | null>(null) // area that the camera last went to
  useEffect(() => {
    if (!stage || !ready) return
    let stale = false
    Promise.all([resolveArea(aoi, manifest), loadOutlines().catch(() => [])]).then(([shape, outlines]) => {
      if (stale) return
      useGlobe.getState().set({ shape })
      const rings = (keep: (kind: string, id: string) => boolean) => outlines.filter((o) => keep(o.kind, o.id)).flatMap((o) => o.rings)
      stage.setOutlines(rings((kind) => kind === 'province'), rings((_, id) => id === 'indonesia'), aoi === 'region:indonesia' ? [] : shape.rings)
      const opening = first.current, came = at.current, asked = poseFrom(useApp.getState().camera)
      first.current = false
      at.current = fly ? aoi : null
      if (!fly) return
      // the place in the address counts, also after a visit to another page or to the flat map; a newly chosen area is shown whole
      if (asked && (came === null || came === aoi)) stage.visit(asked, opening ? 0 : undefined)
      else if (came !== aoi) stage.showBox(shape.bbox)
    }).catch((e: unknown) => { if (!stale) useGlobe.getState().set({ error: `This area cannot be shown: ${(e as Error).message}` }) })
    return () => { stale = true }
  }, [stage, aoi, manifest, ready, fly])
}

export function poseFrom(text: string) {
  const v = text.split(',').map(Number)
  return v.length === 5 && v.every(Number.isFinite) ? { lon: v[0], lat: v[1], dist: v[2], bearing: v[3], pitch: v[4] } : null
}

function useOverpasses(stage: Surface | null, date: string, platforms: string[]) {
  const key = platforms.join()
  useEffect(() => {
    if (!stage) return
    let stale = false
    stage.setDay(date)
    loadPasses().then((table) => {
      if (stale) return
      const day = Math.round((parseISO(date) - Date.UTC(table.epoch, 0, 1)) / 86400000)
      const passes = Object.fromEntries(PLATFORMS.map((p) => [p, passesOn(table, p, day)])) as ReturnType<typeof useGlobe.getState>['passes']
      stage.setPasses(passes, key.split(',') as Platform[])
      useGlobe.getState().set({ passes })
    }).catch(() => { if (!stale) useGlobe.getState().set({ passes: {} }) }) // fires still show; only the satellites are missing
    return () => { stale = true }
  }, [stage, date, key])
}

/** Loads the days of the window, then filters them. The number returned changes whenever the visible set did. */
function useFires(stage: Surface | null, { date, mode, filter, aoi }: Scene, active: boolean): number {
  const { source, ready, manifest, shape } = useGlobe()
  const revision = useApp((s) => s.revision), range = useApp((s) => s.dataRange)
  const [loaded, setLoaded] = useState<{ id: string; days: Instances } | null>(null), [version, setVersion] = useState(0)
  const [lo, hi] = manifest ? [manifest.start, manifest.end] : range ?? ['', '9999']
  const drawn = useRef<Instances | null>(null), id = [date, mode, source, revision].join(), days = loaded?.id === id ? loaded.days : null
  useEffect(() => {
    if (!ready || !active) return
    let stale = false
    const dates = Array.from({ length: mode }, (_, i) => addDays(date, i - mode + 1))
    useGlobe.getState().set({ loading: true, error: null })
    Promise.all(dates.map((d) => (d < lo || d > hi ? EMPTY : loadDay(d, source, revision)))).then(
      (list) => { if (!stale) { setLoaded((old) => (old?.id === id ? old : { id, days: list.length === 1 ? list[0] : joinDays(list) })); if (source === 'pack') warmMonth(date) } },
      () => { if (!stale) useGlobe.getState().set({ loading: false, error: 'The detections of this day could not be loaded.' }) })
    return () => { stale = true }
  }, [id, date, mode, source, ready, active, revision, lo, hi])

  const key = JSON.stringify(filter)
  const quality = useMemo(() => JSON.parse(key) as QualityFilter, [key])
  useEffect(() => {
    if (!stage || !days || !shape || shape.id !== aoi) return
    const grid = manifest ?? DEFAULT_GRID, counts = applyFilters(days, grid, quality, shape.area)
    if (drawn.current === days) stage.refreshFires()
    else { stage.setFires(days, grid); drawn.current = days }
    useGlobe.getState().set({ counts, bins: binsOf(days, grid.platforms), loading: false, hit: null })
    stage.setMarker(null)
    setVersion((v) => v + 1)
  }, [stage, days, quality, shape, manifest, aoi])
  useEffect(() => () => { drawn.current = null }, [stage])
  if (active) current.days = days
  return version
}

function binsOf(d: Instances, platforms: readonly Platform[]): Record<Platform, Uint32Array> {
  const bins = platforms.map(() => new Uint32Array(BINS))
  for (let k = 0; k < d.n * 4; k += 4) if (d.foot[k + 3] === INSIDE && d.obs[k + 3] === d.last) bins[platformOf(d.obs[k + 2] & 0x7f)][Math.floor((d.geo[k + 2] / TIME_STEPS) * BINS)]++
  return Object.fromEntries(platforms.map((p, i) => [p, bins[i]])) as Record<Platform, Uint32Array>
}
