// The controls around the globe: a frame on wide screens, a sheet from below on narrow ones.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Region } from '../../api'
import { DayDetails } from '../../components/DayDetails'
import { Icon } from '../../components/ui'
import type { Stage } from '../../stage/engine'
import { useApp } from '../../state'
import { cls } from '../../util'
import { useGlobe } from '../store'
import { CellCard, FireCard, HoverTip } from './Cards'
import { PlayDay } from './Clock'
import { DayStrip } from './DayStrip'
import { Place, WindowSeg } from './Place'
import { Harmonized, Satellites } from './Satellites'
import { CircleBar, Tools } from './Tools'
import { ViewPanel } from './ViewPanel'
import { YearStrip } from './YearStrip'

export function useWide(query = '(min-width: 1024px)'): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query), h = () => setWide(m.matches)
    m.addEventListener('change', h)
    return () => m.removeEventListener('change', h)
  }, [query])
  return wide
}

/** Tells the stage how much of the screen the panels cover, so that the Earth sits in the middle of the rest. */
function useInsets(stage: Stage | null, dock: RefObject<HTMLElement | null>, sides: { left: number; right: number; top: number }) {
  const { left, right, top } = sides
  useEffect(() => {
    const el = dock.current
    if (!stage || !el) return
    const read = () => stage.setInsets({ left, right, top, bottom: Math.max(0, stage.lens.height - el.getBoundingClientRect().top) })
    const watch = new ResizeObserver(read)
    read()
    watch.observe(el)
    return () => watch.disconnect()
  }, [stage, dock, left, right, top])
}

export function Hud({ stage, regions }: { stage: Stage | null; regions: Region[] }) {
  const wide = useWide()
  return (
    <main id="main" className="pointer-events-none fixed inset-0 z-10 h-dvh [&_.on]:pointer-events-auto" data-testid="hud">
      {wide ? <Frame stage={stage} regions={regions} /> : <Sheet stage={stage} regions={regions} />}
      <HoverTip />
    </main>
  )
}

function Status() {
  const error = useGlobe((s) => s.error), loading = useGlobe((s) => s.loading)
  if (error) return <div role="alert" className="hud on px-3.5 py-2 text-[13px]" data-testid="globe-error">{error}</div>
  return loading ? <div role="status" className="hud flex items-center gap-2 px-3 py-1.5 text-xs text-muted" data-testid="map-loading"><span className="spinner" aria-hidden />Loading detections</div> : null
}

function Frame({ stage, regions }: { stage: Stage | null; regions: Region[] }) {
  const details = useApp((s) => s.detailsOpen), set = useApp((s) => s.set), dock = useRef<HTMLDivElement>(null), card = useGlobe((s) => !!s.hit || !!s.cell)
  useInsets(stage, dock, { left: 316, right: details ? 400 : 288, top: 56 })
  return (
    <>
      <div className="absolute left-6 top-[70px] w-[284px]">
        <div className="on"><Place regions={regions} /></div>
        <div className={cls('hud on mt-4 space-y-3 p-3.5', card && '[@media(max-height:900px)]:hidden')}><Satellites /><Harmonized /></div>
      </div>
      <div className="absolute left-1/2 top-[72px] flex -translate-x-1/2 flex-col items-center gap-2"><div className="on"><CircleBar /></div><Status /></div>
      <div className={cls('absolute right-6 top-[70px] flex flex-col gap-2.5', details ? 'w-[368px]' : 'w-[256px]')} style={{ bottom: 150 }}>
        {details ? <Drawer onClose={() => set({ detailsOpen: false })} /> : <><div className="hud on p-3.5"><ViewPanel /></div><div className="on"><Tools stage={stage} /></div></>}
      </div>
      <div className="on absolute bottom-[152px] left-6 w-[284px]"><FireCard stage={stage} /><CellCard stage={stage} /></div>
      <div ref={dock} className="on absolute inset-x-0 bottom-0 grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-end gap-x-8 border-t border-white/15 bg-[rgba(5,7,10,.88)] px-6 pb-4 pt-3.5" data-testid="dock">
        <div className="flex flex-col items-start gap-2.5 self-center"><PlayDay stage={stage} /><WindowSeg /></div>
        <DayStrip stage={stage} />
        <YearStrip />
      </div>
    </>
  )
}

