// Couples the scroll position of the page to the stage. Writes to the stage directly: React only hears of chapter changes.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Scene } from '../globe/scene'
import { useGlobe } from '../globe/store'
import type { Stage } from '../stage/engine'
import { chapterAt, dayClock, direct, restOf, sceneAt, wordsAt, type ChapterId } from './director'
import { BESIDE, placesOf, useWords } from './useWords'

const FOLLOW_MS = 130 // time constant with which the picture follows the wheel
const DRIFT = { degrees: 1.5, seconds: 80 } // slow movement along the orbit while the title is shown

export function useDirector(stage: Stage | null, page: RefObject<HTMLElement | null>, still: boolean, onScene: (s: Scene) => void): ChapterId {
  const [chapter, setChapter] = useState<ChapterId>('title'), passes = useGlobe((s) => s.passes), heights = useWords(page)
  const live = useRef({ still, clock: dayClock(passes) })
  live.current.still = still
  useEffect(() => { live.current.clock = dayClock(passes); window.dispatchEvent(new Event('scroll')) }, [passes])

  // Before the stage is there, and in a browser that never gets one, the words still have to know which of them are being read.
  useEffect(() => {
    if (stage) return
    const read = () => { const el = page.current; if (el) setChapter(chapterAt(Math.max(0, -el.getBoundingClientRect().top / window.innerHeight))) }
    read()
    window.addEventListener('scroll', read, { passive: true })
    return () => window.removeEventListener('scroll', read)
  }, [stage, page])

  useEffect(() => {
    if (!stage) return
    stage.controls.enabled = false
    stage.covers = () => placesOf(page.current)
    const beside = window.matchMedia(BESIDE)
    let raf = 0, last = 0, shown = -1, drift = 0
    const where = () => { const el = page.current; return el ? Math.max(0, -el.getBoundingClientRect().top / stage.lens.height) : 0 }
    const apply = (s: number) => {
      const { lens } = stage, upright = lens.width < lens.height, f = direct(s, upright, live.current.clock), sway = Math.sin(drift) * Math.max(0, 1 - s * 4), now = chapterAt(s)
      stage.pose = { ...f.pose, lon: f.pose.lon + sway * DRIFT.degrees, bearing: f.pose.bearing + sway * 0.8 }
      stage.shot = f.shot
      stage.look = { ...stage.look, exposure: f.exposure, haze: f.haze, fireSize: f.fireSize, craftPx: f.craftPx * (beside.matches ? 1 : 0.72), lines: f.lines, places: f.places }
      if (stage.time !== f.minute) stage.setMinute(f.minute)
      stage.setInsets(beside.matches ? { left: now === 'title' || now === 'years' ? 0 : Math.min(560, lens.width * 0.4), right: 0, top: 0, bottom: 0 }
        : { left: 0, right: 0, top: 40, bottom: Math.min(lens.height * 0.74, wordsAt(s, heights.current)) })
      setChapter(now)
      onScene(sceneAt(s))
      stage.invalidate()
    }
    const frame = (t: number) => {
      raf = 0
      const dt = last && t - last < 200 ? t - last : 16, want = where()
      last = t
      const next = shown < 0 || Math.abs(want - shown) > 4 ? want : shown + (want - shown) * (1 - Math.exp(-dt / FOLLOW_MS))
      shown = Math.abs(want - next) < 1e-4 ? want : next
      const drifting = !live.current.still && shown < 0.25
      if (drifting) drift += (dt / 1000 / DRIFT.seconds) * 2 * Math.PI
      apply(shown)
      if (shown !== want || drifting) wake()
      else last = 0
    }
    const wake = () => { if (!raf && document.visibilityState !== 'hidden') raf = requestAnimationFrame(frame) }
    // reduced motion: the picture changes only from chapter to chapter, to its resting place
    const calm = () => { const rest = restOf(chapterAt(where())); if (rest !== shown) { shown = rest; apply(rest) } }
    const onScroll = stage.calm ? calm : wake
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    document.addEventListener('visibilitychange', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      stage.covers = () => []
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('visibilitychange', onScroll)
    }
  }, [stage, page, onScene, heights])
  useEffect(() => { window.dispatchEvent(new Event('scroll')) }, [still])
  return chapter
}
