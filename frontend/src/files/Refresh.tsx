// New detections straight from NASA's FIRMS API into a local archive.
import { useEffect, useState } from 'react'
import { clearCache, postJSON, useApi } from '../api'
import { Answer, Sheet } from '../atlas/Sheet'
import { ErrorNote } from '../components/ui'
import { useApp } from '../state'
import { fmtNum } from '../util'

interface Job { id: string; status: string; message: string; error: string | null; windows_done: number; windows_total: number; rows_downloaded: number; cached_hits: number }
interface Status { key_configured: boolean; sources: string[]; max_day_range: number }
const over = (j: Job) => ['done', 'error', 'cancelled'].includes(j.status)
const SIDES = [['west', 'West'], ['south', 'South'], ['east', 'East'], ['north', 'North']] as const

export function Refresh() {
  const st = useApi<Status>('/api/firms/status')
  return (
    <Sheet testid="refresh" title="Fetch new detections from FIRMS" lead="Needs a free key from NASA. It is read from the .env file on this computer and never reaches the browser.">
      <Answer q={st} what="The state of the connection to FIRMS" height={120}>{(d) => (d.key_configured ? <Form d={d} /> : <p className="max-w-[72ch] text-sm leading-relaxed">No key is set. Everything else works without one. To use this, put <code>FIRMS_MAP_KEY</code> into the .env file and start PyroSync again. <a className="link" href="https://firms.modaps.eosdis.nasa.gov/api/map_key/" target="_blank" rel="noreferrer">Request a key from NASA</a></p>)}</Answer>
    </Sheet>
  )
}

function Form({ d }: { d: Status }) {
  const start = useApp((s) => s.end), set = useApp((s) => s.set), [form, setForm] = useState({ source: d.sources[0] ?? '', west: 95, south: -11, east: 141, north: 6, start, end: start }), [job, setJob] = useState<Job | null>(null), [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!job || over(job)) return
    const t = window.setTimeout(async () => {
      try {
        const next = (await fetch(`/api/firms/jobs/${job.id}`).then((r) => r.json())) as Job
        setJob(next)
        if (next.status === 'done') { clearCache(); set({ revision: ((await fetch('/api/health').then((r) => r.json())) as { dataset_revision: number }).dataset_revision }) }
      } catch (e) { setError((e as Error).message) }
    }, 1000)
    return () => window.clearTimeout(t)
  }, [job, set])
  const upd = (k: string, v: string | number) => setForm({ ...form, [k]: v }), running = !!job && !over(job)
  const begin = async () => { setError(null); try { setJob(await postJSON<Job>('/api/firms/jobs', form)) } catch (e) { setError((e as Error).message) } }
  const cancel = async () => { if (job) try { setJob(await postJSON<Job>(`/api/firms/jobs/${job.id}/cancel`, {})) } catch (e) { setError((e as Error).message) } }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 text-[13px] text-muted">
        <label>Product<select className="field mt-1 block" value={form.source} onChange={(e) => upd('source', e.target.value)}>{d.sources.map((x) => <option key={x}>{x}</option>)}</select></label>
        {SIDES.map(([k, name]) => <label key={k}>{name}<input type="number" step="0.01" className="field num mt-1 block w-24" value={form[k]} onChange={(e) => upd(k, Number(e.target.value))} /></label>)}
        <label>From<input type="date" className="field mt-1 block" value={form.start} onChange={(e) => upd('start', e.target.value)} /></label>
        <label>To<input type="date" className="field mt-1 block" value={form.end} onChange={(e) => upd('end', e.target.value)} /></label>
        <button type="button" className="btn btn-primary" disabled={running} onClick={() => void begin()}>Fetch them</button>
        {running && <button type="button" className="btn" onClick={() => void cancel()}>Stop</button>}
      </div>
      <p className="max-w-[72ch] text-[13px] leading-relaxed text-muted">FIRMS answers at most {d.max_day_range} days at a time, so longer spans are fetched in pieces and kept on this computer. What arrives passes the same checks as an uploaded file.</p>
      {error && <ErrorNote msg={error} />}
      {job && <p className="text-sm" role="status">{job.windows_done} of {job.windows_total} pieces, {fmtNum(job.rows_downloaded)} rows{job.cached_hits > 0 && `, ${job.cached_hits} from this computer`}. {job.error ?? job.message}</p>}
    </div>
  )
}
