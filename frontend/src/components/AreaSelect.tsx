import type { Region } from '../api'
import { useApp } from '../state'

/** The area options as they appear in every area menu: the archive, islands, provinces, and the visitor's own area. */
export function AreaOptions({ regions }: { regions: Pick<Region, 'id' | 'name' | 'kind'>[] }) {
  const aoi = useApp((s) => s.aoi), provinces = regions.filter((r) => r.kind === 'province')
  return (
    <>
      <option value="none">Everything in the archive</option>
      <optgroup label="Country and islands">{regions.filter((r) => r.kind !== 'province').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
      <optgroup label={`Provinces (${provinces.length})`}>{provinces.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
      {aoi.startsWith('custom:') && <option value={aoi}>Your own area</option>}
      {aoi.startsWith('circle:') && <option value={aoi}>Circle of {aoi.split(',')[2]} km</option>}
    </>
  )
}

export function chooseArea(aoi: string): void {
  useApp.getState().set(aoi.startsWith('circle:') ? { aoi } : { aoi, analyzeMode: 'region', clickAt: '', lastRegionAoi: aoi })
}

export function AoiSelect({ regions, id = 'aoi-select' }: { regions: Region[]; id?: string }) {
  const aoi = useApp((s) => s.aoi)
  return (
    <select id={id} className="field w-auto max-w-[220px]" value={aoi} aria-label="Area of interest" onChange={(e) => chooseArea(e.target.value)}>
      <AreaOptions regions={regions} />
    </select>
  )
}
