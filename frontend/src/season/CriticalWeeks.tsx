// Long runs of high activity: one row per year, and above them how often each week of the year was part of one.
import { useState } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { span } from '../atlas/words'
import { weekSpan, type Critical, type CriticalPeriod } from '../record/rules'
import { SLOTS, slotOf } from '../record/seasons'
import { rampColor } from '../theme'
import { MON3, cls, fmtFine } from '../util'
import { MONTH_SLOT } from './axis'
import { hotWeeks } from './words'

const ROW = 17, TOP = 96, LEFT = 40

export function CriticalWeeks({ crit, chosen, onChoose, noun, year }: { crit: Critical; chosen: CriticalPeriod | null; onChoose: (p: CriticalPeriod) => void; noun: string; year: number }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ text: string[]; x: number; y: number } | null>(null)
  const all = [...new Set([...crit.years, ...crit.periods.map((p) => p.year)])].sort((a, b) => a - b), days = new Map(all.map((y) => [y, crit.periods.filter((p) => p.year === y).reduce((n, p) => n + p.days, 0)]))
  const right = width < 640 ? 40 : 96, plot = Math.max(1, width - LEFT - right), height = TOP + all.length * ROW + 6, x = (slot: number) => LEFT + (slot / SLOTS) * plot
  const share = (w: { known: number; critical: number }) => (w.known ? w.critical / w.known : 0), most = Math.max(...crit.weeks.map(share)), top = Math.max(...crit.periods.map((p) => p.total / p.days), 1), best = new Set(hotWeeks(crit.weeks)), first = [...best][0] ?? 0
  const tell = (text: string[]) => (e: { clientX: number; clientY: number }) => setOver({ text, x: e.clientX, y: e.clientY })
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-testid="critical-weeks">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Critical periods per year for ${noun}. The table below holds the same periods.`} className="block" onPointerLeave={() => setOver(null)}>
          {MONTH_SLOT.map((s, i) => <g key={s}><line x1={x(s)} x2={x(s)} y1={TOP - 22} y2={height - 6} stroke="var(--c-line)" />{(width >= 520 || i % 2 === 0) && <text x={x(s) + 4} y={TOP - 10} fontSize={12} fill="var(--c-muted)">{MON3[i]}</text>}</g>)}
          {crit.weeks.map((w, i) => {
            const a = x(i * 7 + (i > 8 ? 1 : 0)), h = most ? (share(w) / most) * 48 : 0
            return (
              <g key={i} onPointerMove={tell([weekSpan(i), `critical in ${w.critical} of ${w.known} years`])}>
                <rect x={a} y={TOP - 76} width={plot / 52} height={54} fill="transparent" />
                {h > 0 && <rect x={a + 0.75} y={TOP - 24 - h} width={Math.max(1, plot / 52 - 1.5)} height={h} fill={best.has(i) ? 'var(--c-ink)' : 'var(--c-edge)'} />}
              </g>
            )
          })}
          <line x1={LEFT} x2={LEFT + plot} y1={TOP - 23.5} y2={TOP - 23.5} stroke="var(--c-edge)" />
          {most > 0 && <text x={x(first * 7 + 4)} y={TOP - 79} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--c-ink)" className="num">{crit.weeks[first].critical} of {crit.weeks[first].known} years</text>}
          <text x={width} y={TOP - 10} textAnchor="end" fontSize={12} fill="var(--c-muted)">{width < 640 ? 'days' : 'critical days'}</text>
          {all.map((y, i) => (
            <g key={y} fontSize={12} fill={y === year ? 'var(--c-ink)' : 'var(--c-muted)'} fontWeight={y === year ? 700 : 400} className="num">
              <text x={0} y={TOP + i * ROW + 12}>{y}</text><text x={width} y={TOP + i * ROW + 12} textAnchor="end">{days.get(y)}</text>
            </g>
          ))}
          {crit.periods.map((p) => {
            const a = x(slotOf(p.start)), w = Math.max(3, (p.days / SLOTS) * plot), row = TOP + all.indexOf(p.year) * ROW, on = chosen?.start === p.start
            return (
              <g key={p.start} className="cursor-pointer" onClick={() => onChoose(p)} onPointerMove={tell([span(p.start, p.end), `${p.days} days, ${fmtFine(p.total)} in all, up to ${fmtFine(p.peak)} a day`])}>
                <rect x={a} y={row - 1} width={w} height={ROW} fill="transparent" />
                <rect x={a} y={row + 2} width={w} height={ROW - 5} fill={rampColor(p.total / p.days, top)} stroke={on ? 'var(--c-ink)' : 'none'} strokeWidth={2} />
              </g>
            )
          })}
        </svg>
      )}
      {over && <Tip x={over.x} y={over.y}><b>{over.text[0]}</b><br />{over.text[1]}</Tip>}
    </div>
  )
}

/** The largest runs in words; choosing one marks it in the figure. */
export function LargestPeriods({ periods, chosen, onChoose, onShow }: { periods: CriticalPeriod[]; chosen: CriticalPeriod | null; onChoose: (p: CriticalPeriod) => void; onShow: (p: CriticalPeriod) => void }) {
  return (
    <ol className="border-b border-line">
      {periods.map((p) => {
        const on = chosen?.start === p.start
        return (
          <li key={p.start} className="border-t border-line">
            <button type="button" aria-expanded={on} onClick={() => onChoose(p)} className="block w-full py-2 text-left hover:bg-hover">
              <span className={cls('block text-sm', on && 'font-bold')}>{span(p.start, p.end)}</span>
              <span className="num block text-[13px] text-muted">{p.days} days, {fmtFine(p.total)} detections</span>
            </button>
            {on && <div className="pb-3 text-[13px] leading-relaxed text-muted">The highest day was {span(p.peakDate, p.peakDate)} with {fmtFine(p.peak)}. Every day was above {fmtFine(p.threshold)}.{p.open && ' A day without a record touches this run, or the archive ends there, so it may have been longer.'}<br />
              <button type="button" className="link mt-1 text-ink" onClick={() => onShow(p)}>See {span(p.peakDate, p.peakDate)} on the globe</button></div>}
          </li>
        )
      })}
    </ol>
  )
}
