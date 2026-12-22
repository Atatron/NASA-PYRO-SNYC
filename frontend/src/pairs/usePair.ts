// One comparison of two satellites: the finished one that ships with the page, or a new one from the server, which takes up to a minute.
import { useEffect, useMemo, useState } from 'react'
import { useApi } from '../api'
import type { PairTest } from '../fusion'
import { PAIR_DEFAULT, usePairSettings, type AggReport, type HErrors, type HarmonizationRun, type PairState } from '../harmonization'
import { useInventory } from '../hooks'
import { loadPair } from '../record/client'
import { usePacked } from '../record/usePacked'
import { filterParams, isDefaultFilter, useApp } from '../state'
import { clampDate, type ISODate } from '../util'
import { together } from './words'

const PLATFORMS = ['Terra', 'Aqua', 'SNPP', 'N20', 'N21']

export interface PairAnswer {
  data: PairTest | null; error: string | null; running: boolean
  stale: boolean // the settings no longer belong to the result on screen
  days: [ISODate, ISODate] | null // the days a run with these settings would use
  query: string // the request of the result on screen, for downloads and single days
  start: () => void
  retry?: () => void // asks again after a failure
}

const isDefaultPair = (h: PairState) => (Object.keys(PAIR_DEFAULT) as (keyof typeof PAIR_DEFAULT)[]).every((k) => h[k] === PAIR_DEFAULT[k])

export function usePair(): PairAnswer {
  const app = useApp(), h = usePairSettings(), manifest = usePacked(), inv = useInventory().data
  const records = useMemo(() => manifest?.records ?? Object.fromEntries(PLATFORMS.flatMap((p) => {
    const of = (inv?.products ?? []).filter((x) => x.platform === p)
    return of.length ? [[p, [of.map((x) => x.first_date).sort()[0], of.map((x) => x.last_date).sort()[of.length - 1]]]] : []
  })) as Record<string, [ISODate, ISODate]>, [manifest, inv])
  const both = together(records, h.viirs, h.modis), days: [ISODate, ISODate] | null = !both ? null : h.days === 'all' ? both : app.start > both[1] || app.end < both[0] ? null : [clampDate(app.start, ...both), clampDate(app.end, ...both)]
  const shipped = !!manifest && app.aoi === 'region:indonesia' && isDefaultFilter(app)

  const params = useMemo(() => {
    if (!days) return ''
    const p = filterParams({ ...app, start: days[0], end: days[1] })
    p.delete('platforms') // the pair names its satellites itself
    for (const [k, v] of Object.entries({ viirs_series: h.viirs, modis_platforms: h.modis, tolerance_min: h.tol, unit_grid: h.grid, metric: h.metric, unit_set: h.unitSet, test_fraction: h.testFraction })) p.set(k, String(v))
    return p.toString()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days?.[0], days?.[1], app.aoi, app.modisMinConf, app.viirsConf, app.types, app.daynight, app.grid, app.revision, h])
  const wanted = shipped && isDefaultPair(h) ? 'packed' : params, active = h.run === 'packed' || h.run === null ? (shipped ? 'packed' : null) : h.run

  const [packed, setPacked] = useState<{ data: PairTest | null; error: string | null }>({ data: null, error: null })
  useEffect(() => {
    if (active !== 'packed') return
    let on = true
    loadPair().then((data) => on && setPacked({ data, error: null }), (e: Error) => on && setPacked({ data: null, error: e.message }))
    return () => { on = false }
  }, [active])
  const q = active && active !== 'packed' ? active : null, run = useApi<HarmonizationRun>(q && `/api/harmonization?${q}`), then = run.data ? q : null // the other answers read the same run, once it is there
  const errors = useApi<HErrors>(then && run.data?.stage3.status === 'ok' ? `/api/harmonization/errors?${then}&err_grid=${h.grid === 1 ? 1 : 0.5}&min_n=20` : null), daily = useApi<AggReport>(then && `/api/harmonization/aggregate?${then}&events=true`)

  const start = () => h.set({ run: wanted })
  if (active === 'packed') return { ...packed, running: !packed.data && !packed.error, stale: wanted !== 'packed', days, query: wanted === 'packed' ? params : '', start }
  const error = run.error ?? daily.error, data = run.data && daily.data ? { run: run.data, errors: errors.data ?? null, daily: daily.data } : null
  return { data: data as PairTest | null, error, retry: run.error ? run.retry : daily.retry, running: !!q && !data && !error, stale: !!q && q !== wanted, days, query: q ?? '', start }
}
