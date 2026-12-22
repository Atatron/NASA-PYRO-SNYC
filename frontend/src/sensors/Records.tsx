// The records of FIRMS behind the map, one line per detection.
import { useState } from 'react'
import { useApi, type ObsRecord, type Observations } from '../api'
import { Answer, Finding, Page, Sheet } from '../atlas/Sheet'
import { Seg } from '../components/ui'
import { SAT_NAME } from '../past/WholeRecord'
import { filterParams, frameWindow, useApp, type FrameMode } from '../state'
import { SERIES_COLOR } from '../theme'
import { fmtDate, fmtNum } from '../util'

const SIZE = 50
interface Column { name: string; short?: string; of: (r: ObsRecord) => string | number | null; num?: boolean }
const has = (v: unknown) => v !== null && v !== undefined && v !== ''
const COLUMNS: Column[] = [
  { name: 'Day', of: (r) => r.acq_date, num: true },
  { name: 'Time, UTC', of: (r) => `${r.acq_hhmm.slice(0, 2)}:${r.acq_hhmm.slice(2)}`, num: true },
  { name: 'Satellite', of: (r) => SAT_NAME[r.platform] ?? r.platform },
  { name: 'Latitude', of: (r) => r.lat.toFixed(5), num: true },
  { name: 'Longitude', of: (r) => r.lon.toFixed(5), num: true },
  { name: 'Confidence', of: (r) => (/^\d+$/.test(r.conf_raw) ? `${r.conf_raw} of 100` : r.conf_cat) },
  { name: 'Fire power, MW', of: (r) => r.frp, num: true },
  { name: 'Pass', of: (r) => (r.daynight === 'D' ? 'day' : r.daynight === 'N' ? 'night' : null) },
  { name: 'Kind', of: (r) => (r.type_code === null ? 'not given' : r.type_label) },
  { name: 'Brightness, K', short: 'brightness', of: (r) => { const [a, b] = r.instrument === 'MODIS' ? [r.modis_brightness, r.modis_bright_t31] : [r.viirs_bright_ti4, r.viirs_bright_ti5]; return has(a) ? `${a}${has(b) ? ` and ${b}` : ''}` : null }, num: true },
  { name: 'Pixel, km', short: 'pixel size', of: (r) => (has(r.scan) && has(r.track) ? `${r.scan} by ${r.track}` : null), num: true },
  { name: 'Product', of: (r) => [r.source_product, r.version].filter(has).join(', ') },
  { name: 'File and line', short: 'source file', of: (r) => (r.source_file ? `${r.source_file.split(':').pop()}, ${r.source_row}` : null) },
]

export function Records() {
  const s = useApp(), [from, to] = frameWindow(s.date, s.frameMode), [page, setPage] = useState(0), [every, setEvery] = useState(false), range = s.dataRange, key = `${from}${to}${s.aoi}${every}`, [at, setAt] = useState(key)
  if (at !== key) { setAt(key); setPage(0) }
  const p = range ? filterParams({ ...s, start: range[0], end: range[1] }) : null
  const q = useApi<Observations>(p && s.platforms.length ? `/api/observations?${p}&window_start=${from}&window_end=${to}&limit=${SIZE}&offset=${page * SIZE}&include_filtered_out=${every}` : null), total = q.data?.total, when = s.frameMode === 1 ? `on ${fmtDate(s.date)}` : `from ${fmtDate(from)} to ${fmtDate(to)}`
  return (
    <Page testid="records">
      <Finding lead="Every line is one pixel in which a satellite found a fire, as FIRMS lists it. MODIS states its confidence as a number from 0 to 100 and VIIRS as low, nominal or high; the two are not the same measure.">{total === undefined ? `Detections ${when}` : `${fmtNum(total)} ${total === 1 ? 'detection' : 'detections'} ${when}`}</Finding>
      <Sheet open testid="record-list" title="Source records" actions={<>
        <label className="flex items-center gap-2 text-[13px] text-muted">{s.frameMode === 1 ? 'Day' : 'Last day'}<input type="date" className="field" aria-label="Last day shown" value={s.date} min={range?.[0]} max={range?.[1]} onChange={(e) => e.target.value && s.set({ date: e.target.value })} /></label>
        <Seg label="Days shown" value={s.frameMode} onChange={(v) => s.set({ frameMode: v as FrameMode })} options={[{ value: 1, label: '1 day' }, { value: 7, label: '7 days' }, { value: 30, label: '30 days' }]} />
        <label className="flex min-h-9 items-center gap-2 text-[13px] pointer-coarse:min-h-11"><input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />Also records that the filters remove</label></>}>
        <Answer q={q} what="The records" height={480}>{(d) => <Table d={d} page={page} onPage={setPage} />}</Answer>
      </Sheet>
    </Page>
  )
}

function Table({ d, page, onPage }: { d: Observations; page: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(d.total / SIZE)), columns = COLUMNS.filter((c) => d.records.some((r) => has(c.of(r)))), left = COLUMNS.filter((c) => !columns.includes(c)).map((c) => c.short ?? c.name.toLowerCase())
  if (!d.records.length) return <p className="text-sm text-muted">No detection in this area in these days. The filters can hide records: open Filters above, or tick the box to list them too.</p>
  return (
    <>
      <div className="scroll-box !max-h-[min(70vh,44rem)]" tabIndex={0} role="region" aria-label="Source records">
        <table className="data" data-testid="records-table"><thead><tr>{columns.map((c) => <th key={c.name} className="whitespace-nowrap">{c.name}</th>)}</tr></thead>
          <tbody>{d.records.map((r) => <tr key={r.rid}>{columns.map((c) => <td key={c.name} className={c.num ? 'num whitespace-nowrap' : 'whitespace-nowrap'}>{c.name === 'Satellite' && <span aria-hidden className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: SERIES_COLOR[r.platform] ?? SERIES_COLOR[r.series] }} />}{c.of(r) ?? 'n/a'}</td>)}</tr>)}</tbody></table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button type="button" className="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous {SIZE}</button><span className="num">{fmtNum(page * SIZE + 1)} to {fmtNum(page * SIZE + d.records.length)} of {fmtNum(d.total)}</span><button type="button" className="btn" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Next {SIZE}</button>
      </div>
      {left.length > 0 && <p className="mt-3 text-[13px] text-muted">Not in this copy of the archive: {left.join(', ')}.</p>}
    </>
  )
}
