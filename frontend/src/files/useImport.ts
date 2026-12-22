// Upload, inspection and import of FIRMS files into a local archive. Nothing is stored before the second step.
import { useState } from 'react'
import { clearCache, postJSON } from '../api'
import { useApp } from '../state'
import { fmtNum } from '../util'

export interface FileReport { file: string; instrument: string | null; platforms: string[]; stream: string; versions: string[]; rows_read: number; accepted: number; rejected: number; status: string; declared_window: [string, string] | null; warnings: string[] }
export interface ImportReport {
  batch_id: string; status: string; dry_run: boolean; files_processed: number; rows_read: number; accepted_rows: number; rejected_rows: number
  new_observations: number; duplicate_rows: number; superseded_nrt_rows: number | null; date_range: [string, string] | null
  platforms: Record<string, number>; versions: Record<string, number>; warnings: string[]; dataset_revision: number; revision_changed: boolean
  rejection_reasons: Record<string, number>; files?: FileReport[]
}
interface Job { status: string; error: string | null; report: ImportReport | null; progress?: { stage: string; index: number; total: number; rows_read: number } }

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init), j = (await r.json().catch(() => null)) as (T & { detail?: unknown }) | null
  if (!r.ok || !j) throw new Error(typeof j?.detail === 'string' ? j.detail : `The server answered ${r.status}`)
  return j
}

async function finished(id: string, onStep: (text: string) => void): Promise<ImportReport> {
  for (;;) {
    await new Promise((r) => setTimeout(r, 700))
    const j = await send<Job>(`/api/imports/jobs/${id}`)
    if (j.status === 'done' && j.report) return j.report
    if (j.status === 'error') throw new Error(j.error ?? 'The import stopped without a reason')
    if (j.progress?.stage === 'reading') onStep(`Reading file ${j.progress.index + 1} of ${j.progress.total}, ${fmtNum(j.progress.rows_read)} rows so far`)
  }
}

export function useImport() {
  const [files, setFiles] = useState<File[]>([]), [uploaded, setUploaded] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [report, setReport] = useState<ImportReport | null>(null)
  const run = async (first: string, work: () => Promise<void>) => {
    setError(null); setBusy(first)
    try { await work() } catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }
  const job = async (upload: string, dry: boolean) => setReport(await finished((await postJSON<{ job_id: string }>('/api/imports', { upload_id: upload, dry_run: dry })).job_id, setBusy))
  return {
    files, busy, error, report, ready: !!uploaded && !!report?.dry_run,
    choose: (f: File[]) => { setFiles(f); setUploaded(null); setReport(null); setError(null) },
    inspect: () => run('Uploading the files', async () => {
      const body = new FormData()
      files.forEach((f) => body.append('files', f))
      const { upload_id } = await send<{ upload_id: string }>('/api/uploads', { method: 'POST', body })
      setUploaded(upload_id)
      setBusy('Checking every row. Nothing is stored yet')
      await job(upload_id, true)
    }),
    commit: () => run('Storing the records', async () => {
      if (!uploaded) return
      await job(uploaded, false)
      setUploaded(null); setFiles([]); clearCache()
      const health = await send<{ dataset_revision: number }>('/api/health')
      useApp.getState().set({ revision: health.dataset_revision })
    }),
  }
}
