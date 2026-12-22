import { useEffect, useMemo, useState } from 'react'
import { useApi, type Daily, type Elevated, type Inventory, type Region } from './api'
import { useAnswer } from './record/answers'
import { loadOutlines } from './record/client'
import { filterParams, useApp, type AppState } from './state'

export function useFilterQS(): string {
  const s = useApp()
  return useMemo(() => filterParams(s).toString(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.start, s.end, s.platforms, s.modisMinConf, s.viirsConf, s.types, s.daynight, s.aoi, s.grid, s.revision])
}

export const inventoryUrl = (revision: number) => `/api/inventory?_rev=${revision}`
export function useInventory() {
  return useApi<Inventory>(inventoryUrl(useApp((s) => s.revision)))
}

/** The 41 selectable areas: from the packed record at once, from the server when that is not there. */
export function useRegions(): Region[] {
  const [packed, setPacked] = useState<Region[] | null | undefined>(undefined)
  useEffect(() => {
    loadOutlines().then((o) => setPacked(o.map((r) => ({ id: `region:${r.id}`, name: r.name, kind: r.kind, bbox: r.bbox, source: 'Natural Earth 1:10m', license: 'Public domain', note: '', simplification_tolerance_deg: 0 }))), () => setPacked(null))
  }, [])
  const server = useApi<{ regions: Region[] }>(packed === null ? '/api/regions' : null)
  return packed ?? server.data?.regions ?? []
}

export function useDaily() {
  const qs = useFilterQS()
  const ok = useApp((s) => s.platforms.length > 0)
  const fused = useApp((s) => s.series === 'FUSED')
  return useAnswer<Daily>(ok ? `/api/daily?${qs}${fused ? '&fused=true' : ''}` : null)
}

function elevatedUrl(qs: string, s: AppState): string {
  const p = new URLSearchParams(qs)
  p.set('series', s.series)
  p.set('metric', s.metric)
  p.set('mode', s.elevatedMode)
  p.set('percentile', String(s.percentile))
  if (s.threshold !== null) p.set('threshold', String(s.threshold))
  p.set('min_days', String(s.minDays))
  p.set('min_activity', String(s.minActivity))
  return `/api/elevated?${p.toString()}`
}

export function useElevated() {
  const qs = useFilterQS()
  const s = useApp()
  const valid = s.platforms.length > 0 && seriesAvailable(s)
  return useAnswer<Elevated>(valid ? elevatedUrl(qs, s) : null)
}

function seriesAvailable(s: Pick<AppState, 'series' | 'platforms'>): boolean {
  if (s.series === 'UNION' || s.series === 'FUSED') return s.platforms.length > 0
  const map: Record<string, string> = { Terra: 'MODIS', Aqua: 'MODIS', N20: 'VIIRS_N20', N21: 'VIIRS_N21', SNPP: 'VIIRS_SNPP' }
  return s.platforms.some((p) => map[p] === s.series)
}

export function useSeriesParams(extra: Record<string, string> = {}) {
  const qs = useFilterQS()
  const { series, metric } = useApp()
  const p = new URLSearchParams(qs)
  p.set('series', series)
  p.set('metric', metric)
  for (const [k, v] of Object.entries(extra)) p.set(k, v)
  return p.toString()
}
