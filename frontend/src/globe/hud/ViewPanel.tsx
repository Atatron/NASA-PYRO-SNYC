// How the globe draws: layer, colour, picture and light, each with its legend.
import { Seg } from '../../components/ui'
import { SENSOR_DARK, SENSOR_NAME } from '../../stage/colours'
import { PLATFORMS } from '../../record/orbit'
import { PICTURES, covers } from '../../stage/sources'
import { useApp, type AppState } from '../../state'
import { fmtNum } from '../../util'
import { useGlobe } from '../store'

const HEAT = 'linear-gradient(90deg,#c63f1b 0%,#ff6f28 34%,#ffa94e 62%,#ffd99a 82%,#fff3dc 100%)' // stops of HEAT_GLSL in stage/fires.ts
const mw = (v: number) => (Math.log(v) / Math.log(600)) * 100 // place of a radiative power on the heat scale (1 to 600 MW, logarithmic)

export function Legend() {
  const { mapLayer, colourBy } = useApp(), c = useGlobe((s) => s.columns)
  if (mapLayer !== 'points') {
    return (
      <div data-testid="map-legend">
        <div className="mb-1 text-xs text-muted">{c ? `${c.name} per ${c.size}° cell` : 'Counting cells'}</div>
        <div className="h-2" style={{ background: HEAT }} />
        <div className="num mt-1 flex justify-between text-xs"><span>0</span><span>{c ? fmtNum(c.max / 4, c.max < 40 ? 1 : 0) : ''}</span><span>{c ? fmtNum(c.max, c.max < 40 ? 1 : 0) : ''}</span></div>
        {mapLayer === 'harmonized' && <p className="mt-1.5 text-xs leading-snug text-muted" data-testid="harm-status">Cells share the area's daily coefficients; single cells are not validated.</p>}
      </div>
    )
  }
  if (colourBy === 'sensor') {
    return (
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs" data-testid="map-legend">
        {PLATFORMS.map((p) => <li key={p} className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5" style={{ background: SENSOR_DARK[p] }} />{SENSOR_NAME[p]}</li>)}
      </ul>
    )
  }
  return (
    <div data-testid="map-legend">
      <div className="mb-1 text-xs text-muted">Radiative power per detection, MW</div>
      <div className="h-2" style={{ background: HEAT }} />
      <div className="num relative mt-1 h-4 text-xs"><span className="absolute left-0">1</span>{[10, 100].map((v) => <span key={v} className="absolute -translate-x-1/2" style={{ left: `${mw(v)}%` }}>{v}</span>)}<span className="absolute right-0">600+</span></div>
    </div>
  )
}

const LAYERS: { value: AppState['mapLayer']; label: string; title: string }[] = [
  { value: 'points', label: 'Fires', title: 'Every detection at the size of its pixel' },
  { value: 'cells', label: 'Density', title: 'Detections of one satellite per grid cell' },
  { value: 'harmonized', label: 'Harmonized', title: 'All satellites on the scale of MODIS on Aqua, per grid cell' },
]

export function ViewPanel() {
  const s = useApp(), picture = useGlobe((x) => x.picture), img = useGlobe((x) => x.imagery)
  const row = 'grid grid-cols-[3.75rem_minmax(0,1fr)] items-center gap-2'
  return (
    <div className="space-y-3">
      <div className="[&_.seg]:grid [&_.seg]:grid-cols-[auto_auto_auto] [&_button]:px-1.5"><Seg label="Layer" value={s.mapLayer} onChange={(mapLayer) => s.set({ mapLayer, selectedCell: null })} options={LAYERS} /></div>
      <Legend />
      <div className="space-y-2 border-t border-white/15 pt-3 text-[13px]">
        {s.mapLayer === 'points' && <label className={row}><span className="text-muted">Colour</span>
          <select className="field w-full" value={s.colourBy} onChange={(e) => s.set({ colourBy: e.target.value as AppState['colourBy'] })} data-testid="colour-by"><option value="energy">Fire power</option><option value="sensor">Satellite</option></select></label>}
        {s.mapLayer === 'cells' && <label className={row}><span className="text-muted">Satellite</span>
          <select className="field w-full" value={s.series} onChange={(e) => s.set({ series: e.target.value })} data-testid="density-series"><option value="FUSED">Most detections</option><option value="MODIS">MODIS, both</option><option value="VIIRS_SNPP">Suomi NPP</option><option value="VIIRS_N20">NOAA-20</option><option value="VIIRS_N21">NOAA-21</option></select></label>}
        <label className={row}><span className="text-muted">Picture</span>
          <select className="field w-full" value={s.picture} onChange={(e) => s.set({ picture: e.target.value })} data-testid="picture">
            <option value="auto">Best of the day</option>{PICTURES.map((p) => <option key={p.id} value={p.id} disabled={!covers(p, s.date)}>{p.name}{covers(p, s.date) ? '' : ' (none that day)'}</option>)}<option value="none">Without clouds</option>
          </select></label>
        <label className={row}><span className="text-muted">Light</span>
          <select className="field w-full" value={s.light} onChange={(e) => s.set({ light: e.target.value as AppState['light'] })} data-testid="light"><option value="sun">Real sun</option><option value="day">Full daylight</option><option value="dim">Dimmed</option></select></label>
        <p className="text-xs leading-snug text-muted" data-testid="imagery-label" aria-live="polite">{picture ? `${picture.name}, ${picture.date}. ` : 'Undated, cloud-free base map. '}{picture && img.missing > 0 && img.missing >= img.wanted ? 'NASA has no closer picture for this day.' : img.wanted > img.ready + img.missing ? 'Loading a sharper picture.' : ''}</p>
      </div>
    </div>
  )
}
