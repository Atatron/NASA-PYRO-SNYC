// All ratios of the test on one logarithmic scale: one dot for the whole period, hundreds for the single cells.
import { useMemo, useState, type PointerEvent } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { ratioSteps } from '../theme'
import { BAND, SPAN, place, swarm, within, type RatioRow } from './ratios'
import { times } from './verdict'

const TICKS = [0.25, 0.5, 0.8, 1, 1.25, 2, 4], HEAD = 30

export function RatioScale({ rows, of = 'Aqua' }: { rows: RatioRow[]; of?: string }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ row: number; dot: number; x: number; y: number } | null>(null)
  const narrow = width < 760, r = narrow ? 2.4 : 3.2, x0 = narrow ? 6 : 300, x1 = width - (narrow ? 6 : 110), W = Math.max(1, x1 - x0), X = (v: number) => x0 + place(v) * W
  const laid = useMemo(() => {
    let y = HEAD
    return rows.map((row) => {
      const xs = row.dots.map((d) => X(d.ratio)), ys = swarm(xs, r * 2 + 0.8), reach = Math.max(...ys.map(Math.abs)) + r, label = narrow ? 22 : 0, h = Math.max(narrow ? 24 : 46, reach * 2 + (narrow ? 14 : 22))
      const at = { ...row, xs, ys, top: y, mid: y + label + h / 2, h: h + label }
      y += h + label
      return at
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, width]), height = laid.length ? laid[laid.length - 1].top + laid[laid.length - 1].h : HEAD
  const colour = (v: number) => (within(v) ? 'var(--c-ink)' : ratioSteps()[v < 1 ? 1 : 3])
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top
    let best = 14 ** 2, hit: { row: number; dot: number } | null = null
    laid.forEach((row, i) => { if (y < row.top || y > row.top + row.h) return; row.xs.forEach((dx, k) => { const d = (dx - x) ** 2 + (row.mid + row.ys[k] - y) ** 2; if (d < best) { best = d; hit = { row: i, dot: k } } }) })
    setOver(hit ? { ...(hit as { row: number; dot: number }), x: e.clientX, y: e.clientY } : null)
  }
  const d = over ? laid[over.row]?.dots[over.dot] : null
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-testid="ratio-scale">
      {width > 0 && (
        <svg width={width} height={height} aria-hidden className="block touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setOver(null)}>
          <rect x={X(BAND[0])} y={HEAD - 6} width={X(BAND[1]) - X(BAND[0])} height={height - HEAD + 6} fill="var(--c-soft)" />
          {TICKS.map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1={HEAD - 6} y2={height} stroke={t === 1 ? 'var(--c-edge)' : 'var(--c-line)'} />{(!narrow || t !== 1) && <text x={X(t)} y={14} textAnchor={t === SPAN[0] ? 'start' : t === SPAN[1] ? 'end' : 'middle'} fontSize={12} fill="var(--c-muted)" className="num">{t}{t === SPAN[1] ? ' times' : ''}</text>}</g>)}
          {laid.map((row, i) => (
            <g key={row.id}>
              {i > 0 && <line x1={0} x2={width} y1={row.top} y2={row.top} stroke="var(--c-line)" />}
              <text x={0} y={narrow ? row.top + 16 : row.mid + 5} fontSize={13} fill="var(--c-ink)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={narrow ? 4 : 0}>{row.label}</text>
              <text x={width} y={narrow ? row.top + 16 : row.mid + 5} textAnchor="end" fontSize={13} fill="var(--c-ink)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={narrow ? 4 : 0} className="num">{row.inside} of {row.dots.length}</text>
              {row.dots.map((q, k) => <circle key={k} cx={row.xs[k]} cy={row.mid + row.ys[k]} r={row.dots.length < 3 ? r + 2 : r} fill={colour(q.ratio)} />)}
            </g>
          ))}
          {!narrow && <text x={width} y={14} textAnchor="end" fontSize={12} fill="var(--c-muted)">in the band</text>}
          {over && laid[over.row] && <circle cx={laid[over.row].xs[over.dot]} cy={laid[over.row].mid + laid[over.row].ys[over.dot]} r={r + 4} fill="none" stroke="var(--c-ink)" strokeWidth={1.5} pointerEvents="none" />}
        </svg>
      )}
      {over && d && <Tip x={over.x} y={over.y}><b>{d.name}</b><br />{Number.isFinite(d.ratio) ? `${times(d.ratio)} what ${of} saw` : `estimate above zero, ${of} saw none`}</Tip>}
      <table className="sr-only"><caption>Share of ratios between 0.8 and 1.25</caption><thead><tr><th>Compared</th><th>In the band</th><th>Tested</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{row.label}</th><td>{row.inside}</td><td>{row.dots.length}</td></tr>)}</tbody></table>
    </div>
  )
}
