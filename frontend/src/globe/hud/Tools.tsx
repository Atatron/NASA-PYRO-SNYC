// Filters, exports, area analysis and the way to the flat map.
import { useEffect, useRef, useState } from 'react'
import { ExportMenu } from '../../components/ExportMenu'
import { FilterPanel, changedFilters } from '../../components/FilterPanel'
import { Icon } from '../../components/ui'
import { useInventory } from '../../hooks'
import type { Stage } from '../../stage/engine'
import { circleId, circleKm, useApp } from '../../state'
import { cls } from '../../util'
import { radiusFor } from '../actions'
import { useGlobe } from '../store'

export function Tools({ stage, up = false }: { stage: Stage | null; up?: boolean }) {
  const s = useApp(), inv = useInventory().data, changed = changedFilters({ ...s, gridMode: 'auto' })
  const [open, setOpen] = useState<'filters' | 'export' | null>(null), wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: globalThis.PointerEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(null) }
    document.addEventListener('pointerdown', h)
    return () => document.removeEventListener('pointerdown', h)
  }, [])
  const circle = () => {
    if (s.analyzeMode === 'click') { s.set({ analyzeMode: 'region' }); return }
    useGlobe.getState().set({ radius: circleKm(s.aoi) ?? radiusFor(stage?.pose.dist ?? 0.95) })
    s.set({ analyzeMode: 'click', lastRegionAoi: s.aoi.startsWith('circle:') ? s.lastRegionAoi : s.aoi })
  }
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => { /* not allowed here: the globe already fills the window */ }) }
  const at = up ? 'fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-w-none w-auto' : 'absolute right-[calc(100%+0.75rem)] top-0'
  const b = 'btn justify-start bg-[rgba(8,10,13,.86)]'
  return (
    <div ref={wrap} className="relative grid grid-cols-2 gap-1.5" data-testid="globe-tools">
      <button type="button" className={b} aria-expanded={open === 'filters'} onClick={() => setOpen(open === 'filters' ? null : 'filters')} data-testid="open-filters"><Icon name="filter" />Filters{changed > 0 && <span className="chip ml-auto bg-ink text-bg">{changed}</span>}</button>
      <button type="button" className={b} aria-expanded={open === 'export'} onClick={() => setOpen(open === 'export' ? null : 'export')} data-testid="open-export"><Icon name="download" />Export</button>
      <button type="button" className={b} aria-pressed={s.analyzeMode === 'click'} onClick={circle} data-testid="analyze-toggle"><Icon name="target" />Circle</button>
      <button type="button" className={b} aria-pressed={s.detailsOpen} onClick={() => s.set({ detailsOpen: !s.detailsOpen })} data-testid="drawer-toggle"><Icon name="panelRight" />Day table</button>
      <button type="button" className={b} onClick={() => s.set({ surface: 'flat' })} data-testid="to-flat" title="Draw or upload your own area there"><Icon name="map" />Flat map</button>
      {!up && <button type="button" className={b} onClick={full} data-testid="fullscreen"><Icon name="maximize" />Full screen</button>}
      {open === 'filters' && <FilterPanel inventory={inv} onClose={() => setOpen(null)} className={cls(at)} />}
      {open === 'export' && <ExportMenu onClose={() => setOpen(null)} className={cls(at)} />}
    </div>
  )
}

/** Shown while the next click sets a circle, and while a circle is the area. */
export function CircleBar() {
  const s = useApp(), radius = useGlobe((x) => x.radius), km = circleKm(s.aoi)
  if (s.analyzeMode !== 'click' && km === null) return null
  const back = () => s.set({ analyzeMode: 'region', clickAt: '', ...(km !== null ? { aoi: s.lastRegionAoi } : {}) })
  const resize = (v: number) => {
    useGlobe.getState().set({ radius: v })
    if (km !== null) { const [lat, lon] = s.aoi.slice(7).split(',').map(Number); s.set({ aoi: circleId(lat, lon, v) }) }
  }
  return (
    <div className="hud flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-2 text-[13px]" data-testid="circle-bar">
      <span>{km === null ? 'Click the globe to count the fires around that point.' : 'Click elsewhere to move the circle.'}</span>
      <label className="flex items-center gap-2"><span className="text-muted">Radius</span>
        <input type="range" min={5} max={400} step={5} value={km ?? radius} onChange={(e) => resize(Number(e.target.value))} aria-label="Radius of the circle in kilometres" data-testid="circle-km" /><span className="num w-14">{km ?? radius} km</span></label>
      <button type="button" className="btn" onClick={back} data-testid="back-to-region">{km === null ? 'Cancel' : 'Back to the region'}</button>
    </div>
  )
}
