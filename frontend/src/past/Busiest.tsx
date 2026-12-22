// The highest days, weeks and months of the record. The rule under every line is its bar.
import { useMemo } from 'react'
import { span } from '../atlas/words'
import { busiest, type Peak } from '../record/spans'
import { useApp } from '../state'
import { rampColor } from '../theme'
import { MONTHS, fmtFine } from '../util'

const SHOWN = 8

export function useBusiest(start: string, values: ArrayLike<number> | null) { return useMemo(() => (values ? busiest(start, values, SHOWN) : null), [start, values]) }

export function Busiest({ top, last }: { top: ReturnType<typeof busiest>; last: string }) {
  const s = useApp(), globe = (date: string, frameMode: 1 | 7) => { s.goTo(date > last ? last : date); s.set({ page: 'explore', surface: 'globe', frameMode }) }
  const lists: { name: string; peaks: Peak[]; says: (p: Peak) => string; open: (p: Peak) => void; where: string }[] = [
    { name: 'Days', peaks: top.days, says: (p) => span(p.start, p.start), open: (p) => globe(p.start, 1), where: 'on the globe' },
    { name: 'Weeks', peaks: top.weeks, says: (p) => span(p.start, p.end), open: (p) => globe(p.end, 7), where: 'on the globe' },
    { name: 'Months', peaks: top.months, says: (p) => `${MONTHS[Number(p.start.slice(5, 7)) - 1]} ${p.start.slice(0, 4)}`, open: (p) => { s.goTo(p.start); s.set({ page: 'calendar', calendarScale: 'month' }) }, where: 'in the calendar' },
  ]
  return (
    <div className="grid gap-x-14 gap-y-8 wide:grid-cols-3" data-testid="busiest">
      {lists.map((l) => (
        <div key={l.name}>
          <h3 className="border-b border-edge pb-2 text-[13px] text-muted">{l.name}</h3>
          <ol>
            {l.peaks.map((p) => (
              <li key={p.start} className="relative border-b border-line">
                <button type="button" className="flex w-full items-baseline justify-between gap-3 py-2 text-left hover:bg-hover max-md:min-h-11" onClick={() => l.open(p)} aria-label={`${l.says(p)}: ${fmtFine(p.total)}. Show ${l.where}`}>
                  <span className="text-sm">{l.says(p)}{p.known < p.days && <span className="text-muted">, {p.known} of {p.days} days known</span>}</span><span className="num text-sm font-bold">{fmtFine(p.total)}</span>
                </button>
                <span aria-hidden className="absolute -bottom-px left-0 h-0.5" style={{ width: `${(p.total / l.peaks[0].total) * 100}%`, background: rampColor(p.total, l.peaks[0].total) }} />
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}
