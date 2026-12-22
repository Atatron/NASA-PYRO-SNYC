import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { clearCache, setCacheRevision, useApi, useLoadProgress, type Inventory, type Region } from './api'
import pkg from '../package.json'
import { ContextBar } from './components/ContextBar'
import { BottomNav, Header } from './components/Header'
import { Icon, Loading } from './components/ui'
import { WorkspaceTabs } from './components/WorkspaceTabs'
import { useInventory, useRegions } from './hooks'
import { useApp } from './state'
import { cls, fmtNum } from './util'
import { useView } from './workspace'
import GlobePage from './pages/GlobePage'
// the analysis pages load on demand: the globe and its opening need none of them
const FlatMap = lazy(() => import('./pages/FlatMap'))
const CalendarPage = lazy(() => import('./pages/CalendarPage'))
const HistoryPage = lazy(() => import('./pages/HistoryPage'))
const Workbench = lazy(() => import('./pages/Workbench'))
const DataMethods = lazy(() => import('./pages/DataMethods'))
const HarmonizationPage = lazy(() => import('./pages/HarmonizationPage'))
const InsightsPage = lazy(() => import('./pages/InsightsPage'))

const phone = () => Math.min(window.screen.width, window.screen.height) < 600

export default function App() {
  const s = useApp(), view = useView(), inv = useInventory(), regions = useRegions()
  useInventoryAdoption(inv.data)
  useRevisionPolling()
  const globe = s.page === 'story' || (s.page === 'explore' && s.surface === 'globe' && !view.noGlobe)
  // once opened the globe stays alive behind the other pages, so coming back is instant; phones free the memory instead
  const opened = useRef(false)
  opened.current ||= globe
  const total = inv.data?.observations_total, range = inv.data?.date_range
  const dataset = total && range ? `NASA FIRMS, ${range[0].slice(0, 4)} to ${range[1].slice(0, 4)}, ${fmtNum(total)} detections` : null
  return (
    <div className="flex h-full flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[2000] focus:bg-ink focus:p-2 focus:text-bg">Skip to content</a>
      <Header over={globe} dataset={dataset} />
      {(globe || (opened.current && !phone())) && <div className={globe ? 'contents' : 'hidden'}><GlobePage active={globe} regions={regions} /></div>}
      {!globe && <AnalysisPages regions={regions} inv={inv} />}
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
      <DemoNote />
      <main id="main" className="min-h-0 flex-1 overflow-auto max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
        {!empty && inv.data && <WorkspaceTabs />}
        {inv.error && <div className="p-6"><div role="alert" className="panel p-4 text-sm">The analysis server does not answer ({inv.error}). The globe works without it; reload this page in a minute. Running it yourself: start the backend first.</div></div>}
        <Suspense fallback={<div className="p-6"><Loading label="Loading the page" /></div>}>
          {empty && s.page !== 'data' ? <NothingImported />
            : s.page === 'data' ? <DataMethods />
              : !inv.data ? (!inv.error && <div className="p-6"><Loading label="Waking the analysis server. The first visit in a while takes up to 20 seconds." /></div>)
                : s.page === 'explore' || s.page === 'story' ? <FlatMap />
                  : s.page === 'calendar' ? <CalendarPage />
                    : s.page === 'history' ? <HistoryPage />
                      : s.page === 'harmonization' ? <HarmonizationPage regions={regions} />
                        : s.page === 'insights' ? <InsightsPage regions={regions} view={view.insView} />
                          : <Workbench view={view.wbView} />}
        </Suspense>
      </main>
    </>
  )
}

function NothingImported() {
  const set = useApp((s) => s.set)
  return (
    <div className="mx-auto max-w-xl p-8">
      <div className="panel p-6">
        <h1 className="display text-xl">No data imported yet</h1>
        <p className="mt-2 text-sm text-muted">Import FIRMS MODIS and VIIRS files (CSV or ZIP) to begin. Nothing is shown until real observations exist.</p>
        <button type="button" className="btn btn-primary mt-4" onClick={() => set({ page: 'data' })}>Go to Methods, Import</button>
      </div>
    </div>
  )
}

/** Takes over the range and the satellites of the data that the server holds. */
function useInventoryAdoption(d: Inventory | null) {
  const [linked] = useState(() => new URLSearchParams(window.location.hash.slice(1)).has('platforms'))
  useEffect(() => {
    if (!d) return
    const s = useApp.getState()
    setCacheRevision(`${d.dataset_revision}-${d.processing_version}-${d.observations_total}-${d.date_range?.join('_') ?? ''}-${pkg.version}`)
    if (d.dataset_revision !== s.revision) { clearCache(); s.set({ revision: d.dataset_revision }) }
    if (!d.date_range) return
    const [a, b] = d.date_range, patch: Partial<typeof s> = { dataRange: [a, b] }
    if (!s.dataRange) {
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

function DemoNote() {
  const health = useApi<{ readonly?: boolean; demo_note?: string | null }>('/api/health'), view = useView()
  if (!health.data?.readonly || view.demoHidden) return null
  const hide = () => { view.set({ demoHidden: true }); try { sessionStorage.setItem('pyrosync-demo-bar', 'hidden') } catch { /* storage unavailable: it comes back on the next visit */ } }
  return (
    <div className="flex items-start gap-2 border-b border-line bg-soft px-4 py-1.5 text-xs text-muted lg:px-6" role="note" data-testid="demo-bar">
      <span className="min-w-0 flex-1">Read-only online version. {health.data.demo_note ?? ''} New data can be imported in a local installation.</span>
      <button type="button" className="-my-1 flex h-7 w-7 shrink-0 items-center justify-center hover:text-ink active:bg-line" aria-label="Dismiss this note" onClick={hide}><Icon name="x" className="h-3.5 w-3.5" /></button>
    </div>
  )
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
