import { describe, expect, it } from 'vitest'
import { useApp } from '../state'
import { resultFiles, viewFiles } from './downloads'

const state = useApp.getState()
const params = (href: string | null) => new URLSearchParams(href!.split('?')[1])

describe('files of a view', () => {
  it('carry the area, the days and the filters of the screen', () => {
    const s = { ...state, aoi: 'region:kalimantan', start: '2026-01-01', end: '2026-11-14', date: '2026-10-07', frameMode: 7 as const }, [daily, records, grid, area] = viewFiles(s)
    expect([params(daily.href).get('aoi'), params(daily.href).get('start'), params(daily.href).get('modis_min_conf')]).toEqual(['region:kalimantan', '2026-01-01', '30'])
    expect([params(records.href).get('window_start'), params(records.href).get('window_end')]).toEqual(['2026-10-01', '2026-10-07'])
    expect(params(grid.href).get('mode')).toBe('7')
    expect(area.href).toBe('/api/export/aoi.geojson?aoi=region%3Akalimantan')
  })
  it('offer no boundary while no area is chosen', () => expect(viewFiles({ ...state, aoi: 'none' }).find((f) => f.id === 'area')!.href).toBeNull())
  it('count places that burn again in the squares of the page, however fine the map is', () => {
    const squares = (aoi: string) => resultFiles({ ...state, aoi, grid: 0.01 }).map((f) => params(f.href).get('grid'))
    expect([squares('region:indonesia'), squares('region:prov-id-ss')]).toEqual([['0.25', '0.25', '0.25'], ['0.1', '0.1', '0.1']])
  })
  it('use the whole record for results, whatever days are on screen', () => {
    const [insights] = resultFiles({ ...state, dataRange: ['2000-11-01', '2026-11-14'], start: '2026-01-01', end: '2026-02-01' })
    expect([params(insights.href).get('start'), params(insights.href).get('end'), params(insights.href).get('series')]).toEqual(['2000-11-01', '2026-11-14', 'FUSED'])
  })
})
