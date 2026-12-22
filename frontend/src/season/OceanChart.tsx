// Every year by the state of the ocean in its dry season (across) and its detections (up). The shape shows the other ocean.
import { useMemo, useState } from 'react'
import { placeLabels } from '../atlas/labels'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { PHASES, type ClimateYear, type Ocean, type Phase } from '../record/climate'
import { ramp } from '../theme'
import { fmtNum } from '../util'
import { ticks } from './axis'

export interface OceanPoint { year: number; total: number; c: ClimateYear }
const INDEX: Record<Ocean, { key: 'oni' | 'dmi'; name: string; edge: number }> = { enso: { key: 'oni', name: 'El Niño index, °C', edge: 0.5 }, iod: { key: 'dmi', name: 'Dipole index, °C', edge: 0.4 } }

/** Up for the warm or positive phase, down for the cold or negative one, a disc between them. */
function Mark({ x, y, phase, order, r, fill, stroke }: { x: number; y: number; phase: string | null; order: [string, string, string]; r: number; fill: string; stroke: string }) {
  const k = phase === order[2] ? -1 : phase === order[0] ? 1 : 0, h = r * 1.25
  if (!k) return <circle cx={x} cy={y} r={r * 0.86} fill={phase ? fill : 'var(--c-bg)'} stroke={phase ? stroke : fill} strokeWidth={phase ? 2 : 2} />
  return <path d={`M${x} ${y + k * h}L${x + h * 0.95} ${y - k * h * 0.72}L${x - h * 0.95} ${y - k * h * 0.72}Z`} fill={fill} stroke={stroke} strokeWidth={2} strokeLinejoin="round" />
}

