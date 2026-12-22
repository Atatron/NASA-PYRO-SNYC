// One bar per year. The chosen year is the only coloured one; the dotted line is the median of the others.
import { useState } from 'react'
import { useWidth } from './useWidth'
import { ramp } from '../theme'
import { fmtNum } from '../util'

export interface YearBar { year: number; total: number; complete: boolean }

export function YearBars({ bars, focus, usual, onPick, label, height = 220, format = (v: number) => fmtNum(v) }: { bars: YearBar[]; focus: number; usual: number | null; onPick?: (year: number) => void; label: string; height?: number; format?: (v: number) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<number | null>(null)
  const top = 30, base = height - 22, band = width / Math.max(1, bars.length), bar = Math.min(34, Math.max(3, band - Math.max(2, band * 0.22))), most = Math.max(1e-9, ...bars.map((b) => b.total))
  const y = (v: number) => base - (v / most) * (base - top), every = band >= 32 ? 1 : band >= 17 ? 2 : 4
  const highest = bars.reduce((a, b) => (b.total > a.total ? b : a), bars[0] ?? { year: 0, total: 0, complete: true })
  const named = new Set([focus, highest.year, over ?? focus]), hot = ramp()[4]
  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} className={onPick ? 'cursor-pointer' : undefined} onPointerLeave={() => setOver(null)}
          onPointerMove={(e) => { const b = bars[Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / band)]; setOver(b?.year ?? null) }} onClick={() => over !== null && onPick?.(over)}>
          {bars.map((b, i) => {
            const x = i * band + (band - bar) / 2, on = b.year === focus, h = Math.max(b.total > 0 ? 1.5 : 0, base - y(b.total))
            return (
              <g key={b.year}>
                {over === b.year && <rect x={i * band} y={top - 24} width={band} height={base - top + 24} fill="var(--c-hover)" />}
                <rect x={x} y={base - h} width={bar} height={h} fill={on ? hot : b.complete ? 'var(--c-edge)' : 'none'} stroke={b.complete || on ? 'none' : 'var(--c-edge)'} strokeDasharray="2 2" />
                {named.has(b.year) && b.total > 0 && <text x={Math.min(width - 2, Math.max(2, i * band + band / 2))} y={base - h - 7} textAnchor={i < 2 ? 'start' : i > bars.length - 3 ? 'end' : 'middle'} fontSize={12} fontWeight={on ? 700 : 400} fill="var(--c-ink)" className="num" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4}>{format(b.total)}</text>}
                {(on || over === b.year || (i % every === (bars.length - 1) % every && Math.abs(i - bars.findIndex((v) => v.year === focus)) >= every)) && <text x={band >= 32 ? i * band + band / 2 : Math.min(width - 15, Math.max(15, i * band + band / 2))} y={height - 5} textAnchor="middle" fontSize={12} fontWeight={on ? 700 : 400} fill={on ? 'var(--c-ink)' : 'var(--c-muted)'} className="num">{b.year}</text>}
              </g>
            )
          })}
          {usual !== null && <line x1={0} x2={width} y1={y(usual)} y2={y(usual)} stroke="var(--c-ink)" strokeDasharray="1 4" pointerEvents="none" />}
          <line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke="var(--c-line)" />
        </svg>
      )}
      <table className="sr-only"><caption>{label}</caption><tbody>{bars.map((b) => <tr key={b.year}><th scope="row">{b.year}</th><td>{format(b.total)}{b.complete ? '' : ', incomplete'}</td></tr>)}</tbody></table>
    </div>
  )
}
