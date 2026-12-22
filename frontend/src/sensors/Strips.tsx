// One strip per satellite over the same days. On one scale the strips show how much more the newer sensors count; each on its own scale, that they see the same fires.
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { SERIES_COLOR } from '../theme'
import { addDays, fmtDate, fmtNum, type ISODate } from '../util'
import { dateTicks, steps, type Side } from './side'

export function Strips({ all, start, own }: { all: Side[]; start: ISODate; own: boolean }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ i: number; x: number; y: number } | null>(null), narrow = width < 720, days = all[0]?.values.length ?? 0, end = addDays(start, days - 1)
  const left = narrow ? 0 : 212, plot = Math.max(1, width - left), size = Math.max(1, Math.ceil(days / (plot / 1.6))), H = narrow ? 58 : 82, head = narrow ? 42 : 14, row = H + head, foot = 28, height = all.length * row + foot
  const rows = useMemo(() => all.map((s) => steps(s.values, size)), [all, size]), n = rows[0]?.length ?? 0, w = (size / Math.max(1, days)) * plot
  const tops = useMemo(() => { const each = rows.map((r) => r.reduce((m, v) => (v > m ? v : m), 0)), most = Math.max(1, ...each); return each.map((t) => (own ? Math.max(1, t) : most)) }, [rows, own])
  const at = (clientX: number, el: Element) => Math.min(n - 1, Math.max(0, Math.floor((clientX - el.getBoundingClientRect().left - left) / w)))
  const move = (e: PointerEvent<SVGSVGElement>) => setOver({ i: at(e.clientX, e.currentTarget), x: e.clientX, y: e.clientY })
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 } as Record<string, number>)[e.key]
    if (!by) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect(), i = Math.min(n - 1, Math.max(0, (over?.i ?? n - 1) + by))
    setOver({ i, x: r.left + left + (i + 0.5) * w, y: r.top + 20 })
  }
  const span = (i: number) => (size === 1 ? fmtDate(addDays(start, i)) : `${fmtDate(addDays(start, i * size))} to ${fmtDate(addDays(start, Math.min(days - 1, (i + 1) * size - 1)))}`), say = (v: number | undefined) => (v === undefined || Number.isNaN(v) ? 'no record' : fmtNum(v)), i = over?.i ?? n - 1
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-testid="strips">
      {width > 0 && n > 0 && (
        <svg width={width} height={height} tabIndex={0} role="slider" aria-label="Detections per day of every satellite. Arrow keys move through the days" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={`${span(i)}: ${all.map((s, k) => `${s.name} ${say(rows[k][i])}`).join(', ')}`}
          className="block touch-pan-y select-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setOver(null)} onKeyDown={keys} onBlur={() => setOver(null)}>
          {all.map((s, k) => {
            const top = k * row, floor = top + row, y = (v: number) => floor - (v / tops[k]) * (H - 4)
            let d = `M${left} ${floor}`
            rows[k].forEach((v, j) => { const x = left + j * w, h = y(Number.isNaN(v) ? 0 : v).toFixed(1); d += `L${x.toFixed(1)} ${h}L${(x + w).toFixed(1)} ${h}` })
            return (
              <g key={s.key}>
                {k > 0 && <line x1={0} x2={width} y1={top} y2={top} stroke="var(--c-line)" />}
                <path d={`${d}L${width} ${floor}Z`} fill={SERIES_COLOR[s.key]} />
                {s.first > 0 && <line x1={left} x2={left + (s.first / days) * plot} y1={floor - 1} y2={floor - 1} stroke="var(--c-edge)" strokeDasharray="1 4" />}{s.days > 0 && s.last < days - 1 && <line x1={left + ((s.last + 1) / days) * plot} x2={width} y1={floor - 1} y2={floor - 1} stroke="var(--c-edge)" strokeDasharray="1 4" />}
                {narrow
                  ? <g><circle cx={5} cy={top + 20} r={5} fill={SERIES_COLOR[s.key]} /><text x={18} y={top + 25} fontSize={13} fontWeight={700} fill="var(--c-ink)">{s.name}</text><text x={width} y={top + 25} textAnchor="end" fontSize={13} fill="var(--c-ink)" className="num">{s.days ? fmtNum(s.sum) : 'no record'}</text></g>
                  : <g><circle cx={5} cy={top + 27} r={5} fill={SERIES_COLOR[s.key]} /><text x={20} y={top + 32} fontSize={14} fontWeight={700} fill="var(--c-ink)">{s.name}</text>
                    <text x={20} y={top + 60} fontSize={22} fill="var(--c-ink)" className="display num">{s.days ? fmtNum(s.sum) : 'none'}</text><text x={20} y={top + 80} fontSize={12} fill="var(--c-muted)" className="num">{s.days ? `${fmtNum(s.sum / s.days, s.sum / s.days < 10 ? 1 : 0)} per day` : 'no record of these days'}</text></g>}
              </g>
            )
          })}
          <line x1={left} x2={width} y1={height - foot + 0.5} y2={height - foot + 0.5} stroke="var(--c-edge)" />
          {dateTicks(start, end, plot / (narrow ? 58 : 74)).map((t) => <text key={t.at} x={Math.min(width - 24, left + (t.at / days) * plot + 1)} y={height - 8} fontSize={12} fill="var(--c-muted)" className="num">{t.label}</text>)}
          {over && <rect x={left + over.i * w} y={0} width={Math.max(1.5, w)} height={height - foot} fill="var(--c-ink)" fillOpacity={0.4} pointerEvents="none" />}
        </svg>
      )}
      {over && <Tip x={over.x} y={over.y}><b>{span(over.i)}</b>{size > 1 && ', per day'}{all.map((s, k) => <span key={s.key} className="block">{s.name} {say(rows[k][over.i])}</span>)}</Tip>}
      <table className="sr-only"><caption>Detections of every satellite</caption><thead><tr><th>Satellite</th><th>Detections</th><th>Days with a record</th><th>Most on one day</th></tr></thead><tbody>{all.map((s) => <tr key={s.key}><th scope="row">{s.name}</th><td>{fmtNum(s.sum)}</td><td>{s.days}</td><td>{fmtNum(s.peak)}</td></tr>)}</tbody></table>
    </div>
  )
}
