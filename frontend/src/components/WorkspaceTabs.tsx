import { useApp } from '../state'
import { useView, workspaceOf } from '../workspace'
import { Seg } from './ui'

const GATES: Record<string, [number, string[]]> = { default: [30, ['nominal', 'high']], high: [80, ['high']], all: [0, ['low', 'nominal', 'high']] }

/** Views within Insights and Harmonization. */
export function WorkspaceTabs() {
  const s = useApp(), v = useView(), ws = workspaceOf(s.page)
  if (ws === 'insights') {
    return (
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 lg:px-6 lg:pt-6" data-testid="ws-tabs">
        <Seg label="Insights view" value={s.page === 'history' ? 'history' : v.insView}
          onChange={(x) => { if (x === 'history') s.set({ page: 'history' }); else { v.set({ insView: x }); s.set({ page: 'insights' }) } }}
          options={[{ value: 'tracker', label: 'Season tracker' }, { value: 'history', label: 'Seasonal history' }, { value: 'climate', label: 'Climate, ENSO and IOD' }]} />
      </div>
    )
  }
  if (ws !== 'harmonization') return null
  const gate = Object.entries(GATES).find(([, [m, c]]) => m === s.modisMinConf && c.join() === s.viirsConf.join())?.[0] ?? 'custom'
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-4 lg:px-6 lg:pt-6" data-testid="ws-tabs">
      <Seg label="Harmonization view" value={s.page === 'harmonization' ? 'audit' : v.wbView}
        onChange={(x) => { if (x === 'audit') s.set({ page: 'harmonization' }); else { v.set({ wbView: x }); s.set({ page: 'workbench' }) } }}
        options={[{ value: 'audit', label: 'Calibration audit' }, { value: 'series', label: 'Sensor workbench' }, { value: 'records', label: 'Source records' }]} />
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-muted">Grid
          <select className="field" aria-label="Grid resolution" value={s.gridMode === 'auto' ? 'auto' : s.grid}
            onChange={(e) => { const x = e.target.value; s.set(x === 'auto' ? { gridMode: 'auto' } : { gridMode: 'manual', grid: Number(x) }) }}>
            <option value="auto">Auto ({s.grid}° statistics)</option><option value={0.25}>0.25°</option><option value={0.1}>0.1°</option><option value={0.05}>0.05°</option><option value={0.01}>0.01°</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted">Confidence
          <select className="field" aria-label="Confidence gate" value={gate} onChange={(e) => { const p = GATES[e.target.value]; if (p) s.set({ modisMinConf: p[0], viirsConf: p[1] }) }}>
            <option value="default">Nominal and high (default)</option><option value="high">High only</option><option value="all">All, including low</option>
            {gate === 'custom' && <option value="custom">Custom (see Filters)</option>}
          </select>
        </label>
      </div>
    </div>
  )
}
