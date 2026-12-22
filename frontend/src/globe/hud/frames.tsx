// What the controls of the globe and of the flat map share: the frame on wide screens and the sheet on narrow ones.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../components/ui'
import { useApp } from '../../state'
import { cls } from '../../util'
import type { Region } from '../../api'
import { useGlobe } from '../store'
import type { Surface } from '../surface'
import { DayPanel } from './DayPanel'
import { Place } from './Place'
import { Harmonized, Satellites } from './Satellites'

export function useWide(query = '(min-width: 1024px)'): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query), h = () => setWide(m.matches)
    m.addEventListener('change', h)
    return () => m.removeEventListener('change', h)
  }, [query])
  return wide
}

/** Tells the globe or the map how much of the screen the panels cover, so that the place in question sits in the middle of the rest. */
export function useInsets(surface: Surface | null, dock: RefObject<HTMLElement | null>, sides: { left: number; right: number; top: number }) {
  const { left, right, top } = sides
  useEffect(() => {
    const el = dock.current
    if (!surface || !el) return
    const read = () => surface.setInsets({ left, right, top, bottom: Math.max(0, surface.viewHeight - el.getBoundingClientRect().top) })
    const watch = new ResizeObserver(read)
    read()
    watch.observe(el)
    return () => watch.disconnect()
  }, [surface, dock, left, right, top])
}

export function Status() {
  const error = useGlobe((s) => s.error), loading = useGlobe((s) => s.loading)
  if (error) return <div role="alert" className="hud on px-3.5 py-2 text-[13px]" data-testid="globe-error">{error}</div>
  return loading ? <div role="status" className="hud flex items-center gap-2 px-3 py-1.5 text-xs text-muted" data-testid="map-loading"><span className="spinner" aria-hidden />Loading detections</div> : null
}

/** The day in numbers: beside the globe on wide screens, over everything on narrow ones. */
export function DayDrawer({ over = false }: { over?: boolean }) {
  const close = () => useApp.getState().set({ detailsOpen: false })
  if (over) return (
    <div className="on fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] top-14 overflow-y-auto bg-panel p-4 md:bottom-0" role="dialog" aria-label="Day table" data-testid="details-drawer">
      <button type="button" className="btn float-right" onClick={close}><Icon name="close" />Close</button><DayPanel /></div>
  )
  return (
    <aside aria-label="Day table" className="hud on min-h-0 overflow-y-auto p-4" data-testid="details-drawer">
      <button type="button" className="btn float-right -mr-1 -mt-1 h-8 px-2" onClick={close} aria-label="Close the day table"><Icon name="close" /></button>
      <DayPanel />
    </aside>
  )
}

export const DOCK = 'on absolute inset-x-0 bottom-0 grid items-end gap-x-8 border-t border-white/15 bg-[rgb(5_7_10/var(--hud,.92))] px-6 pb-4 pt-3.5'

/** Area, day and what the satellites counted. In a panel, because the name must stay readable above clouds and map labels. */
export function AreaPanel({ regions, title }: { regions: Region[]; title: string }) {
  const card = useGlobe((s) => !!s.hit || !!s.cell) // a card opens below: on low screens it needs the room
  return (
    <div className="hud on absolute left-6 top-[70px] w-[284px] px-3.5 pb-3.5 pt-2.5">
      <Place regions={regions} title={title} />
      <div className={cls('mt-3 space-y-3 border-t border-white/15 pt-3', card && '[@media(max-height:900px)]:hidden')}><Satellites /><Harmonized /></div>
    </div>
  )
}

export interface SheetTab { id: string; label: string; body: ReactNode }

/** Controls behind tabs at the lower edge. `cards`: what the pointer picked, shown above the sheet. `open`: the tab to start with. */
export function TabSheet({ surface, tabs, start, cards }: { surface: Surface | null; tabs: SheetTab[]; start: string; cards: ReactNode }) {
  const [tab, setTab] = useState(start), [open, setOpen] = useState(true), sheet = useRef<HTMLDivElement>(null)
  useEffect(() => { setTab(start); setOpen(true) }, [start])
  useInsets(surface, sheet, { left: 0, right: 0, top: 120 })
  const pick = (id: string) => { if (open && tab === id) setOpen(false); else { setTab(id); setOpen(true) } }
  return (
    <div className="on absolute inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-0">
      {cards}
      <div ref={sheet} className="border-t border-white/15 bg-[rgb(5_7_10/var(--hud,.92))]" data-covers data-testid="sheet">
        <div className="flex items-stretch border-b border-white/10" role="tablist" aria-label="Controls">
          {tabs.map((t) => <button key={t.id} type="button" role="tab" id={`sheet-${t.id}`} aria-selected={open && tab === t.id} aria-controls="sheet-body" data-testid={`sheet-${t.id}`}
            className={cls('relative h-11 flex-1 text-[13px] active:bg-white/10', open && tab === t.id ? 'text-ink after:absolute after:inset-x-4 after:bottom-0 after:h-[2px] after:bg-ink' : 'text-muted')} onClick={() => pick(t.id)}>{t.label}</button>)}
        </div>
        {open && <div id="sheet-body" role="tabpanel" aria-labelledby={`sheet-${tab}`} className="max-h-[46dvh] overflow-y-auto p-4">{tabs.find((t) => t.id === tab)?.body}</div>}
      </div>
    </div>
  )
}
