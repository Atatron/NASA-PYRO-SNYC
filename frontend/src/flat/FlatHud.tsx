// The controls around the flat map. The same parts as around the globe, without the clock: a flat map has no sun and no satellites above it.
import { useRef, useState, type ReactNode } from 'react'
import type { Region } from '../api'
import { CellCard, FireCard, HoverTip } from '../globe/hud/Cards'
import { AreaPanel, DOCK, DayDrawer, Status, TabSheet, useInsets, useWide } from '../globe/hud/frames'
import { Place, WindowSeg } from '../globe/hud/Place'
import { Harmonized, Satellites } from '../globe/hud/Satellites'
import { CircleBar, Tools } from '../globe/hud/Tools'
import { GroundPanel } from '../globe/hud/ViewPanel'
import { YearStrip } from '../globe/hud/YearStrip'
import { useGlobe } from '../globe/store'
import { useApp } from '../state'
import { cls } from '../util'
import { useView } from '../workspace'
import type { FlatChart } from './chart'

/** `bar`: the tools for an area of one's own. */
interface Props { chart: FlatChart | null; regions: Region[]; bar: ReactNode }

export function FlatHud(p: Props) {
  const wide = useWide()
  return (
    <main id="main" className="pointer-events-none fixed inset-0 z-10 h-dvh [&_.on]:pointer-events-auto" data-testid="hud">
      {wide ? <Frame {...p} /> : <Sheet {...p} />}
      <HoverTip />
    </main>
  )
}

function Frame({ chart, regions, bar }: Props) {
  const details = useApp((s) => s.detailsOpen), dock = useRef<HTMLDivElement>(null)
  useInsets(chart, dock, { left: 316, right: details ? 400 : 288, top: 56 })
  return (
    <>
      <AreaPanel regions={regions} title="PyroSync flat map" />
      <div className="absolute left-1/2 top-[72px] flex -translate-x-1/2 flex-col items-center gap-2"><Instead />{bar}<div className="on"><CircleBar /></div><Status /></div>
      <div className={cls('absolute right-6 top-[70px] flex flex-col gap-2.5', details ? 'w-[368px]' : 'w-[256px]')} style={{ bottom: 146 }}>
        {details ? <DayDrawer /> : <><div className="hud on p-3.5"><GroundPanel /></div><div className="on"><Tools flat /></div></>}
      </div>
      {!details && <Zoom chart={chart} />}
      <div className="on absolute bottom-[132px] left-6 w-[284px]"><FireCard stage={chart} /><CellCard stage={chart} /></div>
      <div ref={dock} className={cls(DOCK, 'grid-cols-[auto_minmax(0,1fr)]')} data-testid="dock">
        <div className="self-center"><WindowSeg /></div>
        <YearStrip />
      </div>
    </>
  )
}

function Zoom({ chart }: { chart: FlatChart | null }) {
  const b = 'btn h-9 w-9 justify-center bg-[rgba(8,10,13,.86)] px-0 text-lg leading-none'
  return (
    <div className="on absolute bottom-[146px] right-6 flex flex-col gap-1.5" role="group" aria-label="Zoom">
      <button type="button" className={b} aria-label="Closer" onClick={() => chart?.zoomBy(1)} data-testid="zoom-in">+</button>
      <button type="button" className={b} aria-label="Farther" onClick={() => chart?.zoomBy(-1)} data-testid="zoom-out">−</button>
    </div>
  )
}

/** Says why the flat map is shown to somebody who asked for the globe. */
function Instead() {
  const why = useView((s) => s.noGlobe), [seen, setSeen] = useState(false)
  if (!why || seen) return null
  return <div role="status" className="hud on flex max-w-[34rem] items-center gap-3 px-3.5 py-2 text-[13px]" data-testid="no-globe"><span>{why} This flat map shows the same record.</span><button type="button" className="btn" onClick={() => setSeen(true)}>Close</button></div>
}

function Sheet({ chart, regions, bar }: Props) {
  const details = useApp((s) => s.detailsOpen), picked = useGlobe((s) => !!s.hit || !!s.cell)
  return (
    <>
      <div className="hud on absolute left-3 top-[60px] max-w-[calc(100vw-1.5rem)] px-3 py-1"><Place regions={regions} small title="PyroSync flat map" /></div>
      <div className="absolute inset-x-3 top-[160px] flex flex-col items-start gap-2"><Instead />{bar}<div className="on"><CircleBar /></div><Status /></div>
      <TabSheet surface={chart} start="year" cards={picked && <div className="mx-3 mb-3"><FireCard stage={chart} /><CellCard stage={chart} /></div>} tabs={[
        { id: 'year', label: 'Year', body: <div className="space-y-3"><YearStrip height={84} /><WindowSeg /></div> },
        { id: 'satellites', label: 'Satellites', body: <div className="space-y-3"><Satellites /><Harmonized /></div> },
        { id: 'view', label: 'View', body: <div className="space-y-4"><GroundPanel /><Tools up flat /></div> },
      ]} />
      {details && <DayDrawer over />}
    </>
  )
}
