// The sum behind one harmonized number, with the real counts of a day.
import type { CSSProperties } from 'react'
import type { Trace, TraceRow } from './trace'
import { SAT_NAME } from '../past/WholeRecord'
import { SERIES_COLOR } from '../theme'
import { cls, fmtNum } from '../util'

const ROW = 'grid grid-cols-1 items-center gap-x-6 gap-y-2 md:grid-cols-[8.5rem_minmax(0,1fr)_6.5rem_minmax(0,1fr)]'
const ROOM = 80 // percent of a column that the longest bar takes; the number stands behind it

export function Worked({ t, day }: { t: Trace; day: string }) {
  const most = Math.max(...t.rows.map((r) => r.count ?? 0), 1), high = Math.max(...t.rows.map((r) => r.value ?? 0), 1), at = t.mean === null ? null : (t.mean / high) * ROOM
  return (
    <div data-testid="worked">
      <div role="table" aria-label={`The counts of ${day} put on one scale`}>
        <div role="row" className={`${ROW} pb-2 text-[13px] text-muted max-md:sr-only`}><span role="columnheader">Satellite</span><span role="columnheader">Detections it reported</span><span role="columnheader">Ratio</span><span role="columnheader">On the scale of Aqua</span></div>
        {t.rows.map((r) => <Row key={r.key} r={r} most={most} high={high} at={at} />)}
      </div>
      <div className={`${ROW} border-t border-ink pt-4`}>
        <p className="text-sm md:col-span-3">{t.mean === null ? 'No satellite with a tested ratio has a record of this day, so it has no harmonized number.' : t.used === 1 ? 'One satellite with a tested ratio has a record of this day. Its value is the harmonized number.' : `Added and divided by ${['', '', 'two', 'three', 'four'][t.used] ?? t.used}, the satellites with a tested ratio and a record of this day`}</p>
        <p className="display num text-[2rem] md:ml-[var(--at)] md:w-max md:-translate-x-1/2" style={{ '--at': `${Math.max(12, at ?? 12)}%` } as CSSProperties} data-testid="worked-mean">{t.mean === null ? 'n/a' : fmtNum(t.mean, t.mean < 100 ? 1 : 0)}</p>
      </div>
    </div>
  )
}

function Row({ r, most, high, at }: { r: TraceRow; most: number; high: number; at: number | null }) {
  return (
    <div role="row" className={`${ROW} border-t border-line max-md:py-4`}>
      <span role="rowheader" className="flex items-center gap-2.5 text-sm font-bold"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SERIES_COLOR[r.key] }} />{SAT_NAME[r.key]}</span>
      <Bar share={(r.count ?? 0) / most} color={SERIES_COLOR[r.key]} text={r.count === null ? 'no record' : fmtNum(r.count)} />
      <span role="cell" className={cls('num text-sm text-muted', r.factor === null && 'max-md:hidden')}>{r.factor === null ? 'none' : `times ${r.factor === 1 ? '1' : r.factor.toFixed(4)}`}</span>
      {r.factor === null
        ? <span role="cell" className="text-sm text-muted md:py-4">Not used: passes in the morning and fails the test against Aqua</span>
        : <Bar share={(r.value ?? 0) / high} color="var(--c-ink)" text={r.value === null ? 'no record' : fmtNum(r.value)} line={at} />}
    </div>
  )
}

function Bar({ share, color, text, line }: { share: number; color: string; text: string; line?: number | null }) {
  return (
    <span role="cell" className="relative flex h-6 items-center gap-2.5 md:h-14">
      {line != null && <span aria-hidden className="absolute inset-y-0 hidden border-l-2 border-dotted border-ink md:block" style={{ left: `${line}%` }} />}
      <span aria-hidden className="relative h-4 shrink-0" style={{ width: `${share * ROOM}%`, minWidth: share > 0 ? 2 : 0, background: color }} />
      {line != null && share * ROOM > line && <span aria-hidden className="absolute hidden h-4 border-l-2 border-dotted border-bg md:block" style={{ left: `${line}%` }} />}
      <span className="num relative text-sm">{text}</span>
    </span>
  )
}
