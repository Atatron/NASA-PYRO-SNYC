// The views inside Insights and Harmonization, and the line that closes every analysis page.
import { useApi } from '../api'
import { useApp } from '../state'
import { useView, workspaceOf } from '../workspace'

interface View { id: string; label: string; here: boolean; open: () => void }

export function Views() {
  const s = useApp(), v = useView(), ws = workspaceOf(s.page)
  const lists: Partial<Record<typeof ws, View[]>> = {
    insights: [
      { id: 'tracker', label: 'This season', here: s.page === 'insights' && v.insView === 'tracker', open: () => { v.set({ insView: 'tracker' }); s.set({ page: 'insights' }) } },
      { id: 'history', label: 'Past years', here: s.page === 'history', open: () => s.set({ page: 'history' }) },
      { id: 'climate', label: 'El Niño and the Indian Ocean', here: s.page === 'insights' && v.insView === 'climate', open: () => { v.set({ insView: 'climate' }); s.set({ page: 'insights' }) } },
    ],
    harmonization: [
      { id: 'audit', label: 'One scale', here: s.page === 'harmonization', open: () => s.set({ page: 'harmonization' }) },
      { id: 'series', label: 'Satellites side by side', here: s.page === 'workbench' && v.wbView === 'series', open: () => { v.set({ wbView: 'series' }); s.set({ page: 'workbench' }) } },
      { id: 'records', label: 'Source records', here: s.page === 'workbench' && v.wbView === 'records', open: () => { v.set({ wbView: 'records' }); s.set({ page: 'workbench' }) } },
    ],
  }
  const list = lists[ws]
  if (!list) return null
  return (
    <nav aria-label={ws === 'insights' ? 'Views of Insights' : 'Views of Harmonization'} data-testid="ws-tabs" className="mx-auto max-w-[1560px] px-4 pt-4 md:px-8 lg:px-12">
      <div className="views">{list.map((x) => <button key={x.id} type="button" data-testid={`view-${x.id}`} aria-current={x.here ? 'true' : undefined} onClick={x.open}>{x.label}</button>)}</div>
    </nav>
  )
}

export function PageFoot() {
  const health = useApi<{ readonly?: boolean; demo_note?: string | null }>('/api/health').data
  return (
    <footer className="mx-auto max-w-[1560px] px-4 pb-10 md:px-8 lg:px-12">
      <div className="max-w-[90ch] border-t border-line pt-4 text-[13px] leading-relaxed text-muted">
        <p>PyroSync is an independent prototype. It is not an official NASA application and not a warning service. Fire detections: NASA FIRMS.</p>
        {health?.readonly && <p className="mt-1" data-testid="demo-bar">This online copy is read-only. {health.demo_note ?? ''} New files can be imported in a local installation.</p>}
      </div>
    </footer>
  )
}
