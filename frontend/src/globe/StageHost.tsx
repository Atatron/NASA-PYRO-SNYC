// Creates the globe inside a React tree and hands it to the components drawn on top of it.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { missingFile } from '../again'
import type { Stage, StageHooks } from '../stage/engine'
import { cls } from '../util'

const StageContext = createContext<Stage | null>(null)
export const useStage = () => useContext(StageContext)

const media = (query: string) => window.matchMedia(query).matches
const isPhone = () => Math.min(window.screen.width, window.screen.height) < 600
const PATIENCE_MS = 9000 // then the globe is shown with what has arrived

/** `onFail` is called when the browser has no WebGL 2 or the graphics chip gives the context back. `veiled`: a still picture
 *  is shown instead, until the globe has drawn its first complete one and fades in. */
export function StageHost({ hooks, veiled, onFail, children }: { hooks: StageHooks; veiled: boolean; onFail: (reason: string) => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage | null>(null)
  const latest = useRef({ hooks, onFail })
  latest.current = { hooks, onFail }

  useEffect(() => {
    const el = box.current
    if (!el) return
    // new canvases for every stage: a disposed WebGL context cannot be used again on the same element
    const canvas = document.createElement('canvas'), overlay = document.createElement('canvas')
    for (const c of [canvas, overlay]) c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
    overlay.style.pointerEvents = 'none'
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-label', 'Globe with fire detections. Drag to turn it, scroll or pinch to zoom, right-drag to tilt. Keys: arrows move, plus and minus zoom.')
    canvas.dataset.testid = 'globe'
    el.append(canvas, overlay)
    const h = () => latest.current.hooks, watch = new ResizeObserver(() => fit())
    let s: Stage | null = null, gone = false, patience = 0
    const fit = () => s?.resize(el.clientWidth, el.clientHeight, window.devicePixelRatio || 1)
    // its own file: pages without a globe never load the 3D library
    import('../stage/engine').then(({ Stage: Engine }) => {
      if (gone) return
      s = new Engine({ canvas, overlay, calm: media('(prefers-reduced-motion: reduce)'), small: isPhone(), hooks: {
        moved: () => h().moved?.(), settled: (p) => h().settled?.(p), minute: (m, playing) => h().minute?.(m, playing), hover: (...a) => h().hover?.(...a), whole: () => h().whole?.(),
        click: (hit, ground) => h().click?.(hit, ground), imagery: (i) => h().imagery?.(i), lost: () => latest.current.onFail('The graphics chip stopped responding.') } })
      fit()
      watch.observe(el)
      setStage(s)
      patience = window.setTimeout(() => h().whole?.(), PATIENCE_MS)
    }).catch((e) => {
      const file = missingFile(e)
      if (gone || (file !== null && window.openAgain?.(file))) return
      latest.current.onFail(file === null ? 'This browser does not offer WebGL 2, which the globe needs.' : 'The program of the globe did not arrive.')
    })
    return () => { gone = true; window.clearTimeout(patience); watch.disconnect(); setStage(null); s?.dispose(); canvas.remove(); overlay.remove() }
  }, [])

  return (
    <StageContext.Provider value={stage}>
      {/* the largest viewport height: the picture keeps its size while a phone hides its address bar */}
      <div ref={box} className={cls('fixed inset-x-0 top-0 h-lvh touch-none transition-opacity duration-700 motion-reduce:transition-none', veiled && 'opacity-0')} />
      {children}
    </StageContext.Provider>
  )
}
