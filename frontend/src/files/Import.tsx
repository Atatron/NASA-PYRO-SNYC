import { Readout, Sheet } from '../atlas/Sheet'
import { ErrorNote, Loading, Warnings } from '../components/ui'
import { fmtDate, fmtNum } from '../util'
import { useImport, type ImportReport } from './useImport'

const list = (r: Record<string, number>) => Object.entries(r).map(([k, v]) => `${k} ${fmtNum(v)}`).join(', ') || 'none'

export function Import() {
  const i = useImport()
  return (
    <Sheet testid="import" title="Add FIRMS files" lead="CSV files of MODIS or VIIRS as FIRMS delivers them, or a ZIP of them. They are checked first; nothing is stored until you say so. Importing the same file again changes nothing."
      notes={<p>Every row belongs to the day of its own time stamp in UTC, whatever the file is called. Rejected rows are counted by reason and can be downloaded. If an import fails, the archive stays as it was. For very large archives the command line is faster; see the README.</p>}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[13px] text-muted">Files<input type="file" multiple accept=".csv,.zip" data-testid="import-file" className="field mt-1 block w-full max-w-[26rem] py-1.5" onChange={(e) => i.choose(Array.from(e.target.files ?? []))} /></label>
        <button type="button" className="btn" data-testid="inspect-btn" disabled={!i.files.length || !!i.busy} onClick={() => void i.inspect()}>Check the files</button>
        <button type="button" className="btn btn-primary" data-testid="commit-btn" disabled={!i.ready || !!i.busy} onClick={() => void i.commit()}>Import them</button>
      </div>
      <div className="mt-5 space-y-5" aria-live="polite">
        {i.busy && <Loading label={i.busy} />}
        {i.error && <ErrorNote msg={i.error} />}
        {i.report && <Report r={i.report} />}
      </div>
    </Sheet>
  )
}

function Report({ r }: { r: ImportReport }) {
  const values: [string, string, string][] = [['files-processed', 'Files', fmtNum(r.files_processed)], ['rows-read', 'Rows read', fmtNum(r.rows_read)], ['accepted-rows', 'Accepted', fmtNum(r.accepted_rows)], ['rejected-rows', 'Rejected', fmtNum(r.rejected_rows)],
    ['new-observations', r.dry_run ? 'Would be new' : 'New records', fmtNum(r.new_observations)], ['duplicate-rows', 'Known already', fmtNum(r.duplicate_rows)], ['nrt-rows-superseded-by-sp', 'Provisional rows replaced', r.superseded_nrt_rows === null ? 'n/a' : fmtNum(r.superseded_nrt_rows)], ['dataset-revision', 'Revision of the archive', `${r.dataset_revision}`]]
  return (
    <div data-testid="import-report">
      <h3 className="display text-lg">{r.dry_run ? 'Checked, not stored yet' : r.revision_changed ? 'Imported' : 'Imported; the archive did not change'}</h3>
      <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">{values.map(([id, name, value]) => <Readout key={id} name={name} value={<span data-testid={`rep-${id}`}>{value}</span>} />)}</dl>
      <p className="mt-5 max-w-[80ch] text-sm leading-relaxed text-muted">{r.date_range ? `${fmtDate(r.date_range[0])} to ${fmtDate(r.date_range[1])}. ` : ''}Satellites: {list(r.platforms)}. Versions: {Object.keys(r.versions).join(', ') || 'none'}.{Object.keys(r.rejection_reasons).length > 0 && ` Rejected: ${list(r.rejection_reasons)}.`}</p>
      <Warnings items={r.warnings} />
      {r.files && r.files.length > 0 && (
        <details className="mt-4 text-[13px]"><summary className="cursor-pointer py-1 underline decoration-line underline-offset-4 hover:decoration-ink">Each of the {r.files.length} files</summary>
          <div className="scroll-box mt-2" tabIndex={0} role="region" aria-label="Files of this import"><table className="data"><thead><tr><th>File</th><th>Sensor</th><th>Satellites</th><th>Processing</th><th>Version</th><th>Rows</th><th>Accepted</th><th>Rejected</th><th>Result</th></tr></thead>
            <tbody>{r.files.map((f) => <tr key={f.file}><td>{f.file}</td><td>{f.instrument ?? 'unknown'}</td><td>{f.platforms.join(', ') || 'none'}</td><td>{f.stream}</td><td>{f.versions.join(', ') || 'none'}</td><td className="num">{fmtNum(f.rows_read)}</td><td className="num">{fmtNum(f.accepted)}</td><td className="num">{fmtNum(f.rejected)}</td><td>{[f.status, ...f.warnings].join('. ')}</td></tr>)}</tbody></table></div>
        </details>
      )}
      {!r.dry_run && <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm"><a className="link" href={`/api/imports/${r.batch_id}/report.json`} download>Full report (JSON)</a><a className="link" href={`/api/imports/${r.batch_id}/rejections.csv`} download>Rejected rows (CSV)</a></p>}
    </div>
  )
}
