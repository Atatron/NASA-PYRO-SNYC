// Every month of the archive twice: what the satellites counted, one above the other, and the same months on one scale.
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { monthSums } from '../record/spans'
import type { Satellites } from '../record/usePacked'
import { ticks } from '../season/axis'
import { SERIES_COLOR } from '../theme'
import { MONTHS, SERIES_SHORT, fmtFine, fmtNum } from '../util'

export const SAT_NAME: Record<string, string> = { Terra: 'Terra', Aqua: 'Aqua', SNPP: 'Suomi NPP', N20: 'NOAA-20', N21: 'NOAA-21', MODIS: 'MODIS, Terra and Aqua', VIIRS_SNPP: 'Suomi NPP', VIIRS_N20: 'NOAA-20', VIIRS_N21: 'NOAA-21' }
const TOP = 58, RAW = 250, GAP = 74, ONE = 170, FOOT = 8

/** Names in as few rows as they need, so that none covers another. */
function rows(marks: { x: number; w: number }[]): number[] {
  const ends: number[] = []
  return marks.map(({ x, w }) => { let r = ends.findIndex((e) => e + 10 < x); if (r < 0) r = ends.length; ends[r] = x + w; return r })
}

export function WholeRecord({ sats, onMonth }: { sats: Satellites; onMonth: (first: string) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ i: number; x: number; y: number } | null>(null)
  const data = useMemo(() => {
    const each = sats.each.map((s) => ({ key: s.key, months: monthSums(sats.start, s.values) })).filter((s) => s.months.some((m) => m.known > 0)), fused = sats.fused ? monthSums(sats.start, sats.fused) : null
    const months = each[0]?.months ?? fused ?? [], raw = months.map((_, i) => each.reduce((n, s) => n + s.months[i].total, 0))
    return { each, fused, months, raw, most: Math.max(1, ...raw), one: Math.max(1, ...(fused ?? []).map((m) => m.total)) }
  }, [sats])
  const { each, fused, months, raw } = data, n = months.length, w = width / Math.max(1, n), thin = w < 3, height = TOP + RAW + GAP + (fused ? ONE + FOOT : 0)
  const base = TOP + RAW, low = base + GAP + ONE, y1 = (v: number) => (v / data.most) * RAW, y2 = (v: number) => (v / data.one) * ONE
  const bars = (from: (i: number) => number, size: (i: number) => number, floor: number) => { let d = ''; for (let i = 0; i < n; i++) { const h = size(i); if (h > 0.05) d += `M${(i * w).toFixed(2)} ${(floor - from(i)).toFixed(1)}h${(thin ? w + 0.1 : w - 1).toFixed(2)}v${(-h).toFixed(1)}h${(-(thin ? w + 0.1 : w - 1)).toFixed(2)}Z` } return d }
  const paths = useMemo(() => {
    const under = new Float64Array(n)
    return each.map((s) => { const start = Float64Array.from(under), d = bars((i) => y1(start[i]), (i) => y1(s.months[i].total), base); s.months.forEach((m, i) => { under[i] += m.total }); return { key: s.key, d } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, width])
  const since = each.map((s) => s.months.findIndex((m) => m.known > 0)), at = rows(since.map((i, k) => ({ x: Math.min(i * w, width - 90), w: 14 + SAT_NAME[each[k].key].length * 7 })))
  const move = (e: PointerEvent<SVGSVGElement>) => setOver({ i: Math.min(n - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / w))), x: e.clientX, y: e.clientY })
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'Enter' && over) return onMonth(months[over.i].start)
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -12, PageUp: 12 } as Record<string, number>)[e.key]
    if (!by) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect(), i = Math.min(n - 1, Math.max(0, (over?.i ?? n) + by))
    setOver({ i, x: r.left + i * w, y: r.top + base - 60 })
  }
  const i = over?.i ?? n - 1, m = months[i], every = w * 12 >= 40 ? 1 : w * 12 >= 20 ? 2 : 5
  const says = m && `${MONTHS[m.month - 1]} ${m.year}: ${each.filter((s) => s.months[i].known).map((s) => `${SAT_NAME[s.key]} ${fmtNum(s.months[i].total)}`).join(', ')}${fused ? `, harmonized ${fused[i].known ? fmtFine(fused[i].total) : 'no record'}` : ''}`
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-testid="whole-record">
      {width > 0 && m && (
        <svg width={width} height={height} tabIndex={0} role="slider" aria-label="Detections per month by satellite, and harmonized. Arrow keys move by month, Enter opens the month in the calendar" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={says}
          className="block cursor-pointer touch-pan-y select-none" onPointerMove={move} onPointerLeave={() => setOver(null)} onBlur={() => setOver(null)} onKeyDown={keys} onClick={() => over && onMonth(months[over.i].start)}>
          {ticks(data.most, 3).map((v) => <g key={v}><line x1={0} x2={width} y1={base - y1(v)} y2={base - y1(v)} stroke="var(--c-line)" /><text x={0} y={base - y1(v) - 5} fontSize={12} fill="var(--c-muted)" className="num">{fmtFine(v)}</text></g>)}
          {fused && ticks(data.one, 2).map((v) => <g key={v}><line x1={0} x2={width} y1={low - y2(v)} y2={low - y2(v)} stroke="var(--c-line)" /><text x={0} y={low - y2(v) - 5} fontSize={12} fill="var(--c-muted)" className="num">{fmtFine(v)}</text></g>)}
          {over && <rect x={i * w} y={TOP - 6} width={Math.max(2, w)} height={height - TOP} fill="var(--c-hover)" pointerEvents="none" />}
          {since.map((k, j) => (
            <g key={each[j].key}>
              <line x1={k * w + 0.5} x2={k * w + 0.5} y1={at[j] * 17 + 4} y2={base} stroke="var(--c-edge)" strokeDasharray={j ? '1 3' : undefined} opacity={j ? 1 : 0} />
              <rect x={Math.min(k * w, width - 90)} y={at[j] * 17 + 1} width={9} height={9} fill={SERIES_COLOR[each[j].key]} /><text x={Math.min(k * w, width - 90) + 14} y={at[j] * 17 + 10} fontSize={12} fill="var(--c-ink)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4}>{SAT_NAME[each[j].key]}</text>
            </g>
          ))}
          {paths.map((p) => <path key={p.key} d={p.d} fill={SERIES_COLOR[p.key]} />)}
          <line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke="var(--c-edge)" />
          {months.map((x, k) => x.month === 1 && x.year % every === 0 && k * w < width - 28 && <text key={k} x={k * w} y={base + 17} fontSize={12} fill="var(--c-muted)" className="num">{x.year}</text>)}
          {fused && <><path d={bars(() => 0, (k) => y2(fused[k].total), low)} fill={SERIES_COLOR.FUSED} /><line x1={0} x2={width} y1={low + 0.5} y2={low + 0.5} stroke="var(--c-edge)" />
            <text x={0} y={base + 50} fontSize={13} fontWeight={700} fill="var(--c-ink)" paintOrder="stroke" stroke="var(--c-bg)" strokeWidth={4}>The same months harmonized</text></>}
        </svg>
      )}
      {over && m && <Tip x={over.x} y={over.y}><b>{MONTHS[m.month - 1]} {m.year}</b>{[...each].reverse().filter((s) => s.months[i].known).map((s) => <span key={s.key} className="block"><span className="mr-1.5 inline-block h-2 w-2" style={{ background: SERIES_COLOR[s.key] }} />{SAT_NAME[s.key] ?? SERIES_SHORT[s.key]} {fmtNum(s.months[i].total)}</span>)}<span className="block">All {fmtNum(raw[i])}</span>{fused && <span className="block">Harmonized {fused[i].known ? fmtFine(fused[i].total) : 'no record'}</span>}</Tip>}
    </div>
  )
}
