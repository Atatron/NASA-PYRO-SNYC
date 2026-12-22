import { Suspense, lazy, useEffect, useRef, useState, type MouseEvent } from 'react'
import { clearCache, remember, setCacheRevision, useLoadProgress, type Inventory, type Region } from './api'
import pkg from '../package.json'
import { Boundary } from './components/Boundary'
import { ContextBar } from './components/ContextBar'
import { BottomNav, Header } from './components/Header'
import { PageLink } from './components/PageLink'
import { Loading } from './components/ui'
import { PageFoot, Views } from './components/Views'
import { inventoryUrl, useInventory, useRegions } from './hooks'
import { usePacked } from './record/usePacked'
import { useApp } from './state'
import { cls, fmtNum } from './util'
import { WORKSPACES, useView, workspaceOf } from './workspace'
import GlobePage from './pages/GlobePage'
// the analysis pages load on demand: the globe and its opening need none of them
const FlatMap = lazy(() => import('./pages/FlatMap'))
const CalendarPage = lazy(() => import('./pages/CalendarPage'))
const HistoryPage = lazy(() => import('./pages/HistoryPage'))
const Workbench = lazy(() => import('./pages/Workbench'))
const MethodsPage = lazy(() => import('./pages/MethodsPage'))
const HarmonizationPage = lazy(() => import('./pages/HarmonizationPage'))
const InsightsPage = lazy(() => import('./pages/InsightsPage'))

const TITLE = document.title // of the opening, from index.html
const DARK = <div className="dark fixed inset-0 bg-bg text-ink" />
const phone = () => Math.min(window.screen.width, window.screen.height) < 600

export default function App() {
  const s = useApp(), view = useView(), inv = useInventory(), regions = useRegions()
  useInventoryAdoption(inv.data)
  useRevisionPolling()
  useEffect(() => { document.title = s.page === 'story' ? TITLE : `PyroSync: ${WORKSPACES.find((w) => w.id === workspaceOf(s.page))!.label}` }, [s.page])
  const flat = s.page === 'explore' && (s.surface === 'flat' || view.noGlobe !== null), globe = s.page === 'story' || (s.page === 'explore' && !flat)
  useEffect(() => { if (!flat) useView.getState().set({ ownArea: null }) }, [flat])
  // once opened the globe stays alive behind the other pages, so coming back is instant; phones free the memory instead
  const opened = useRef(false)
  opened.current ||= globe
  const total = inv.data?.observations_total, range = inv.data?.date_range
  const dataset = total && range ? `NASA FIRMS, ${range[0].slice(0, 4)} to ${range[1].slice(0, 4)}, ${fmtNum(total)} detections` : null
  return (
    <div className="flex h-full flex-col">
      <a href="#main" onClick={toContent} className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[2000] focus:bg-ink focus:p-2 focus:text-bg">Skip to content</a>
      <Header over={s.page === 'story' ? 'opening' : globe || flat ? 'instrument' : null} dataset={dataset} />
      {(globe || (opened.current && !phone())) && <div className={globe ? 'contents' : 'hidden'}><GlobePage active={globe} regions={regions} /></div>}
      {flat && <Boundary waiting={DARK}><Suspense fallback={DARK}><FlatMap regions={regions} /></Suspense></Boundary>}
      {!globe && !flat && <AnalysisPages regions={regions} inv={inv} />}
      <BottomNav />
    </div>
  )
}

function AnalysisPages({ regions, inv }: { regions: Region[]; inv: { data: Inventory | null; error: string | null } }) {
  const s = useApp(), view = useView(), empty = inv.data?.observations_total === 0
  return (
    <>
      <ContextBar regions={regions} inventory={inv.data} />
      <LoadBar />
      <main id="main" key={`${s.page}${view.insView}${view.wbView}${view.metView}`} className="min-h-0 flex-1 overflow-auto max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
        {!empty && <Views />}
        {inv.error && <div className="mx-auto max-w-[1560px] px-4 pt-6 md:px-8 lg:px-12"><div role="alert" className="note-warn max-w-[80ch] px-3 py-2 text-sm">The analysis server does not answer ({inv.error}). Figures drawn from the packed record still work. Reload this page in a minute for the rest, or start the backend if you run PyroSync yourself.</div></div>}
        <Boundary waiting={<Waiting label="Loading the page" />}><Suspense fallback={<Waiting label="Loading the page" />}>
          {empty && s.page !== 'data' ? <NothingImported />
            : s.page === 'data' ? <MethodsPage view={empty ? 'files' : view.metView} regions={regions} />
              : s.page === 'calendar' ? <CalendarPage />
                : s.page === 'history' ? <HistoryPage />
                  : s.page === 'harmonization' ? <HarmonizationPage regions={regions} />
                    : s.page === 'insights' ? <InsightsPage view={view.insView} />
                      : <Workbench regions={regions} view={view.wbView} />}
        </Suspense></Boundary>
        <PageFoot />
      </main>
    </>
  )
}