function Drawer({ onClose }: { onClose: () => void }) {
  return (
    <aside aria-label="Day table" className="hud on min-h-0 overflow-y-auto p-4" data-testid="details-drawer">
      <button type="button" className="btn float-right -mr-1 -mt-1 h-8 px-2" onClick={onClose} aria-label="Close the day table"><Icon name="x" /></button>
      <DayDetails />
    </aside>
  )
}

type Tab = 'day' | 'satellites' | 'year' | 'view'
const TABS: { id: Tab; label: string }[] = [{ id: 'day', label: 'Day' }, { id: 'satellites', label: 'Satellites' }, { id: 'year', label: 'Year' }, { id: 'view', label: 'View' }]

function Sheet({ stage, regions }: { stage: Stage | null; regions: Region[] }) {
  const [tab, setTab] = useState<Tab>('day'), [open, setOpen] = useState(true), sheet = useRef<HTMLDivElement>(null)
  const details = useApp((s) => s.detailsOpen), set = useApp((s) => s.set), hit = useGlobe((s) => s.hit), cell = useGlobe((s) => s.cell)
  useInsets(stage, sheet, { left: 0, right: 0, top: 120 })
  const body: Record<Tab, ReactNode> = {
    day: <div className="space-y-3"><PlayDay stage={stage} compact /><DayStrip stage={stage} /></div>,
    satellites: <div className="space-y-3"><Satellites /><Harmonized /></div>,
    year: <div className="space-y-3"><YearStrip height={84} /><WindowSeg /></div>,
    view: <div className="space-y-4"><ViewPanel /><Tools stage={stage} up /></div>,
  }
  return (
    <>
      <div className="on absolute left-4 top-[60px] max-w-[calc(100vw-2rem)]"><Place regions={regions} small /></div>
      <div className="absolute inset-x-4 top-[148px] flex flex-col items-start gap-2"><div className="on"><CircleBar /></div><Status /></div>
      <div className="on absolute inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-0">
        {(hit || cell) && <div className="mx-3 mb-3"><FireCard stage={stage} /><CellCard stage={stage} /></div>}
        <div ref={sheet} className="border-t border-white/15 bg-[rgba(5,7,10,.92)]" data-testid="sheet">
          <div className="flex items-stretch border-b border-white/10" role="tablist" aria-label="Globe controls">
            {TABS.map((t) => <button key={t.id} type="button" role="tab" id={`sheet-${t.id}`} aria-selected={open && tab === t.id} aria-controls="sheet-body" data-testid={`sheet-${t.id}`}
              className={cls('relative h-11 flex-1 text-[13px] active:bg-white/10', open && tab === t.id ? 'text-ink after:absolute after:inset-x-4 after:bottom-0 after:h-[2px] after:bg-ink' : 'text-muted')}
              onClick={() => { if (open && tab === t.id) setOpen(false); else { setTab(t.id); setOpen(true) } }}>{t.label}</button>)}
          </div>
          {open && <div id="sheet-body" role="tabpanel" aria-labelledby={`sheet-${tab}`} className="max-h-[46dvh] overflow-y-auto p-4">{body[tab]}</div>}
        </div>
      </div>
      {details && <div className="on fixed inset-0 z-[1100] overflow-y-auto bg-panel p-4 pb-24" role="dialog" aria-label="Day table" data-testid="details-drawer">
        <button type="button" className="btn float-right" onClick={() => set({ detailsOpen: false })}><Icon name="x" />Close</button><DayDetails /></div>}
    </>
  )
}
