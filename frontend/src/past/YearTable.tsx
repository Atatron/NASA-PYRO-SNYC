// Every year and every satellite in numbers. Detections come from the packed record, the other measures from the server.
import { useMemo, useState } from 'react'
import type { History } from '../api'
import { Answer } from '../atlas/Sheet'
import { Seg } from '../components/ui'
import { useAnswer } from '../record/answers'
import { yearRows, yearTotal } from '../record/series'
import type { Satellites } from '../record/usePacked'
import { filterParams, useApp } from '../state'
import { SERIES_COLOR } from '../theme'
import { addDays, fmtFine } from '../util'
import { SAT_NAME } from './WholeRecord'

type Measure = 'detections' | 'sum_daily_cells' | 'distinct_cells' | 'frp_sum'
const MEASURES: { value: Measure; label: string }[] = [{ value: 'detections', label: 'Detections' }, { value: 'sum_daily_cells', label: 'Cells a day, added up' }, { value: 'distinct_cells', label: 'Cells' }, { value: 'frp_sum', label: 'Fire power, MW' }]
const NAME: Record<string, string> = { ...SAT_NAME, UNION: 'Any of them', FUSED: 'Harmonized' }
interface Row { year: number; cells: (number | null)[]; note: string }

export function YearTable({ sats }: { sats: Satellites }) {
  const [measure, setMeasure] = useState<Measure>('detections')
  return (
    <>
      <div className="mb-4"><Seg<Measure> label="Measure" value={measure} onChange={setMeasure} options={MEASURES} /></div>
      {measure === 'detections' ? <Counted sats={sats} /> : <Asked measure={measure} />}
    </>
  )
}

function Counted({ sats }: { sats: Satellites }) {
  const { keys, rows } = useMemo(() => {
    const lines = [...sats.each, ...(sats.fused ? [{ key: 'FUSED', values: sats.fused }] : [])], n = lines[0]?.values.length ?? 0
    const rows: Row[] = yearRows({ start: sats.start, end: addDays(sats.start, Math.max(0, n - 1)) }).map((r) => {
      const t = lines.map((l) => yearTotal(l.values, r)), days = Math.max(0, ...t.map((x) => x.known))
      return { year: r.year, cells: t.map((x) => (x.known ? x.total : null)), note: days < r.days ? `${days} of ${r.days} days` : '' }
    })
    return { keys: lines.map((l) => l.key), rows }
  }, [sats])
  return <Table keys={keys} rows={rows} />
}

function Asked({ measure }: { measure: Measure }) {
  const s = useApp(), [from, to] = s.dataRange ?? ['', ''], q = useAnswer<History>(from ? `/api/history?${filterParams({ ...s, start: from, end: to })}` : null)
  return (
    <Answer q={q} what="Every year" height={420}>
      {(d) => {
        const keys = Object.keys(d.series_labels).filter((k) => k !== 'FUSED' && (k !== 'UNION' || measure !== 'frp_sum'))
        return <Table keys={keys} rows={d.years.map((y) => ({ year: y.year, cells: keys.map((k) => (y.series[k] && y.series[k].days_unknown < y.days_in_range ? Number(y.series[k][measure] ?? 0) : null)), note: y.days_in_range < y.days_in_year ? `${y.days_in_range} of ${y.days_in_year} days` : '' }))} />
      }}
    </Answer>
  )
}

function Table({ keys, rows }: { keys: string[]; rows: Row[] }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Every year and satellite, scrolls sideways">
      <table className="num w-full min-w-[44rem] text-sm" data-testid="year-table">
        <thead><tr className="border-b border-edge text-[13px] text-muted"><th scope="col" className="sticky left-0 bg-bg py-2 pr-4 text-left font-normal">Year</th>{keys.map((k) => <th key={k} scope="col" className="py-2 pl-4 text-right font-normal"><span className="mr-1.5 inline-block h-2 w-2" style={{ background: SERIES_COLOR[k] }} />{NAME[k] ?? k}</th>)}<th scope="col" className="py-2 pl-4 text-right font-normal">Record</th></tr></thead>
        <tbody>{[...rows].reverse().map((r) => (
          <tr key={r.year} className="border-b border-line hover:bg-hover"><th scope="row" className="sticky left-0 bg-bg py-1.5 pr-4 text-left font-bold">{r.year}</th>{r.cells.map((v, i) => <td key={keys[i]} className={`py-1.5 pl-4 text-right ${keys[i] === 'FUSED' ? 'font-bold' : ''}`}>{v === null ? <span className="sr-only">not in orbit or no record</span> : fmtFine(v)}</td>)}<td className="py-1.5 pl-4 text-right text-muted">{r.note || 'whole year'}</td></tr>
        ))}</tbody>
      </table>
    </div>
  )
}