/** Moves the reader, not the address: that names the page. */
function toContent(e: MouseEvent) {
  const main = document.getElementById('main')
  e.preventDefault()
  main?.setAttribute('tabindex', '-1')
  main?.focus()
}

const Waiting = ({ label }: { label: string }) => <div className="mx-auto min-h-[60vh] max-w-[1560px] px-4 pt-12 md:px-8 lg:px-12"><Loading label={label} /></div>

function NothingImported() {
  return (
    <div className="mx-auto max-w-[1560px] px-4 pt-12 md:px-8 lg:px-12">
      <h1 className="display text-3xl">No data imported yet</h1>
      <p className="mt-3 max-w-[56ch] text-[15px] leading-relaxed text-muted">Import FIRMS files of MODIS and VIIRS, as CSV or ZIP. Nothing is shown until real observations exist.</p>
      <PageLink className="btn btn-primary mt-6" to={{ page: 'data' }} view={{ metView: 'files' }}>Import FIRMS files</PageLink>
    </div>
  )
}

/** Takes over the range and the satellites of the data that the server holds; until it answers, the range of the packed record. */
function useInventoryAdoption(d: Inventory | null) {
  const [linked] = useState(() => new URLSearchParams(window.location.hash.slice(1)).has('platforms')), adopted = useRef(false), packed = usePacked()
  useEffect(() => { if (packed && !useApp.getState().dataRange) useApp.getState().set({ dataRange: [packed.start, packed.end] }) }, [packed])
  useEffect(() => {
    if (!d) return
    const s = useApp.getState()
    setCacheRevision(`${d.dataset_revision}-${d.processing_version}-${d.observations_total}-${d.date_range?.join('_') ?? ''}-${pkg.version}`)
    if (d.dataset_revision !== s.revision) { clearCache(); remember(inventoryUrl(d.dataset_revision), d); s.set({ revision: d.dataset_revision }) }
    if (!d.date_range) return
    const [a, b] = d.date_range, patch: Partial<typeof s> = { dataRange: [a, b] }
    if (!adopted.current) {
      adopted.current = true
      if (s.start < a || s.start > b) patch.start = a
      if (s.end > b || s.end < a) patch.end = b
      if (s.date < a || s.date > b) patch.date = b
      if (!linked && d.available_platforms.length) patch.platforms = d.available_platforms
    }
    // the harmonized series needs the MODIS Aqua reference; a union needs any sensor
    const ok = s.series === 'UNION' || d.available_series.includes(s.series === 'FUSED' ? 'MODIS' : s.series)
    if (d.available_series.length && !ok) patch.series = ['VIIRS_N20', 'VIIRS_SNPP', 'VIIRS_N21', 'MODIS'].find((x) => d.available_series.includes(x)) ?? d.available_series[0]
    s.set(patch)
  }, [d, linked])
}

/** Imports made with the command line tools show up without a reload. */
function useRevisionPolling() {
  useEffect(() => {
    const id = window.setInterval(async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const r = (await fetch('/api/health').then((x) => x.json())) as { dataset_revision: number }
        if (r.dataset_revision !== useApp.getState().revision) { clearCache(); useApp.getState().set({ revision: r.dataset_revision }) }
      } catch { /* the server sleeps or is offline: every page shows its own error state */ }
    }, 60000)
    return () => window.clearInterval(id)
  }, [])
}

/** Thin progress line: finished against started data requests of the current burst. */
function LoadBar() {
  const p = useLoadProgress()
  const [show, setShow] = useState<{ total: number; done: number } | null>(null)
  useEffect(() => {
    if (p.total > 0) { setShow(p); return }
    setShow((x) => (x ? { total: x.total, done: x.total } : null)) // finished: full for a moment, then gone
    const t = window.setTimeout(() => setShow(null), 450)
    return () => window.clearTimeout(t)
  }, [p])
  if (!show) return null
  return (
    <div className="relative z-[890] h-0" data-testid="load-bar">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-line" role="progressbar" aria-label="Loading data" aria-valuemin={0} aria-valuemax={show.total} aria-valuenow={show.done} aria-valuetext={`${show.done} of ${show.total} data requests finished`}>
        <div className={cls('h-full bg-ink transition-[width] duration-300 ease-out')} style={{ width: `${Math.max(6, Math.round((show.done / Math.max(1, show.total)) * 100))}%` }} />
      </div>
    </div>
  )
}
