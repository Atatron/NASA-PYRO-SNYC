// The address of the page: what a link holds, and what the Back button returns to. It names settings only, no data;
// an area that somebody drew appears as the id that this browser knows it by.
import { serializeState, settingsOf, useApp, type AppState, type Page } from './state'
import { partOf, readView, useView, type ViewState } from './workspace'

/** The opening keeps the plain address, so that a reload shows it again. */
export function addressOf(s: AppState = useApp.getState(), v: ViewState = useView.getState()): string {
  if (s.page === 'story') return ''
  const part = partOf(s.page, v), year = s.page === 'insights' && !part ? v.year : null
  return `#${serializeState(s)}${part ? `&part=${part}` : ''}${year ? `&year=${year}` : ''}`
}

/** Another page, another part of it, or the other map is a step that the Back button undoes. Any other change rewrites the current step. */
const stepOf = (s: AppState, v: ViewState) => [s.page, partOf(s.page, v), s.page === 'explore' ? s.surface : null].join()
const step = () => stepOf(useApp.getState(), useView.getState())

export function keepAddress(w: Window = window): () => void {
  let last = step(), page = useApp.getState().page, timer: ReturnType<typeof setTimeout> | undefined, returning = false
  const plain = () => w.location.pathname + w.location.search, url = () => addressOf() || plain()
  const changed = () => {
    if (returning) return
    clearTimeout(timer)
    if (step() === last) { timer = setTimeout(rewrite, 150); return }
    w.history.replaceState({ top: scroller(page)?.scrollTop ?? 0 }, '', w.location.hash || plain()) // where the reader was, for the way back
    w.history.pushState(null, '', url())
    arrived()
  }
  const arrived = () => { last = step(); page = useApp.getState().page }
  const rewrite = () => { if (w.location.hash !== addressOf()) w.history.replaceState(w.history.state, '', url()) }
  const back = (e: PopStateEvent) => {
    const settings = settingsOf(w.location.hash)
    if (!settings) return
    clearTimeout(timer)
    returning = true
    useView.setState(readView(w.location.hash))
    useApp.setState(settings)
    returning = false
    arrived()
    returnTo(page, (e.state as { top?: number } | null)?.top ?? 0)
  }
  const ends = [useApp.subscribe(changed), useView.subscribe(changed)]
  w.addEventListener('popstate', back)
  return () => { clearTimeout(timer); ends.forEach((f) => f()); w.removeEventListener('popstate', back) }
}

/** What scrolls: the opening moves the whole window, the other pages move inside the frame. */
const scroller = (page: Page) => (typeof document === 'undefined' ? null : page === 'story' ? document.scrollingElement : document.getElementById('main'))

/** Brings the reader back to where they were. The page grows while its figures are drawn, also above that place, so this
    holds on until it has rested there for half a second. It gives up after two seconds, or when the reader does anything. */
function returnTo(page: Page, top: number): void {
  if (!top || typeof document === 'undefined') return
  const start = performance.now(), stop = () => { done = true }
  let done = false, moved = start
  for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(e, stop, { once: true, passive: true })
  const look = () => {
    const box = scroller(page), now = performance.now()
    if (done || now > start + 2000 || now > moved + 500) return
    if (!box || Math.abs(box.scrollTop - top) > 1) { moved = now; box?.scrollTo({ top, behavior: 'instant' }) }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
