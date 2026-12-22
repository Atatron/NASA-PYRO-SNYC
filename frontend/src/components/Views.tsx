// The views inside Insights and Harmonization, and the line that closes every analysis page.
import { useApi } from '../api'
import { useApp, type AppState } from '../state'
import { useView, workspaceOf, type ViewState } from '../workspace'
import { PageLink } from './PageLink'

interface View { id: string; label: string; here: boolean; to: Partial<AppState>; view?: Partial<ViewState> }

export function Views() {
  const s = useApp(), v = useView(), ws = workspaceOf(s.page)
  const lists: Partial<Record<typeof ws, View[]>> = {
    insights: [
      { id: 'tracker', label: 'This season', here: s.page === 'insights' && v.insView === 'tracker', to: { page: 'insights' }, view: { insView: 'tracker' } },
      { id: 'history', label: 'Past years', here: s.page === 'history', to: { page: 'history' } },
      { id: 'climate', label: 'Oceans', here: s.page === 'insights' && v.insView === 'climate', to: { page: 'insights' }, view: { insView: 'climate' } },
    ],
    harmonization: [
      { id: 'audit', label: 'One scale', here: s.page === 'harmonization', to: { page: 'harmonization' } },
      { id: 'series', label: 'Satellites side by side', here: s.page === 'workbench' && v.wbView === 'series', to: { page: 'workbench' }, view: { wbView: 'series' } },
      { id: 'records', label: 'Source records', here: s.page === 'workbench' && v.wbView === 'records', to: { page: 'workbench' }, view: { wbView: 'records' } },
    ],
    methods: [
      { id: 'method', label: 'How the numbers are made', here: v.metView === 'method', to: { page: 'data' }, view: { metView: 'method' } },
      { id: 'files', label: 'Files out and in', here: v.metView === 'files', to: { page: 'data' }, view: { metView: 'files' } },
    ],
  }
  const list = lists[ws], name = { insights: 'Insights', harmonization: 'Harmonization', methods: 'Methods' }[ws as string]
  if (!list) return null
  return (
    <nav aria-label={`Views of ${name}`} data-testid="ws-tabs" className="mx-auto print:hidden max-w-[1560px] px-4 pt-4 md:px-8 lg:px-12">
      <div className="views">{list.map((x) => <PageLink key={x.id} to={x.to} view={x.view} data-testid={`view-${x.id}`} aria-current={x.here ? 'page' : undefined}>{x.label}</PageLink>)}</div>
    </nav>
  )
}

export function PageFoot() {
  const health = useApi<{ readonly?: boolean }>('/api/health').data
  return (
    <footer className="mx-auto print:hidden max-w-[1560px] px-4 pb-10 md:px-8 lg:px-12">
      <div className="max-w-[90ch] border-t border-line pt-4 text-[13px] leading-relaxed text-muted">
        <p>PyroSync is an independent prototype. It is not an official NASA application and not a warning service. Fire detections: NASA FIRMS.</p>
        {health?.readonly && <p className="mt-1" data-testid="demo-bar">This online copy is read-only. To add data, run PyroSync on your own computer.</p>}
      </div>
    </footer>
  )
}
