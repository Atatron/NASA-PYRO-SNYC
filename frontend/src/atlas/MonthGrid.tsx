// The chosen month as a calendar sheet. Zero, unknown and outside the record each look different.
import { useRef, type KeyboardEvent } from 'react'
import { useApp, type Metric } from '../state'
import { inkOn, rampColor } from '../theme'
import { MONTHS, addDays, cls, daysInMonth, diffDays, fmtDate, isoWeekday } from '../util'
import { Icon } from '../components/ui'
import { amount } from './words'

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

export function MonthGrid({ start, values, max, metric, noun, flagged }: { start: string; values: Float32Array; max: number; metric: Metric; noun: string; flagged: Map<string, string> }) {
  const s = useApp(), box = useRef<HTMLDivElement>(null), [y, m] = s.date.split('-').map(Number), lead = isoWeekday(iso(y, m, 1)) - 1
  const go = (d: string) => { s.goTo(d); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()) }
  const onKey = (e: KeyboardEvent) => {
    if (e.key in STEP) { e.preventDefault(); go(addDays(s.date, STEP[e.key])) }
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); go(addDays(s.date, e.key === 'PageUp' ? -28 : 28)) }
  }
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-[13px] text-muted" aria-hidden>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d}>{d}</div>)}</div>
      <div ref={box} role="grid" aria-label={`${MONTHS[m - 1]} ${y}`} className="mt-1.5 grid grid-cols-7 gap-1" data-testid="calendar-grid" onKeyDown={onKey}>
        {Array.from({ length: lead }, (_, k) => <div key={`e${k}`} aria-hidden />)}
        {Array.from({ length: daysInMonth(y, m) }, (_, k) => {
          const d = iso(y, m, k + 1), v = values[diffDays(start, d)], outside = v === undefined, unknown = !outside && Number.isNaN(v), on = d === s.date, fill = !outside && v > 0 ? rampColor(v, max) : null
          const says = outside ? 'outside the record' : unknown ? 'unknown, no record of this day' : `${amount(v, metric)} ${noun}`
          return (
            <button key={d} type="button" role="gridcell" data-testid={`day-${d}`} data-date={d} tabIndex={on ? 0 : -1} aria-selected={on} disabled={outside} aria-label={`${fmtDate(d)}: ${says}${flagged.has(d) ? ', part of a period of elevated activity' : ''}`} title={flagged.get(d)}
              onClick={() => s.goTo(d)} style={fill ? { background: fill, color: inkOn(fill) } : undefined}
              className={cls('relative flex h-14 flex-col justify-between p-1.5 text-left outline-offset-[-1px] hover:outline hover:outline-1 hover:outline-ink sm:h-[4.75rem] sm:p-2', outside ? 'border border-dashed border-line text-muted opacity-60' : unknown ? 'hatch text-muted' : !fill && 'bg-soft text-muted', on && 'z-10 ring-2 ring-ink ring-offset-2 ring-offset-bg')}>
              <span className="num text-[13px] font-bold leading-none">{k + 1}</span>
              <span className="num truncate text-xs leading-none sm:text-[15px]">{outside ? '' : unknown ? '?' : amount(v, metric)}</span>
              {flagged.has(d) && <Icon name="flag" className="absolute right-1.5 top-1.5 h-3.5 w-3.5" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
