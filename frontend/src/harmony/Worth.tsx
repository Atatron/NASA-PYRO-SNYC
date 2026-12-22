// How many VIIRS detections stand for one of Aqua, with the uncertainty of the fit and the number that the pixels alone would give.
import { useWidth } from '../atlas/useWidth'
import type { FusionPair } from '../fusion'
import { SERIES_COLOR } from '../theme'

export const PIXELS = 1 / 0.375 ** 2 // 375 m pixels on the ground of one 1 km pixel
const NAME: Record<string, string> = { SNPP: 'Suomi NPP', N20: 'NOAA-20', N21: 'NOAA-21' }
export interface Rate { key: string; name: string; value: number; lo: number; hi: number }
export const rates = (pairs: Record<string, FusionPair>): Rate[] => ['SNPP', 'N20', 'N21'].flatMap((key) => {
  const p = pairs[key]
  return p?.used && p.c ? [{ key, name: NAME[key], value: 1 / p.c, lo: 1 / (p.bootstrap?.c_hi ?? p.c), hi: 1 / (p.bootstrap?.c_lo ?? p.c) }] : []
})

/** The axis holds every interval and the number by pixel area, with whole steps. It does not start at zero: positions are compared here, not lengths. */
export function span(rows: Rate[]): { from: number; to: number; step: number } {
  const lo = Math.min(PIXELS, ...rows.map((r) => r.lo)), hi = Math.max(PIXELS, ...rows.map((r) => r.hi)), step = [1, 2, 5, 10, 20, 50].find((s) => (hi - lo) / s <= 7) ?? 100
  return { from: Math.max(0, Math.floor((lo - step * 0.2) / step) * step), to: Math.ceil((hi + step * 0.2) / step) * step, step }
}

export function Worth({ rows }: { rows: Rate[] }) {
  const [box, width] = useWidth<HTMLDivElement>(), { from, to, step } = span(rows), left = 92, X = (v: number) => left + ((v - from) / (to - from)) * (width - left - 14), top = 40, h = 44, height = top + rows.length * h + 26
  return (
    <div ref={box} className="w-full" style={{ height }} data-testid="worth">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`VIIRS detections per Aqua detection: ${rows.map((r) => `${r.name} ${r.value.toFixed(1)}, between ${r.lo.toFixed(1)} and ${r.hi.toFixed(1)}`).join('; ')}`}>
          {Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step).map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1={top - 6} y2={height - 24} stroke="var(--c-line)" /><text x={X(t)} y={height - 7} textAnchor="middle" fontSize={12} fill="var(--c-muted)" className="num">{t}</text></g>)}
          <line x1={X(PIXELS)} x2={X(PIXELS)} y1={top - 14} y2={height - 24} stroke="var(--c-ink)" strokeDasharray="2 3" /><text x={X(PIXELS)} y={14} textAnchor={X(PIXELS) > width - 90 ? 'end' : 'middle'} fontSize={12} fill="var(--c-ink)">{PIXELS.toFixed(1)} by pixel area</text>
          {rows.map((r, i) => {
            const y = top + i * h + h / 2
            return (
              <g key={r.key}>
                <text x={0} y={y + 5} fontSize={13} fill="var(--c-ink)">{r.name}</text>
                <line x1={X(r.lo)} x2={X(r.hi)} y1={y} y2={y} stroke={SERIES_COLOR[r.key]} strokeWidth={6} strokeOpacity={0.45} /><circle cx={X(r.value)} cy={y} r={6} fill={SERIES_COLOR[r.key]} stroke="var(--c-bg)" strokeWidth={2} />
                <text x={X(r.value)} y={y - 11} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--c-ink)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4} className="num">{r.value.toFixed(1)}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}
