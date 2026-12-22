// Decides whether the packed record may answer for the server, and serves whole daily series from either of them.
import { useEffect, useMemo, useState } from 'react'
import { useApi, type Daily, type SeriesDaily } from '../api'
import { useInventory } from '../hooks'
import { filterParams, isDefaultFilter, useApp, type Metric } from '../state'
import type { ISODate } from '../util'
import { loadDaily, loadManifest } from './client'
import type { Manifest } from './format'
import { SERIES_PLATFORMS, dailySeries } from './series'

/** `undefined`: not known yet. `null`: the server holds other data than the packs, so only the server may answer. */
export function usePacked(fixed = false): Manifest | null | undefined {
  const inv = useInventory().data
  const [packed, setPacked] = useState<Manifest | null | undefined>(undefined)
  useEffect(() => { let on = true; loadManifest().then((m) => on && setPacked(m), () => on && setPacked(null)); return () => { on = false } }, [])
  if (!packed) return packed
  return fixed || !inv || (inv.dataset_revision === packed.dataset_revision && inv.observations_total === packed.detections && inv.date_range?.join() === `${packed.start},${packed.end}`) ? packed : null
}

export interface RecordSeries { start: ISODate; values: Float32Array | null; packed: boolean; error: string | null; manifest: Manifest | null }

const unknown = (status: string) => status === 'unknown' || status === 'outside_range' || status === 'sensor_unavailable'
export const valuesOf = (s: SeriesDaily, metric: Metric): Float32Array => Float32Array.from(s.status, (st, i) => (unknown(st) ? NaN : (s[metric] as (number | null)[])[i] ?? 0))

/** One value per day of the whole archive for the chosen area. Packed when area, filters and series allow it: then it needs no server. */
export function useRecord(series: string, metric: Metric = 'detections'): RecordSeries {
  const app = useApp(), manifest = usePacked(), region = app.aoi.startsWith('region:') ? app.aoi.slice(7) : ''
  const ready = manifest !== undefined, usable = !!manifest && region in manifest.daily && metric === 'detections' && (series === 'FUSED' || series in SERIES_PLATFORMS) && isDefaultFilter(app) && allOf(series, app.platforms)
  const key = `${region}|${series}`, [got, setGot] = useState<{ key: string; values: Float32Array | null; error: string | null }>({ key: '', values: null, error: null })
  useEffect(() => {
    if (!usable || !manifest) return
    let stale = false
    loadDaily(region).then((d) => { if (!stale) setGot({ key, values: dailySeries(d, manifest.platforms, series), error: null }) }, (e: Error) => { if (!stale) setGot({ key, values: null, error: e.message }) })
    return () => { stale = true }
  }, [usable, manifest, region, series, key])
  const [from, to] = app.dataRange ?? ['', ''], q = from ? filterParams({ ...app, start: from, end: to }) : null
  const api = useApi<Daily>(ready && !usable && q && app.platforms.length ? `/api/daily?${q}${series === 'FUSED' ? '&fused=true' : ''}` : null)
  return useMemo(() => {
    if (!ready || (usable && got.key !== key)) return { start: manifest?.start ?? '2000-11-01', values: null, packed: usable, error: null, manifest: manifest ?? null }
    if (usable) return { start: manifest!.start, values: got.values, packed: true, error: got.error, manifest: manifest! }
    const s = api.data?.series[series]
    return { start: api.data?.dates[0] ?? from, values: s ? valuesOf(s, metric) : null, packed: false, error: api.error ?? (api.data && !s ? 'This series is not part of the chosen satellites.' : null), manifest: manifest ?? null }
  }, [ready, usable, got, key, manifest, api.data, api.error, series, metric, from])
}

/** The packed series hold every satellite of a series; with one of them switched off the server has to count again. */
function allOf(series: string, chosen: string[]): boolean {
  const need = series === 'FUSED' ? ['Aqua', 'SNPP', 'N20', 'N21'] : SERIES_PLATFORMS[series] ?? []
  return need.every((p) => chosen.includes(p))
}
