// Every pair of the sample, the fitted equation, and what the equation makes of large fires. Both axes are logarithmic.
import { useMemo } from 'react'
import { useWidth } from '../atlas/useWidth'
import type { Harmonization } from '../harmonization'
import { ramp } from '../theme'
import { fmtNum } from '../util'

const MARKS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]

export function Curve({ s, unit }: { s: Harmonization['stage3']; unit: string }) {
  const [box, width] = useWidth<HTMLDivElement>(), scatter = s.scatter ?? [], curve = s.curve ?? [], bins = s.bins ?? []
  const spots = useMemo(() => { const by = new Map<string, { V: number; M: number; n: number }>(); for (const p of s.scatter ?? []) { const k = `${p.V}_${p.M}`, t = by.get(k); by.set(k, { V: p.V, M: p.M, n: (t?.n ?? 0) + 1 }) } return [...by.values()] }, [s.scatter])
  const maxV = Math.max(2, ...scatter.map((p) => p.V), ...curve.map((p) => p.V)), maxM = Math.max(2, ...scatter.map((p) => p.M)), height = Math.min(420, Math.max(260, width * 0.5)), L = 40, B = 40, X = (v: number) => L + (Math.log1p(v) / Math.log1p(maxV)) * (width - L - 10), Y = (m: number) => height - B - (Math.log1p(m) / Math.log1p(maxM)) * (height - B - 12)
  const same = Math.min(maxV, maxM)
  return (
    <div ref={box} style={{ height }} data-testid="pair-curve">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Pairs of ${unit}: VIIRS across, MODIS up. ${bins.map((b) => `VIIRS ${b.V_range}: MODIS ${b.mean_M.toFixed(1)}, equation ${b.mean_M_hat.toFixed(1)}`).join('; ')}`}>
          {MARKS.filter((t) => t <= maxV).map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1={12} y2={height - B} stroke="var(--c-line)" /><text x={X(t)} y={height - B + 16} textAnchor="middle" fontSize={12} fill="var(--c-muted)" className="num">{t}</text></g>)}
          {MARKS.filter((t) => t <= maxM).map((t) => <g key={t}><line x1={L} x2={width - 10} y1={Y(t)} y2={Y(t)} stroke="var(--c-line)" /><text x={L - 8} y={Y(t) + 4} textAnchor="end" fontSize={12} fill="var(--c-muted)" className="num">{t}</text></g>)}
          <text x={width - 10} y={height - 4} textAnchor="end" fontSize={12} fill="var(--c-muted)">VIIRS {unit} in a cell</text><text x={L + 6} y={12} fontSize={12} fill="var(--c-muted)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4}>MODIS {unit} in the same cell</text>
          <line x1={X(0)} y1={Y(0)} x2={X(same)} y2={Y(same)} stroke="var(--c-edge)" strokeDasharray="2 4" /><text x={X(same * 0.62) - 6} y={Y(same * 0.62)} textAnchor="end" fontSize={12} fill="var(--c-muted)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4}>equal counts</text>
          {spots.map((p) => <circle key={`${p.V}_${p.M}`} cx={X(p.V)} cy={Y(p.M)} r={Math.min(9, 1.6 + Math.sqrt(p.n) * 0.75)} fill={ramp()[3]} fillOpacity={0.55} />)}
          {curve.length > 1 && <path d={curve.map((p, i) => `${i ? 'L' : 'M'}${X(p.V).toFixed(1)} ${Y(p.M_hat).toFixed(1)}`).join('')} fill="none" stroke="var(--c-ink)" strokeWidth={2} />}
          {bins.map((b) => <circle key={b.V_range} cx={X(b.mean_V)} cy={Y(b.mean_M)} r={5} fill="var(--c-bg)" stroke="var(--c-ink)" strokeWidth={2}><title>{`VIIRS ${b.V_range}: MODIS ${b.mean_M.toFixed(2)} on average, equation ${b.mean_M_hat.toFixed(2)}, ${fmtNum(b.n)} pairs`}</title></circle>)}
        </svg>
      )}
    </div>
  )
}
