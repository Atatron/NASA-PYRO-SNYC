// An area of one's own: a rectangle, an outline or a circle drawn on the map, or the boundary in a GeoJSON file.
import { useEffect } from 'react'
import { startCircle } from '../globe/actions'
import { useView, type OwnAreaStep } from '../workspace'
import type { FlatChart } from './chart'

const HOW: Record<Exclude<OwnAreaStep, 'choose'>, string> = {
  Rectangle: 'Set one corner, then the opposite one.',
  Polygon: 'Set points along the edge. To close it, set the last one on the first.',
}

/** `busy`: the area is being checked. `error`: why the last one was refused. */
export function OwnArea({ chart, busy, error, onFile }: { chart: FlatChart | null; busy: boolean; error: string | null; onFile: (f: File) => void }) {
  const step = useView((s) => s.ownArea), put = useView((s) => s.set)
  useEffect(() => {
    if (!chart || !step || step === 'choose') return
    chart.startShape(step)
    return () => chart.stopShape()
  }, [chart, step])
  useEffect(() => {
    if (!step) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') put({ ownArea: step === 'choose' ? null : 'choose' }) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [step, put])
  if (!step) return null
  const box = 'hud on flex max-w-[calc(100vw-2rem)] flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2 text-[13px]'
  if (busy) return <div role="status" className={box} data-testid="own-area-bar"><span className="spinner" aria-hidden />Checking the area</div>
  if (step !== 'choose') return <div role="status" className={box} data-testid="own-area-bar"><span>{HOW[step]}</span><button type="button" className="btn" onClick={() => put({ ownArea: 'choose' })}>Cancel</button></div>
  return (
    <div className={box} role="group" aria-label="Your own area" data-testid="own-area-bar">
      {error && <p role="alert" className="w-full">{error}</p>}
      <span>Your own area</span>
      <span className="flex flex-wrap gap-1.5">
        <button type="button" className="btn" onClick={() => put({ ownArea: 'Rectangle' })} data-testid="draw-rectangle">Rectangle</button>
        <button type="button" className="btn" onClick={() => put({ ownArea: 'Polygon' })} data-testid="draw-outline">Outline</button>
        <button type="button" className="btn" onClick={() => { put({ ownArea: null }); startCircle() }} data-testid="draw-circle">Circle</button>
        <label className="btn has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink" title="GeoJSON, up to 5 MB">Open a file
          <input type="file" accept=".geojson,.json,application/geo+json,application/json" className="sr-only" data-testid="geojson-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} /></label>
      </span>
      <button type="button" className="btn" onClick={() => put({ ownArea: null })}>Cancel</button>
    </div>
  )
}
