// What the chosen series is, and for the harmonized one whether it passed its tests in this area. Shown on every page that uses it.
import { useApi } from '../api'
import type { FusionSeries, FusionStatus } from '../fusion'
import { useFilterQS } from '../hooks'
import { useApp } from '../state'
import type { RecordSeries } from '../record/usePacked'

const KIND: Record<string, string> = {
  MODIS: 'Detections of MODIS on Terra and Aqua, 1 km pixels. Before 4 July 2002 only Terra was in orbit.',
  VIIRS_SNPP: 'Detections of VIIRS on Suomi NPP, 375 m pixels.', VIIRS_N20: 'Detections of VIIRS on NOAA-20, 375 m pixels.', VIIRS_N21: 'Detections of VIIRS on NOAA-21, 375 m pixels.',
  UNION: 'Grid cells in which at least one of the chosen satellites saw fire. Detections of different sensors are never added together.',
}
export const STATUS_SAYS: Record<FusionStatus, string> = {
  passes: 'It passed the project’s tests for this area.', not_validated: 'Experimental here: it did not pass the project’s tests for this area.', insufficient: 'There is too little data in this area to test it.',
}

/** Validation status of the harmonized series: from the packed record, or from the server for own areas and filters. */
export function useStatus(series: string, rec: Pick<RecordSeries, 'packed' | 'manifest'>): { status: FusionStatus | null; source: string | null } {
  const s = useApp(), qs = useFilterQS(), region = s.aoi.slice(7), info = rec.packed ? rec.manifest?.daily[region] : undefined
  const q = useApi<FusionSeries>(series === 'FUSED' && !rec.packed && rec.manifest !== undefined && s.dataRange ? `/api/fusion/series?${qs}&agg=year` : null)
  if (series !== 'FUSED') return { status: null, source: null }
  if (info) return { status: info.status as FusionStatus, source: info.source.aoi === s.aoi ? null : info.source.label }
  return { status: q.data?.validation_status ?? null, source: q.data && q.data.coefficient_source.aoi !== s.aoi ? q.data.coefficient_source.label : null }
}

export function SeriesNote({ series, rec }: { series: string; rec: Pick<RecordSeries, 'packed' | 'manifest'> }) {
  const set = useApp((s) => s.set), { status, source } = useStatus(series, rec)
  if (series !== 'FUSED') return <>{KIND[series]}</>
  return (
    <span data-testid="fusion-banner">
      Harmonized: the count of every eligible satellite, put on the scale of MODIS on Aqua and averaged.{' '}
      {status && <span data-testid="fusion-banner-status" data-status={status} className={status === 'passes' ? 'text-ink' : 'text-[var(--c-warn-ink)]'}>{STATUS_SAYS[status]}</span>}{source && ` Coefficients: ${source}.`}{' '}
      <button type="button" className="link text-ink" onClick={() => set({ page: 'harmonization' })}>How it was tested</button>
    </span>
  )
}
