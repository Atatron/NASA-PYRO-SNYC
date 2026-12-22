// The controls around the globe: a frame on wide screens, a sheet from below on narrow ones.
import { useEffect, useRef } from 'react'
import type { Region } from '../../api'
import type { Stage } from '../../stage/engine'
import { useApp } from '../../state'
import { cls } from '../../util'
import { useGlobe } from '../store'
import { CellCard, FireCard, HoverTip } from './Cards'
import { PlayDay } from './Clock'
import { DayStrip } from './DayStrip'
import { AreaPanel, DOCK, DayDrawer, Status, TabSheet, useInsets, useWide } from './frames'
import { Place, WindowSeg } from './Place'
import { Harmonized, Satellites } from './Satellites'
import { CircleBar, Tools } from './Tools'
import { ViewPanel } from './ViewPanel'
import { YearStrip } from './YearStrip'

interface Props { stage: Stage | null; regions: Region[] }

export function Hud({ stage, regions }: Props) {
  const wide = useWide(), root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!stage) return
    stage.covers = () => [...(root.current?.querySelectorAll('.hud, [data-covers]') ?? [])].map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })
    return () => { stage.covers = () => [] }
  }, [stage])
  return (
    <main id="main" ref={root} className="pointer-events-none fixed inset-0 z-10 h-dvh [&_.on]:pointer-events-auto" data-testid="hud">
      {wide ? <Frame stage={stage} regions={regions} /> : <Sheet stage={stage} regions={regions} />}
      <HoverTip />
    </main>
  )
}

function Frame({ stage, regions }: Props) {
  const details = useApp((s) => s.detailsOpen), dock = useRef<HTMLDivElement>(null)
  useInsets(stage, dock, { left: 316, right: details ? 412 : 288, top: 56 })
  return (
    <>
      <AreaPanel regions={regions} title="PyroSync globe" />
      <div className="absolute left-1/2 top-[72px] flex -translate-x-1/2 flex-col items-center gap-2"><div className="on"><CircleBar /></div><Status /></div>
      <div className={cls('absolute right-6 top-[70px] flex flex-col gap-2.5', details ? 'w-[380px]' : 'w-[256px]')} style={{ bottom: 150 }}>
        {details ? <DayDrawer /> : <><div className="hud on p-3.5"><ViewPanel /></div><div className="on"><Tools /></div></>}
      </div>
      <div className="on absolute bottom-[152px] left-6 w-[284px]"><FireCard stage={stage} /><CellCard stage={stage} /></div>
      <div ref={dock} className={cls(DOCK, 'grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]')} data-covers data-testid="dock">
        <div className="flex flex-col items-start gap-2.5 self-center"><PlayDay stage={stage} /><WindowSeg /></div>
        <DayStrip stage={stage} />
        <YearStrip />
      </div>
    </>
  )
}

function Sheet({ stage, regions }: Props) {
  const details = useApp((s) => s.detailsOpen), picked = useGlobe((s) => !!s.hit || !!s.cell)
  return (
    <>
      <div className="hud on absolute left-3 top-[60px] max-w-[calc(100vw-1.5rem)] px-3 py-1"><Place regions={regions} small title="PyroSync globe" /></div>
      <div className="absolute inset-x-3 top-[160px] flex flex-col items-start gap-2"><div className="on"><CircleBar /></div><Status /></div>
      <TabSheet surface={stage} start="day" cards={picked && <div className="mx-3 mb-3"><FireCard stage={stage} /><CellCard stage={stage} /></div>} tabs={[
        { id: 'day', label: 'Day', body: <div className="space-y-3"><PlayDay stage={stage} compact /><DayStrip stage={stage} /></div> },
        { id: 'satellites', label: 'Satellites', body: <div className="space-y-3"><Satellites /><Harmonized /></div> },
        { id: 'year', label: 'Year', body: <div className="space-y-3"><YearStrip height={84} /><WindowSeg /></div> },
        { id: 'view', label: 'View', body: <div className="space-y-4"><ViewPanel /><Tools up /></div> },
      ]} />
      {details && <DayDrawer over />}
    </>
  )
}
