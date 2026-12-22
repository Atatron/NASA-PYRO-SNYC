// Two years day by day on one scale: the first stands on the line of months, the second hangs below it.
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { SLOTS } from '../record/seasons'
import type { Pair } from '../record/spans'
import { MONTH_SLOT, slotDate, ticks } from '../season/axis'
import { ramp } from '../theme'
import { MON3, MONTHS, fmtFine } from '../util'

const BAND = 26, PAD = 6, ROOM = 74 // least height of a half: its year and its sum

export function TwoYears({ pair, a, b, noun }: { pair: Pair; a: number; b: number; noun: string }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ slot: number; x: number; y: number } | null>(null), narrow = width < 640
  // one scale for both halves; the line of months moves so that neither half is mostly empty
  const height = narrow ? 400 : 540, room = height - BAND - 2 * PAD, [topA, topB] = useMemo(() => [pair.a, pair.b].map((v) => { let m = 1; for (const x of v) if (x > m) m = x; return m * 1.04 }), [pair])
  const scale = Math.min(room / (topA + topB), (room - ROOM) / Math.max(topA, topB)), above = Math.max(ROOM, Math.min(room - ROOM, room * (topA / (topA + topB)))), up = PAD + above, down = up + BAND, w = width / SLOTS, h = (v: number) => v * scale
  const area = (v: ArrayLike<number>, base: number, sign: 1 | -1) => { let d = `M0 ${base}`; for (let i = 0; i < SLOTS; i++) { const y = (base - sign * h(Number.isNaN(v[i]) ? 0 : v[i])).toFixed(1); d += `L${(i * w).toFixed(1)} ${y}L${((i + 1) * w).toFixed(1)} ${y}` } return `${d}L${width} ${base}Z` }
  const move = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); setOver({ slot: Math.min(SLOTS - 1, Math.max(0, Math.floor((e.clientX - r.left) / w))), x: e.clientX, y: e.clientY }) }
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -30, PageUp: 30 } as Record<string, number>)[e.key]
    if (!by) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect(), slot = Math.min(SLOTS - 1, Math.max(0, (over?.slot ?? 243) + by))
    setOver({ slot, x: r.left + slot * w, y: r.top + up })
  }
  const say = (v: number) => (Number.isNaN(v) ? 'no record' : fmtFine(v)), slot = over?.slot ?? 243
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-testid="two-years">
      {width > 0 && (
        <svg width={width} height={height} tabIndex={0} role="slider" aria-label={`${noun} per day, ${a} above and ${b} below. Arrow keys move through the year`} aria-valuemin={0} aria-valuemax={SLOTS - 1} aria-valuenow={slot} aria-valuetext={`${slotDate(slot)}: ${a} ${say(pair.a[slot])}, ${b} ${say(pair.b[slot])}`}
          className="block touch-pan-y select-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setOver(null)} onKeyDown={keys} onBlur={() => setOver(null)}>
          {ticks(Math.max(topA, topB), narrow ? 2 : 4).map((v) => [up - h(v), down + h(v)].map((y, i) => y > PAD && y < height - PAD && <g key={`${v}${i}`}><line x1={0} x2={width} y1={y} y2={y} stroke="var(--c-line)" /><text x={width} y={i ? y + 15 : y - 5} textAnchor="end" fontSize={12} fill="var(--c-muted)" className="num">{fmtFine(v)}</text></g>))}
          {MONTH_SLOT.map((s, i) => <text key={s} x={s * w + 1} y={up + BAND / 2 + 4} fontSize={12} fill="var(--c-muted)">{!narrow || i % 2 === 0 ? MON3[i] : ''}</text>)}
          <path d={area(pair.a, up, 1)} fill={ramp()[4]} /><path d={area(pair.b, down, -1)} fill="var(--c-edge)" />
          <line x1={0} x2={width} y1={up} y2={up} stroke="var(--c-edge)" /><line x1={0} x2={width} y1={down} y2={down} stroke="var(--c-edge)" />
          {[{ year: a, sum: pair.total.a, y: PAD + 24 }, { year: b, sum: pair.total.b, y: height - PAD - 26 }].map((t) => (
            <g key={t.year} paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={5} fill="var(--c-ink)"><text x={0} y={t.y} fontSize={narrow ? 22 : 30} className="display num">{t.year}</text><text x={0} y={t.y + 20} fontSize={13} className="num">{fmtFine(t.sum)}</text></g>
          ))}
          {over && <rect x={slot * w} y={0} width={Math.max(1.5, w)} height={height} fill="var(--c-ink)" fillOpacity={0.35} pointerEvents="none" />}
        </svg>
      )}
      {over && <Tip x={over.x} y={over.y}><b>{slotDate(slot)}</b><br />{a}: {say(pair.a[slot])}<br />{b}: {say(pair.b[slot])}</Tip>}
      <table className="sr-only"><caption>{noun} per month on the same dates</caption><thead><tr><th>Month</th><th>{a}</th><th>{b}</th><th>Days compared</th></tr></thead>
        <tbody>{pair.months.map((m, i) => <tr key={i}><th scope="row">{MONTHS[i]}</th><td>{fmtFine(m.a)}</td><td>{fmtFine(m.b)}</td><td>{m.days}</td></tr>)}</tbody></table>
    </div>
  )
}
