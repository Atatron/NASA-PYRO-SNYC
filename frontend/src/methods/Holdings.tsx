// What the archive holds of every satellite, and which months are still provisional.
import { useWidth } from '../atlas/useWidth'
import { SAT_NAME } from '../past/WholeRecord'
import { dateTicks } from '../sensors/side'
import { SERIES_COLOR } from '../theme'
import { diffDays, fmtDate, fmtNum, type ISODate } from '../util'
import type { Holding } from './trace'

export function Holdings({ all, start, end }: { all: Holding[]; start: ISODate; end: ISODate }) {
  const [box, width] = useWidth<HTMLDivElement>(), narrow = width < 720, left = narrow ? 0 : 150, right = narrow ? 0 : 118, row = narrow ? 58 : 48, plot = Math.max(1, width - left - right), days = diffDays(start, end) + 1, height = all.length * row + 30
  const x = (d: ISODate) => left + (diffDays(start, d) / days) * plot
  return (
    <div ref={box} style={{ height: all.length * row + 30 }} data-testid="holdings">
      {width > 0 && (
        <svg width={width} height={height} className="block" role="img" aria-label={all.map((h) => `${SAT_NAME[h.platform]}: ${fmtNum(h.rows)} records, ${fmtDate(h.parts[0].first)} to ${fmtDate(h.parts.at(-1)!.last)}`).join('. ')}>
          <defs><pattern id="provisional" width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={2} height={5} fill="var(--c-bg)" fillOpacity={0.72} /></pattern></defs>
          {dateTicks(start, end, plot / (narrow ? 56 : 80)).map((t) => { const at = left + (t.at / days) * plot; return <g key={t.at}><line x1={at} x2={at} y1={0} y2={height - 30} stroke="var(--c-line)" /><text x={Math.min(at, width - right - 30)} y={height - 8} fontSize={12} fill="var(--c-muted)" className="num">{t.label}</text></g> })}
          {all.map((h, k) => {
            const y = k * row + (narrow ? 32 : 14)
            return (
              <g key={h.platform}>
                <text x={0} y={narrow ? y - 9 : y + 15} fontSize={14} fontWeight={700} fill="var(--c-ink)" stroke="var(--c-bg)" strokeWidth={4} paintOrder="stroke">{SAT_NAME[h.platform]}</text>
                {h.parts.map((p) => { const a = x(p.first), w = Math.max(3, x(p.last) - a + plot / days); return <g key={p.stream}><rect x={a} y={y} width={w} height={20} fill={SERIES_COLOR[h.platform]} />{p.provisional && <rect x={a} y={y} width={w} height={20} fill="url(#provisional)" />}</g> })}
                <text x={width} y={narrow ? y - 9 : y + 15} textAnchor="end" fontSize={14} fill="var(--c-ink)" stroke="var(--c-bg)" strokeWidth={4} paintOrder="stroke" className="num">{fmtNum(h.rows)}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}
