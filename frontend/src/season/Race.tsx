// Every year as one line: the running total since 1 January. The chosen year is drawn over all others.
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { dayOnCalendar, type Regime } from '../record/rules'
import { SLOTS, median, ordinal, type Season } from '../record/seasons'
import { ramp } from '../theme'
import { MON3, fmtFine } from '../util'
import { MONTH_SLOT, slotDate, slotOf365, ticks } from './axis'

interface Over { slot: number; year: number; x: number; y: number }
interface Props { all: Season[]; year: number; usualSeason: Regime['season'] | null; noun: string; months?: string[]; usual?: string; tall?: number; digits?: (v: number) => string }

const kept = <T extends { y: number }>(marks: T[], gap: number): T[] => marks.reduce<T[]>((out, m) => (out.some((o) => Math.abs(o.y - m.y) < gap) ? out : [...out, m]), [])

/** `months`, `usual` and `digits`: words and numbers on the figure, for the briefing in Indonesian. `tall`: height above the axis in pixels. */
export function Race({ all, year, usualSeason, noun, months = MON3, usual: usualWord = 'usual', tall, digits = fmtFine }: Props) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<Over | null>(null)
  const own = all.find((s) => s.year === year), narrow = width < 640
  const right = narrow ? 44 : 84, top = 26, base = tall ?? (narrow ? 334 : 442), height = base + (usualSeason && !narrow ? 58 : 26), plot = Math.max(1, width - right)
  const most = Math.max(1, ...all.map((s) => s.total)) * 1.02
  const x = (slot: number) => (slot / (SLOTS - 1)) * plot, y = (v: number) => base - (v / most) * (base - top)
  const line = (sums: ArrayLike<number>, last = SLOTS - 1) => { let d = ''; for (let i = 0; i <= last; i++) d += `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(sums[i]).toFixed(1)}`; return d }

  const back = useMemo(() => {
    const others = all.filter((s) => s.year !== year), full = others.filter((s) => s.complete)
    const usual = full.length >= 5 ? Array.from({ length: SLOTS }, (_, i) => median(full.map((s) => s.sums[i]))) : null
    const ends = kept([...(usual ? [{ y: y(usual[SLOTS - 1]), text: usualWord, strong: true }] : []), ...[...others].sort((a, b) => b.total - a.total).map((s) => ({ y: y(s.total), text: String(s.year), strong: false }))], 15)
    return { others, full, usual, ends, paths: others.map((s) => ({ year: s.year, complete: s.complete, d: line(s.sums, s.last) })) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, year, width, usualWord])

  if (!own) return null
  const nearest = (slot: number, py: number): number => all.filter((s) => s.last >= slot).reduce((a, b) => (Math.abs(y(b.sums[slot]) - py) < Math.abs(y(a.sums[slot]) - py) ? b : a), own).year
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), slot = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / plot)) * (SLOTS - 1))
    setOver({ slot, year: nearest(slot, e.clientY - r.top), x: e.clientX, y: e.clientY })
  }
  const at = (slot: number, el: Element): Over => { const r = el.getBoundingClientRect(), k = Math.min(own.last, Math.max(0, slot)); return { slot: k, year, x: r.left + x(k), y: r.top + y(own.sums[k]) } }
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -30, PageUp: 30 } as Record<string, number>)[e.key]
    if (!by) return
    e.preventDefault()
    setOver(at((over?.slot ?? own.last) + by, e.currentTarget))
  }
  const place = (slot: number) => { const n = back.full.filter((s) => s.sums[slot] > own.sums[slot]).length + 1; return back.full.length >= 5 ? `, ${ordinal(n)} of ${back.full.length + 1}` : '' }
  const shown = over ? all.find((s) => s.year === over.year)! : null, slot = over?.slot ?? own.last, hot = ramp()[4], endX = x(own.last), endY = y(own.sums[own.last])
  return (
    <div ref={box} className="figure relative w-full" style={{ height }} data-testid="season-race">
      {width > 0 && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} tabIndex={0} role="slider" aria-label={`Running total of ${noun} since 1 January, one line per year. Arrow keys move through ${year}`} aria-valuemin={0} aria-valuemax={own.last} aria-valuenow={Math.min(slot, own.last)}
          aria-valuetext={`${slotDate(Math.min(slot, own.last))}: ${fmtFine(own.sums[Math.min(slot, own.last)])}${place(Math.min(slot, own.last))} years`} className="block touch-pan-y select-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setOver(null)} onKeyDown={keys} onBlur={() => setOver(null)}>
          {ticks(most).map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--c-line)" /><text x={0} y={y(v) - 5} fontSize={12} fill="var(--c-muted)" className="num">{digits(v)}</text></g>)}
          <line x1={0} x2={plot} y1={base} y2={base} stroke="var(--c-edge)" />
          {MONTH_SLOT.map((s, i) => (!narrow || i % 2 === 0) && <text key={s} x={x(s)} y={base + 17} fontSize={12} fill="var(--c-muted)">{months[i]}</text>)}
          {back.paths.map((p) => <path key={p.year} d={p.d} fill="none" stroke="var(--c-edge)" strokeWidth={1.1} strokeDasharray={p.complete ? undefined : '3 3'} opacity={shown && shown.year !== year ? 0.4 : 0.75} />)}
          {back.usual && <path d={line(back.usual)} fill="none" stroke="var(--c-ink)" strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />}
          {shown && shown.year !== year && <path d={line(shown.sums, shown.last)} fill="none" stroke="var(--c-ink)" strokeWidth={2} />}
          {back.ends.map((e) => <text key={e.text} x={plot + 7} y={e.y + 4} fontSize={12} fontWeight={shown && String(shown.year) === e.text ? 700 : 400} fill={e.strong || (shown && String(shown.year) === e.text) ? 'var(--c-ink)' : 'var(--c-muted)'} className="num">{e.text}</text>)}
          <path d={line(own.sums, own.last)} fill="none" stroke={hot} strokeOpacity={0.2} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
          <path key={`${year}${noun}`} d={line(own.sums, own.last)} pathLength={1} className="trace" fill="none" stroke={hot} strokeWidth={3} strokeLinejoin="round" />
          <circle cx={endX} cy={endY} r={5} fill={hot} stroke="var(--c-bg)" strokeWidth={2} />
          <text x={Math.min(endX + 11, width - 4)} y={endY + 5} textAnchor={endX + 60 > width ? 'end' : 'start'} fontSize={narrow ? 15 : 19} fill="var(--c-ink)" className="display num" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={5}>{year}</text>
          {over && <line x1={x(slot)} x2={x(slot)} y1={top - 10} y2={base} stroke="var(--c-ink)" strokeOpacity={0.45} pointerEvents="none" />}
          {over && shown && <circle cx={x(Math.min(slot, shown.last))} cy={y(shown.sums[Math.min(slot, shown.last)])} r={4} fill={shown.year === year ? hot : 'var(--c-ink)'} stroke="var(--c-bg)" strokeWidth={2} />}
          {usualSeason && !narrow && <UsualSeason season={usualSeason} x={x} y={base + 34} />}
        </svg>
      )}
      {over && shown && <Tip x={over.x} y={over.y}><b>{slotDate(slot)}</b><br />{shown.year !== year && <>{shown.year}: {fmtFine(shown.sums[slot])}<br /></>}{slot <= own.last && <>{year}: {fmtFine(own.sums[slot])}{place(slot)}</>}</Tip>}
      <table className="sr-only"><caption>{noun} per year</caption><thead><tr><th>Year</th><th>By {slotDate(own.last)}</th><th>Whole year</th></tr></thead>
        <tbody>{all.map((s) => <tr key={s.year}><th scope="row">{s.year}{s.complete || s.year === year ? '' : ' (incomplete)'}</th><td>{fmtFine(s.sums[own.last])}</td><td>{fmtFine(s.total)}</td></tr>)}</tbody></table>
    </div>
  )
}

/** When the year usually happens: from a tenth of its detections to nine tenths, with the half marked. */
function UsualSeason({ season, x, y }: { season: NonNullable<Regime['season']>; x: (slot: number) => number; y: number }) {
  const [a, b, c] = (['onset', 'peak', 'end'] as const).map((k) => x(slotOf365(season[k].median)))
  const says = (k: 'onset' | 'peak' | 'end') => dayOnCalendar(season[k].median)
  return (
    <g fontSize={12} fill="var(--c-muted)" className="num">
      <line x1={a} x2={c} y1={y} y2={y} stroke="var(--c-muted)" strokeWidth={3} />
      {[a, b, c].map((v) => <line key={v} x1={v} x2={v} y1={y - 5} y2={y + 5} stroke="var(--c-muted)" strokeWidth={1.5} />)}
      <text x={a - 8} y={y + 4} textAnchor="end">a usual year has a tenth by {says('onset')}</text><text x={b} y={y + 19} textAnchor="middle">half by {says('peak')}</text><text x={c + 8} y={y + 4}>nine tenths by {says('end')}</text>
    </g>
  )
}
