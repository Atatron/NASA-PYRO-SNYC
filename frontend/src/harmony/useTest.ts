// The test of the harmonized scale for the area on screen: packed for every region of the record, from the server for anything else.
import { useEffect, useMemo, useState } from 'react'
import { useApi } from '../api'
import type { AreaTest, FusionRegions, FusionReport, LeftOut } from '../fusion'
import { loadTest } from '../record/client'
import { usePacked } from '../record/usePacked'
import { filterParams, isDefaultFilter, useApp } from '../state'

export function useTest(): { data: AreaTest | null; error: string | null } {
  const app = useApp(), manifest = usePacked(), region = app.aoi.startsWith('region:') ? app.aoi.slice(7) : ''
  const usable = !!manifest && region in manifest.daily && isDefaultFilter(app)
  const [got, setGot] = useState<{ region: string; data: AreaTest | null; error: string | null }>({ region: '', data: null, error: null })
  useEffect(() => {
    if (!usable) return
    let stale = false
    loadTest(region).then((data) => { if (!stale) setGot({ region, data, error: null }) }, (e: Error) => { if (!stale) setGot({ region, data: null, error: e.message }) })
    return () => { stale = true }
  }, [usable, region])
  const q = manifest !== undefined && !usable && app.dataRange ? filterParams(app).toString() : null
  // one after the other: the days and the cells are worked out from the model of the first answer
  const report = useApi<FusionReport>(q && `/api/fusion?${q}`), then = report.data ? q : null
  const left = useApi<LeftOut>(then && `/api/fusion/left-out?${then}`), regions = useApi<FusionRegions>(then && `/api/fusion/regions?${then}&grid_deg=1&min_days=20`)
  return useMemo(() => {
    if (usable) return got.region === region ? { data: got.data, error: got.error } : { data: null, error: null }
    const error = report.error ?? left.error ?? regions.error
    return { data: report.data && left.data && regions.data ? { report: report.data, left_out: left.data, regions: regions.data } : null, error }
  }, [usable, got, region, report.data, report.error, left.data, left.error, regions.data, regions.error])
}
