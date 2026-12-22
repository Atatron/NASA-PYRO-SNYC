// The flat map: the record of the globe on a street map, for place names, for an area of one's own, and where no globe can be drawn.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Region } from '../api'
import { chooseArea } from '../components/AreaSelect'
import { FlatChart, type ChartHooks } from '../flat/chart'
import { FlatHud } from '../flat/FlatHud'
import { OwnArea } from '../flat/OwnArea'
import { clickGround, pointAt, spellPose } from '../globe/actions'
import { openAreaFile, saveArea } from '../globe/ownArea'
import { sceneOf, useScene } from '../globe/scene'
import { useGlobe } from '../globe/store'
import { useApp } from '../state'
import { useView } from '../workspace'

export default function FlatMap({ regions }: { regions: Region[] }) {
  const box = useRef<HTMLDivElement>(null), app = useApp(), own = useOwnArea()
  const chart = useChart(box, own.keep), scene = useMemo(() => ({ ...sceneOf(app), picture: app.ground !== 'picture' ? 'none' : app.picture === 'none' ? 'auto' : app.picture }), [app])
  useScene(chart, scene, { active: true, fly: true, packed: false })
  useEffect(() => { chart?.setGround(app.ground === 'none' ? 'none' : 'places') }, [chart, app.ground])
  useEffect(() => { chart?.cursor(app.analyzeMode === 'click' ? 'crosshair' : '') }, [chart, app.analyzeMode])
  return (
    <div className="dark bg-bg text-ink [--hud:.95]" data-testid="flat-page">
      {/* its own stacking order: the layers of the map stay below the controls */}
      <div className="fixed inset-0 isolate h-dvh"><div ref={box} className="flat-map h-full w-full" data-testid="flat-map" role="application" aria-label="Flat map with fire detections. Drag to move it, scroll or pinch to zoom. Keys: arrows move, plus and minus zoom." /></div>
      <FlatHud chart={chart} regions={regions} bar={<OwnArea chart={chart} busy={own.busy} error={own.error} onFile={own.open} />} />
    </div>
  )
}

/** Has an area checked by the server and makes it the area of every page. */
function useOwnArea() {
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  const take = useCallback((work: Promise<string>) => {
    setState({ busy: true, error: null })
    work.then((id) => { setState({ busy: false, error: null }); useView.getState().set({ ownArea: null }); chooseArea(id) },
      (e: unknown) => { setState({ busy: false, error: e instanceof Error ? e.message : 'This area could not be used.' }); useView.getState().set({ ownArea: 'choose' }) })
  }, [])
  const keep = useCallback((f: GeoJSON.Feature) => take(saveArea(f, 'Drawn area')), [take]), open = useCallback((f: File) => take(openAreaFile(f)), [take])
  return { ...state, keep, open }
}

function useChart(box: { current: HTMLDivElement | null }, drawn: ChartHooks['drawn']): FlatChart | null {
  const [chart, setChart] = useState<FlatChart | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const put = useGlobe.getState().set
    put({ minute: null, playing: false }) // a flat map shows whole days
    const c: FlatChart = new FlatChart(el, {
      settled: (pose) => { put({ reach: pose.dist }); useApp.getState().set({ camera: spellPose(pose) }) },
      hover: (hit, x, y, ground) => c.cursor(pointAt(hit, x, y, ground)),
      click: (hit, ground) => clickGround(c, hit, ground),
      imagery: (imagery) => put({ imagery }),
      drawn,
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    const watch = new ResizeObserver(() => c.resize())
    watch.observe(el)
    setChart(c)
    return () => { watch.disconnect(); setChart(null); put({ hover: null }); c.dispose() }
  }, [box, drawn])
  return chart
}
