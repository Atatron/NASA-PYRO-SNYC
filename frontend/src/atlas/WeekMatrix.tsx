// A row per ISO year, a square per week from Monday to Sunday.
import { useMemo, useState, type KeyboardEvent } from 'react'
import { quantile } from '../record/series'
import type { WeekTotal } from '../record/seasons'
import { rampColor } from '../theme'
import { addDays, fmtDate } from '../util'
import { useWidth } from './useWidth'
import { Tip } from './Tip'

const TOP = 18, LEFT = 40, WEEKS = 53

export function WeekMatrix({ weeks, selected, onPick, format, label, rowHeight = 17 }: { weeks: WeekTotal[]; selected: string; onPick: (week: WeekTotal) => void; format: (v: number) => string; label: string; rowHeight?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ w: WeekTotal; x: number; y: number } | null>(null)
  const years = useMemo(() => Array.from(new Set(weeks.map((w) => w.year))), [weeks]), top = useMemo(() => quantile(weeks.map((w) => (w.known ? w.total : NaN)), 0.99), [weeks])
  const at = useMemo(() => new Map(weeks.map((w) => [`${w.year}-${w.week}`, w])), [weeks]), cell = (width - LEFT) / WEEKS, height = TOP + years.length * rowHeight
  const chosen = weeks.find((w) => selected >= w.from && selected <= addDays(w.from, 6)) ?? null
  const place = (w: WeekTotal) => ({ x: LEFT + (w.week - 1) * cell, y: TOP + years.indexOf(w.year) * rowHeight })
  const cells = useMemo(() => weeks.map((w) => {
    const { x, y } = place(w), box = { x: x + 0.5, y, width: Math.max(1, cell - 1.5), height: rowHeight - 2 }
    return w.known === 0 ? <rect key={w.from} {...box} fill="none" stroke="var(--c-line)" strokeDasharray="2 2" /> : <rect key={w.from} {...box} fill={w.total > 0 ? rampColor(w.total, top) : 'var(--c-soft)'} />
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [weeks, cell, top, rowHeight])
  const onKey = (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: -7, ArrowRight: 7, ArrowUp: -364, ArrowDown: 364 } as Record<string, number>)[e.key]
    if (!step || !chosen) return
    e.preventDefault()
    const from = addDays(chosen.from, step), next = weeks.find((w) => w.from === from)
    if (next) onPick(next)
  }
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} tabIndex={0} role="slider" aria-label={`${label}. Arrow keys move by a week or a year`} aria-valuemin={0} aria-valuemax={weeks.length - 1} aria-valuenow={chosen ? weeks.indexOf(chosen) : 0} aria-valuetext={chosen ? `Week ${chosen.week} of ${chosen.year}, ${format(chosen.total)}` : 'no week chosen'} className="cursor-pointer" onKeyDown={onKey}
          onPointerLeave={() => setOver(null)} onClick={() => over && onPick(over.w)}
          onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(), y = years[Math.floor((e.clientY - b.top - TOP) / rowHeight)], w = at.get(`${y}-${Math.floor((e.clientX - b.left - LEFT) / cell) + 1}`); setOver(w ? { w, x: e.clientX, y: e.clientY } : null) }}>
          {Array.from({ length: WEEKS }, (_, i) => i + 1).filter((w) => w === 1 || w % (cell > 16 ? 4 : 8) === 0).map((w) => <text key={w} x={LEFT + (w - 0.5) * cell} y={11} textAnchor="middle" fontSize={11} fill="var(--c-muted)">{w === 1 ? 'Week 1' : w}</text>)}
          {years.map((y, i) => <text key={y} x={0} y={TOP + i * rowHeight + rowHeight - 5} fontSize={11} fill="var(--c-muted)" className="num">{y}</text>)}
          {cells}
          {[chosen, over?.w].map((w, i) => w && <rect key={i} x={place(w).x - 1} y={place(w).y - 1.5} width={cell + 1.5} height={rowHeight + 1} fill="none" stroke="var(--c-ink)" strokeWidth={i ? 1 : 2} />)}
        </svg>
      )}
      {over && <Tip x={over.x} y={over.y}><b>Week {over.w.week}, {over.w.year}</b> from {fmtDate(over.w.from)}: {over.w.known === 0 ? 'unknown' : `${format(over.w.total)}${over.w.known < 7 ? `, ${over.w.known} of 7 days known` : ''}`}</Tip>}
    </div>
  )
}
