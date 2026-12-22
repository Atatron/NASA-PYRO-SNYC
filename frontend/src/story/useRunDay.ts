// Runs the day by itself: the page scrolls through the chapter at an even pace until the visitor takes over.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Stage } from '../stage/engine'
import { START } from './director'

export interface RunDay { running: boolean; start: () => void; stop: () => void }
const FROM = START.day, TO = START.count - 1
const SECONDS = 34 // for 24 hours
const ENTER_MS = 2600 // from the title down to the archipelago

export function useRunDay(stage: Stage | null): RunDay {
  const [running, setRunning] = useState(false), raf = useRef(0)
  const stop = useCallback(() => { cancelAnimationFrame(raf.current); raf.current = 0; setRunning(false) }, [])
  const start = useCallback(() => {
    const screen = stage?.lens.height ?? window.innerHeight, go = (s: number) => window.scrollTo(0, s * screen)
    if (!stage || stage.calm) { go(TO); return }
    const here = window.scrollY / screen, again = here < FROM || here > TO - 0.05
    let at = again ? FROM : here, begun = 0, last = 0
    cancelAnimationFrame(raf.current)
    setRunning(true)
    const step = (t: number) => {
      begun ||= t
      const p = Math.min(1, (t - begun) / ENTER_MS)
      if (again && p < 1) go(here + (FROM - here) * p * p * (3 - 2 * p))
      else { at = Math.min(TO, at + (last ? Math.min(100, t - last) / 1000 / SECONDS : 0) * (TO - FROM)); go(at) }
      last = t
      if (at < TO) raf.current = requestAnimationFrame(step)
      else { raf.current = 0; setRunning(false) }
    }
    raf.current = requestAnimationFrame(step)
  }, [stage])
  useEffect(() => {
    if (!running) return
    const own = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('[data-testid="run-day"], [data-testid="watch-day"]'))) stop() }
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    for (const e of events) window.addEventListener(e, own, { passive: true })
    return () => { for (const e of events) window.removeEventListener(e, own) }
  }, [running, stop])
  useEffect(() => stop, [stop])
  return { running, start, stop }
}
