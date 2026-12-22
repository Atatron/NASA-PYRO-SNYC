// Legend of the activity colours. The steps follow a square-root scale, so the edges are written out.
import { ramp } from '../theme'

export function HeatScale({ top, unit, format, open = true }: { top: number; unit: string; format: (v: number) => string; open?: boolean }) {
  const r = ramp(), edge = (i: number) => (i / r.length) ** 2 * top
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-1 text-[13px] text-muted">
      <span>{unit}</span>
      <span className="grid" style={{ gridTemplateColumns: `repeat(${r.length}, 2rem)` }} role="img" aria-label={`${unit}, from few (${open ? 'dark' : 'pale'}) to ${format(edge(r.length - 1))} and more`}>
        {r.map((c) => <span key={c} className="block h-2.5" style={{ background: c }} />)}
        {r.map((c, i) => <span key={`n${c}`} aria-hidden className="num pt-0.5 text-xs">{i % 2 === 0 && i > 0 ? format(edge(i)) : ''}</span>)}
      </span>
    </div>
  )
}
