// Every file that can be taken along, described once for the Export menu and for the page about files.
import { squareOf } from '../insights'
import { filterParams, frameWindow, type AppState } from '../state'
import { fmtDate } from '../util'

export interface Download { id: string; name: string; what: string; format: string; href: string | null }

const days = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtDate(a)} to ${fmtDate(b)}`)

/** Files of the current view: area, days, satellites and filters. `href` is null while a choice is missing. */
export function viewFiles(s: AppState): Download[] {
  const q = filterParams(s).toString(), [from, to] = frameWindow(s.date, s.frameMode)
  return [
    { id: 'daily', name: 'Counts per day', what: `${days(s.start, s.end)}, one line per day and satellite`, format: 'CSV in a ZIP', href: `/api/export/daily.zip?${q}&series=${s.series}&metric=${s.metric}` },
    { id: 'records', name: 'Single detections', what: `${days(from, to)}, every record that passes the filters`, format: 'CSV in a ZIP', href: `/api/export/observations.zip?${q}&window_start=${from}&window_end=${to}` },
    { id: 'grid', name: 'Cells with detections', what: `${days(from, to)}, squares of ${s.grid}° with their counts`, format: 'GeoJSON', href: `/api/export/grid.geojson?${q}&date=${s.date}&mode=${s.frameMode}` },
    { id: 'area', name: 'Boundary of the area', what: s.aoi === 'none' ? 'Choose an area first' : 'The outline that decides which detections count', format: 'GeoJSON', href: s.aoi === 'none' ? null : `/api/export/aoi.geojson?aoi=${encodeURIComponent(s.aoi)}` },
  ]
}

/** Results of the analysis pages, worked out over the whole record of the area. */
export function resultFiles(s: AppState): Download[] {
  const [start, end] = s.dataRange ?? [s.start, s.end], q = filterParams({ ...s, start, end, grid: squareOf(s.aoi) }).toString() // the squares of the map on the page, not those of the globe
  return [
    { id: 'insights', name: 'Seasons and critical periods', what: 'Usual course of a year, critical periods, all years and the cells that burn again', format: 'CSV and JSON in a ZIP', href: `/api/export/insights.zip?${q}&series=FUSED` },
    { id: 'places', name: 'Places that burn again', what: 'The 200 cells with fires in the most years', format: 'KML', href: `/api/export/hotspots.kml?${q}&series=FUSED&top=200` },
    { id: 'fusion', name: 'Shared scale and its test', what: 'Daily harmonized numbers, the ratios and all nine rules', format: 'CSV and JSON in a ZIP', href: `/api/export/fusion.zip?${q}` },
  ]
}
