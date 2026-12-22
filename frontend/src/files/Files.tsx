// Files out and files in: downloads of this view, a saved view, and on a local installation new data.
import { useState, type ReactNode } from 'react'
import { useApi, type Region } from '../api'
import { Answer, Finding, Page, Sheet } from '../atlas/Sheet'
import { FileLink } from '../components/FileLink'
import { changedFilters } from '../components/FilterPanel'
import { ErrorNote } from '../components/ui'
import { shortName } from '../globe/area'
import { applyViewConfig, useApp, viewConfig } from '../state'
import { downloadBlob, fmtNum } from '../util'
import { resultFiles, viewFiles, type Download } from './downloads'
import { Import } from './Import'
import { Refresh } from './Refresh'

export function Files({ regions }: { regions: Region[] }) {
  const s = useApp(), readonly = useApi<{ readonly?: boolean }>('/api/health').data?.readonly, named = regions.find((r) => r.id === s.aoi), area = named ? shortName(named.name) : s.aoi === 'none' ? 'the whole archive' : 'your area', changed = changedFilters(s)
  return (
    <Page testid="files">
      <Finding lead="Each file carries the area, the days and the filters of the page, and each ZIP a list of them with the version of the data and the time of the export. The numbers are the ones on the screen.">Take {area} with you</Finding>
      <Sheet open testid="downloads" title="This view" lead={changed > 0 ? `With ${changed} changed ${changed === 1 ? 'filter' : 'filters'}.` : 'With the default filters.'}><Rows files={viewFiles(s)} /></Sheet>
      <Sheet testid="results" title="Results over the whole record" lead="The server works these out when you ask for them."><Rows files={resultFiles(s)} /></Sheet>
      <SavedView />
      {readonly === true && <ReadOnly />}
      {readonly === false && <><Import /><Refresh /><Batches /></>}
    </Page>
  )
}

function Rows({ files }: { files: Download[] }) {
  return (
    <ul>{files.map((f, i) => (
      <li key={f.id} className={`grid items-center gap-x-8 gap-y-1 py-3 text-sm md:grid-cols-[16rem_minmax(0,1fr)_11rem_7rem] ${i ? 'border-t border-line' : ''}`}>
        <b>{f.name}</b><span className="text-muted">{f.what}</span><span className="text-muted">{f.format}</span>
        {f.href ? <FileLink className="btn justify-self-start max-md:mt-2 md:justify-self-end" href={f.href} data-testid={`download-${f.id}`} aria-label={`Download ${f.name}, ${f.format}`}>Download</FileLink> : <span className="btn cursor-not-allowed justify-self-start opacity-45 max-md:mt-2 md:justify-self-end" aria-disabled="true">Download</span>}
      </li>))}</ul>
  )
}

function SavedView() {
  const set = useApp((s) => s.set), [error, setError] = useState<string | null>(null)
  const open = async (f?: File) => {
    if (!f) return
    try { set({ ...applyViewConfig(JSON.parse(await f.text())), page: 'explore' }); setError(null) } catch (e) { setError(e instanceof SyntaxError ? 'This file holds no JSON, so it is not a saved view.' : (e as Error).message) }
  }
  return (
    <Sheet testid="saved-view" title="A saved view" lead="A small file with the area, day, satellites and filters. It holds settings only, never data. An area that you drew is known on this computer only; send its boundary along.">
      <div className="flex flex-wrap items-end gap-3">
        <button type="button" className="btn" onClick={() => downloadBlob(JSON.stringify(viewConfig(useApp.getState()), null, 2), 'pyrosync_view.json', 'application/json')}>Save this view</button>
        <label className="text-[13px] text-muted">Open a saved view<input type="file" accept=".json,application/json" data-testid="view-file" className="field mt-1 block w-full max-w-[26rem] py-1.5" onChange={(e) => void open(e.target.files?.[0])} /></label>
      </div>
      {error && <div className="mt-4"><ErrorNote msg={error} /></div>}
    </Sheet>
  )
}

const Command = ({ on, children }: { on: string; children: ReactNode }) => <div className="grid gap-x-8 gap-y-1 border-t border-line py-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]"><dt className="font-bold">{on}</dt><dd><code className="num select-all">{children}</code></dd></div>

function ReadOnly() {
  return (
    <Sheet testid="readonly-notice" title="Adding new data" lead="This online copy is read-only, so files cannot be imported here. The same program runs on your own computer, where it takes FIRMS files and, with a free key from NASA, fetches new days by itself."
      actions={<a className="btn" href="https://github.com/Atatron/NASA-PYRO-SNYC#readme" target="_blank" rel="noreferrer">Open the instructions</a>}>
      <dl><Command on="Windows">scripts\start.bat</Command><Command on="macOS and Linux">./scripts/start.sh</Command></dl>
    </Sheet>
  )
}

interface Batch { batch_id: string; origin: string; label: string; rows_read: number; new_observations: number; duplicate_rows: number; rejected_rows: number; superseded_nrt_rows: number | null; dataset_revision: number }

function Batches() {
  const rev = useApp((s) => s.revision), q = useApi<{ batches: Batch[] }>(`/api/imports?_rev=${rev}`)
  return (
    <Sheet testid="batches" title="Imports so far">
      <Answer q={q} what="The list of imports" height={120}>{(d) => (d.batches.length === 0 ? <p className="text-sm text-muted">Nothing has been imported yet.</p> : (
        <div className="scroll-box" tabIndex={0} role="region" aria-label="Imports so far"><table className="data"><thead><tr><th>Import</th><th>From</th><th>Rows read</th><th>New</th><th>Known already</th><th>Rejected</th><th>Replaced</th><th>Revision</th><th>Files</th></tr></thead>
          <tbody>{d.batches.map((b) => <tr key={b.batch_id}><td>{b.label || b.batch_id}</td><td>{b.origin}</td><td className="num">{fmtNum(b.rows_read)}</td><td className="num">{fmtNum(b.new_observations)}</td><td className="num">{fmtNum(b.duplicate_rows)}</td><td className="num">{fmtNum(b.rejected_rows)}</td><td className="num">{fmtNum(b.superseded_nrt_rows ?? 0)}</td><td className="num">{b.dataset_revision}</td>
            <td className="whitespace-nowrap"><a className="link" href={`/api/imports/${b.batch_id}/report.json`}>report</a>, <a className="link" href={`/api/imports/${b.batch_id}/rejections.csv`}>rejected rows</a></td></tr>)}</tbody></table></div>))}</Answer>
    </Sheet>
  )
}
