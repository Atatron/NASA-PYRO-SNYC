import { useEffect, useRef } from 'react'
import type { Inventory } from '../api'
import { useFrame } from '../hooks'
import { useApp } from '../state'
import { PLATFORM_LABEL, cls } from '../util'
import { Info, Warnings } from './ui'

/** Number of filters that differ from the default preset, for the badge on the button. */
export function changedFilters(s: { modisMinConf: number; viirsConf: string[]; types: string[]; daynight: string[]; gridMode: string }): number {
  return [s.modisMinConf !== 30, [...s.viirsConf].sort().join() !== 'high,nominal', [...s.types].sort().join() !== '0,unknown', s.daynight.length !== 2, s.gridMode === 'manual'].filter(Boolean).length
}

/** `className` places the panel next to its button. */
export function FilterPanel({ inventory, onClose, className = 'absolute right-0 top-11' }: { inventory?: Inventory | null; onClose: () => void; className?: string }) {
  const s = useApp()
  const avail = inventory?.available_platforms ?? []
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('input,button')?.focus() }, [])
  return (
    <div ref={ref} role="dialog" aria-label="Filters" onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className={cls(className, 'z-[1300] max-h-[calc(100dvh-5rem)] w-[360px] max-w-[calc(100vw-1.5rem)] space-y-4 overflow-y-auto rounded-xl border border-line bg-panel p-4 text-[13px] text-ink')}>
      <div>
        <div className="label mb-1">Sensors / platforms</div>
        {['Terra', 'Aqua', 'N20', 'N21', 'SNPP'].map((p) => {
          const has = avail.includes(p)
          return (
            <label key={p} className={cls('flex items-center gap-2 py-0.5', !has && 'text-muted')}>
              <input type="checkbox" checked={s.platforms.includes(p)} onChange={() => s.set({ platforms: toggle(s.platforms, p) })} />
              {PLATFORM_LABEL[p]} {!has && <span className="text-xs">(not in imported data)</span>}
            </label>
          )
        })}
        <p className="mt-1 text-xs text-muted">Adding satellites can increase detections even if underlying activity is unchanged.</p>
      </div>
      <div>
        <div className="label mb-1">Quality <Info>Sensor-specific filters. MODIS confidence is numeric 0–100 (FIRMS classes: low &lt;30, nominal 30–79, high ≥80). VIIRS confidence is categorical (low/nominal/high) and defined differently. The default preset (MODIS ≥30; VIIRS nominal+high) is a filter choice, not a guarantee of equivalent detection performance.</Info></div>
        <label className="flex items-center gap-2">MODIS confidence ≥
          <input type="number" min={0} max={100} className="field w-20" value={s.modisMinConf} onChange={(e) => s.set({ modisMinConf: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
        </label>
        <div className="mt-1 flex flex-wrap gap-3">VIIRS:
          {['low', 'nominal', 'high'].map((c) => (
            <label key={c} className="flex items-center gap-1"><input type="checkbox" checked={s.viirsConf.includes(c)} onChange={() => s.set({ viirsConf: toggle(s.viirsConf, c) })} />{c}</label>
          ))}
        </div>
        <button className="mt-1 text-xs link" onClick={() => s.set({ modisMinConf: 30, viirsConf: ['nominal', 'high'] })}>Reset to default preset</button>
      </div>
      <div>
        <div className="label mb-1">Detection type <Info>FIRMS type codes (MODIS/VIIRS user guides): 0 presumed vegetation fire, 1 active volcano, 2 other static land source, 3 offshore. NRT files may lack a type (shown as unknown). Excluded types are disclosed on every derived result.</Info></div>
        {[['0', 'Presumed vegetation fire (0)'], ['1', 'Active volcano (1)'], ['2', 'Other static land source (2)'], ['3', 'Offshore (3)'], ['unknown', 'Unknown / missing type (FIRMS NRT has no type column)']].map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 py-0.5"><input type="checkbox" checked={s.types.includes(v)} onChange={() => s.set({ types: toggle(s.types, v) })} />{l}</label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <div className="label mb-1">Day / night</div>
          {['D', 'N'].map((v) => <label key={v} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" checked={s.daynight.includes(v)} onChange={() => s.set({ daynight: toggle(s.daynight, v) })} />{v === 'D' ? 'Day' : 'Night'}</label>)}
        </div>
        <div>
          <div className="label mb-1">Grid <Info>WGS84 degree grid anchored at (−180°, −90°). Degree cells are not equal-area; a 0.01° cell is not 1 km². Auto changes only the map display with the zoom (3–5: 0.25°, 6–7: 0.1°, 8–10: 0.05°, 11+: 0.01°); statistics keep the analysis grid ({s.grid}°). A manual choice sets both.</Info></div>
          <select className="field" value={s.gridMode === 'auto' ? 'auto' : s.grid} onChange={(e) => { const v = e.target.value; if (v === 'auto') s.set({ gridMode: 'auto' }); else s.set({ gridMode: 'manual', grid: Number(v) }) }} aria-label="Grid size">
            <option value="auto">Auto (recommended)</option><option value={0.25}>0.25°</option><option value={0.1}>0.1°</option><option value={0.05}>0.05°</option><option value={0.01}>0.01° (exploration)</option>
          </select>
        </div>
      </div>
      <AppliedNote />
      <div className="flex justify-end"><button className="btn" onClick={onClose}>Close</button></div>
    </div>
  )
}

/** What the server actually applied to the current map frame (filter disclosure and data warnings). */
function AppliedNote() {
  const f = useFrame().data
  if (!f) return null
  const d = f.filter_disclosure
  return (
    <div className="border-t border-line pt-3" data-testid="filters-applied">
      <div className="label mb-1">Applied to the current results</div>
      <ul className="space-y-0.5 text-xs text-muted">
        <li>{String(d.modis_quality)}; {String(d.viirs_quality)}</li>
        <li>Types included: {d.types_included.join(', ')}</li>
        <li>Types excluded: {d.types_excluded.join(', ') || 'none'}</li>
        <li>Revision {f.dataset_revision} · {f.processing_version}</li>
      </ul>
      <div className="mt-2"><Warnings items={f.warnings} /></div>
    </div>
  )
}
