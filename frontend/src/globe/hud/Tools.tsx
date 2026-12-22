// Filters, exports, area analysis and the way to the other surface: from the globe to the flat map and back.
import { useEffect, useRef, useState } from 'react'
import { ExportMenu } from '../../components/ExportMenu'
import { FilterPanel, changedFilters } from '../../components/FilterPanel'
import { Icon } from '../../components/ui'
import { useInventory } from '../../hooks'
import { circleId, circleKm, useApp } from '../../state'
import { cls } from '../../util'
import { useView } from '../../workspace'
import { startCircle } from '../actions'
import { useGlobe } from '../store'

/** `up`: the panels open upwards from the lower edge, on phones. `flat`: the buttons of the flat map. */
export function Tools({ up = false, flat = false }: { up?: boolean; flat?: boolean }) {
  const s = useApp(), view = useView(), inv = useInventory().data, changed = changedFilters(s, inv?.available_platforms)
  const [open, setOpen] = useState<'filters' | 'export' | null>(null), wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: globalThis.PointerEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(null) }
    document.addEventListener('pointerdown', h)
    return () => document.removeEventListener('pointerdown', h)
  }, [])
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => { /* not allowed here: the globe already fills the window */ }) }
  const at = up ? 'fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-9rem)] max-w-none w-auto' : 'fixed right-[292px] top-[70px] max-h-[calc(100dvh-86px)]'
  const b = 'btn justify-start bg-[rgba(8,10,13,.86)]'
  return (
    <div ref={wrap} className="relative grid grid-cols-2 gap-1.5" data-testid="globe-tools">
      <button type="button" className={b} aria-expanded={open === 'filters'} onClick={() => setOpen(open === 'filters' ? null : 'filters')} data-testid="open-filters"><Icon name="filter" />Filters{changed > 0 && <span className="chip ml-auto bg-ink text-bg">{changed}</span>}</button>
      <button type="button" className={b} aria-expanded={open === 'export'} onClick={() => setOpen(open === 'export' ? null : 'export')} data-testid="open-export"><Icon name="download" />Export</button>
      {flat ? <button type="button" className={b} aria-pressed={view.ownArea !== null} onClick={() => view.set({ ownArea: view.ownArea ? null : 'choose' })} data-testid="own-area"><Icon name="outline" />Own area</button>
        : <button type="button" className={b} aria-pressed={s.analyzeMode === 'click'} onClick={() => (s.analyzeMode === 'click' ? s.set({ analyzeMode: 'region' }) : startCircle())} data-testid="analyze-toggle"><Icon name="circle" />Circle</button>}
      <button type="button" className={b} aria-pressed={s.detailsOpen} onClick={() => s.set({ detailsOpen: !s.detailsOpen })} data-testid="drawer-toggle"><Icon name="table" />Day table</button>
      {!flat && <button type="button" className={b} onClick={() => s.set({ surface: 'flat' })} data-testid="to-flat" title="With place names, and tools to draw or upload an area"><Icon name="map" />Flat map</button>}
      {flat && !view.noGlobe && <button type="button" className={b} onClick={() => s.set({ surface: 'globe' })} data-testid="to-globe"><Icon name="globe" />Globe</button>}
      {!up && <button type="button" className={b} onClick={full} data-testid="fullscreen"><Icon name="full" />Full screen</button>}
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
      <span>{km === null ? 'Click a place to count the fires around it.' : 'Click elsewhere to move the circle.'}</span>
      <label className="flex items-center gap-2"><span className="text-muted">Radius</span>
        <input type="range" min={5} max={400} step={5} value={km ?? radius} onChange={(e) => resize(Number(e.target.value))} aria-label="Radius of the circle in kilometres" data-testid="circle-km" /><span className="num w-14">{km ?? radius} km</span></label>
      <button type="button" className="btn" onClick={back} data-testid="back-to-region">{km === null ? 'Cancel' : 'Back to the region'}</button>
    </div>
  )
}
