import type { Region } from '../api'
import { useApp } from '../state'
import { useView } from '../workspace'

const DRAW = 'draw'

/** The area options as they appear in every area menu: the archive, islands, provinces, and the visitor's own area. */
export function AreaOptions({ regions }: { regions: Pick<Region, 'id' | 'name' | 'kind'>[] }) {
  const aoi = useApp((s) => s.aoi), provinces = regions.filter((r) => r.kind === 'province')
  return (
    <>
      <option value="none">Everything in the archive</option>
      <optgroup label="Country and islands">{regions.filter((r) => r.kind !== 'province').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
      <optgroup label={`Provinces (${provinces.length})`}>{provinces.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
      <optgroup label="Your own">
        {aoi.startsWith('custom:') && <option value={aoi}>The area that you drew or opened</option>}
        {aoi.startsWith('circle:') && <option value={aoi}>Circle of {aoi.split(',')[2]} km</option>}
        <option value={DRAW}>Draw an area or open a file</option>
      </optgroup>
    </>
  )
}

export function chooseArea(aoi: string): void {
  if (aoi === DRAW) { useView.getState().set({ ownArea: 'choose' }); useApp.getState().set({ page: 'explore', surface: 'flat' }); return }
  useApp.getState().set(aoi.startsWith('circle:') ? { aoi } : { aoi, analyzeMode: 'region', clickAt: '', lastRegionAoi: aoi })
}