export function OceanChart({ points, ocean, groups, year, noun, onPick }: { points: OceanPoint[]; ocean: Ocean; groups: Phase[]; year: number; noun: string; onPick: (year: number) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ p: OceanPoint; x: number; y: number } | null>(null)
  const { key, name, edge } = INDEX[ocean], other: Ocean = ocean === 'enso' ? 'iod' : 'enso', known = useMemo(() => points.filter((p) => p.c[key] !== null), [points, key])
  const height = width < 640 ? 400 : 520, top = 72, base = height - 46, lo = Math.min(-edge * 2, ...known.map((p) => p.c[key]!)) - 0.15, hi = Math.max(edge * 2, ...known.map((p) => p.c[key]!)) + 0.25, most = Math.max(1, ...known.map((p) => p.total)) * 1.06
  const X = (v: number) => ((v - lo) / (hi - lo)) * width, Y = (v: number) => base - (v / most) * (base - top)
  const labels = useMemo(() => {
    const order = [...known].sort((a, b) => Number(b.year === year) - Number(a.year === year) || b.total - a.total)
    return new Map(placeLabels(order.map((p) => ({ x: X(p.c[key]!), y: Y(p.total), text: String(p.year) })), width, base).map((l, i) => [order[i].year, l]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, key, width, height, year])
  const zones: [number, number][] = [[lo, -edge], [-edge, edge], [edge, hi]], from = Math.ceil(lo * 2) / 2
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-testid="ocean-chart">
      {width > 0 && (
        <svg width={width} height={height} role="group" aria-label={`${noun} of every year against the ${name}`} onPointerLeave={() => setOver(null)}>
          {ticks(most).map((v) => <g key={v}><line x1={0} x2={width} y1={Y(v)} y2={Y(v)} stroke="var(--c-line)" /><text x={0} y={Y(v) - 5} fontSize={12} fill="var(--c-muted)" className="num">{fmtNum(v)}</text></g>)}
          {[-edge, edge].map((v) => <line key={v} x1={X(v)} x2={X(v)} y1={0} y2={base} stroke="var(--c-edge)" strokeDasharray="2 4" />)}
          {groups.map((g, i) => {
            const [a, b] = zones[i].map(X), mid = (a + b) / 2
            return (
              <g key={g.phase}>
                <text x={mid} y={14} textAnchor="middle" fontSize={13} fill="var(--c-muted)">{g.phase === 'neutral' ? 'Neutral' : g.phase === 'positive' ? 'Positive' : g.phase === 'negative' ? 'Negative' : g.phase}</text>
                <text x={mid} y={34} textAnchor="middle" fontSize={g.median === null ? 12 : 17} fill="var(--c-ink)" className={g.median === null ? '' : 'display num'}>{g.median === null ? 'too few years' : fmtNum(g.median)}</text>
                {g.median !== null && <line x1={a + 6} x2={b - 6} y1={Y(g.median)} y2={Y(g.median)} stroke="var(--c-ink)" strokeWidth={2} />}
              </g>
            )
          })}
          <line x1={0} x2={width} y1={base} y2={base} stroke="var(--c-edge)" />
          {Array.from({ length: Math.floor((hi - from) / 0.5) + 1 }, (_, i) => from + i * 0.5).filter((v) => X(v) > 14 && X(v) < width - 14).map((v) => <text key={v} x={X(v)} y={base + 18} textAnchor="middle" fontSize={12} fill="var(--c-muted)" className="num">{v > 0 ? '+' : ''}{v.toFixed(1)}</text>)}
          <text x={width} y={height - 6} textAnchor="end" fontSize={12} fill="var(--c-muted)">{name}</text>
          {known.map((p) => {
            const x = X(p.c[key]!), y = Y(p.total), on = p.year === year, l = labels.get(p.year), hot = on ? ramp()[4] : over?.p.year === p.year ? 'var(--c-ink)' : 'var(--c-muted)'
            return (
              <g key={p.year} role="button" tabIndex={0} aria-label={`${p.year}: ${fmtNum(p.total)} ${noun}, index ${p.c[key]!.toFixed(2)}. Open this year`} className="cursor-pointer outline-offset-2" onClick={() => onPick(p.year)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p.year) } }}
                onPointerMove={(e) => setOver({ p, x: e.clientX, y: e.clientY })} onPointerLeave={() => setOver(null)}>
                <circle cx={x} cy={y} r={16} fill="transparent" />
                <Mark x={x} y={y} phase={p.c[other]} order={PHASES[other]} r={on ? 9 : 6.5} fill={hot} stroke="var(--c-bg)" />
                {l && <text x={l.tx + (on ? (l.anchor === 'start' ? 5 : l.anchor === 'end' ? -5 : 0) : 0)} y={l.ty} textAnchor={l.anchor} fontSize={on ? 17 : 12} fill="var(--c-ink)" className={on ? 'display num' : 'num'} paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4}>{p.year}</text>}
              </g>
            )
          })}
        </svg>
      )}
      {over && <Tip x={over.x} y={over.y}><b>{over.p.year}</b><br />{fmtNum(over.p.total)} {noun}<br />El Niño index {over.p.c.oni?.toFixed(2) ?? 'not known yet'}<br />Dipole index {over.p.c.dmi?.toFixed(2) ?? 'not known yet'}</Tip>}
    </div>
  )
}

export function MarkLegend({ ocean }: { ocean: Ocean }) {
  const other: Ocean = ocean === 'enso' ? 'iod' : 'enso', order = PHASES[other], say = other === 'iod' ? ['negative dipole', 'neutral dipole', 'positive dipole'] : ['La Niña', 'neutral Pacific', 'El Niño']
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-muted" aria-label="Shapes">
      {[2, 1, 0].map((i) => <li key={i} className="flex items-center gap-1.5"><svg width={18} height={18} aria-hidden><Mark x={9} y={9} phase={order[i]} order={order} r={6.5} fill="var(--c-muted)" stroke="var(--c-bg)" /></svg>{say[i]}</li>)}
      <li className="flex items-center gap-1.5"><svg width={18} height={18} aria-hidden><circle cx={9} cy={9} r={5.6} fill="none" stroke="var(--c-muted)" strokeWidth={2} /></svg>not known yet</li>
    </ul>
  )
}
