// What Aqua saw against what the other satellites give for it, in years whose ratios were fitted on the years before.
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { PickWord } from '../components/PickWord'
import type { FusionValidation, LeftOut, TestedYear } from '../fusion'
import { SLOTS } from '../record/seasons'
import { MONTH_SLOT, slotDate, ticks } from '../season/axis'
import { ramp } from '../theme'
import { MON3, addDays, diffDays, fmtDate, fmtFine, fmtNum } from '../util'
import { testedDays, testedSpans } from './leftOut'
import { BAND, within } from './ratios'
import { closeYears, times } from './verdict'

const PAD = 14, AXIS = 28, STRIP = 92, GAP = 34

/** The year that fits least: the reader should see the worst case first. */
export const hardest = (years: TestedYear[]): number => [...years].filter((y) => y.ratio).sort((a, b) => Math.abs(Math.log(b.ratio!)) - Math.abs(Math.log(a.ratio!)))[0]?.year ?? years[years.length - 1].year

export function WithoutAqua({ v, left }: { v: FusionValidation; left: LeftOut }) {
  const years = v.rolling_origin?.years ?? [], [chosen, setYear] = useState<number | null>(null)
  const year = years.some((y) => y.year === chosen) ? chosen! : hardest(years), row = years.find((y) => y.year === year)!
  return (
    <div data-testid="without-aqua">
      <Years years={years} left={left} year={year} onYear={setYear} />
      <div className="mt-10 grid gap-x-14 gap-y-4 wide:grid-cols-[minmax(15rem,21rem)_minmax(0,1fr)]">
        <div>
          <h3 className="display text-[1.375rem]"><PickWord label="Year shown day by day" testid="test-year" value={String(year)} options={years.map((y) => String(y.year))} onChange={(x) => setYear(Number(x))} /> day by day</h3>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            On {fmtNum(row.test_days)} tested days Aqua counted {fmtNum(row.sum_aqua)} detections. The estimate gives {fmtFine(row.sum_estimate)}, {row.ratio === null ? 'without a ratio' : `${times(row.ratio)} as many`}
            {closeYears(v)[1] > 1 && year === hardest(years) ? ', the poorest fit of all years' : ''}. It misses a single day by {fmtFine(row.mae)} on average; taking the mean day for every day would miss by {fmtFine(row.constant_mae)}.
          </p>
        </div>
        <Days left={left} year={year} />
      </div>
    </div>
  )
}

const LEGEND = () => (
  <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted">
    <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3" style={{ background: ramp()[3] }} />What Aqua saw, detections per day</li>
    <li className="flex items-center gap-2"><span aria-hidden className="h-[2px] w-5 bg-ink" />Estimate without Aqua</li>
  </ul>
)

function Years({ years, left, year, onYear }: { years: TestedYear[]; left: LeftOut; year: number; onYear: (y: number) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ i: number; x: number; y: number } | null>(null), narrow = width < 700
  const length = narrow ? 28 : 7, H = narrow ? 180 : 280, first = years[0].year, last = years[years.length - 1].year, start = `${first}-01-01`, all = diffDays(start, `${last}-12-31`) + 1
  const spans = useMemo(() => testedSpans(left, length), [left, length]), top = useMemo(() => spans.reduce((m, s) => Math.max(m, s.aqua || 0, s.estimate || 0), 1) * 1.03, [spans])
  const X = (d: string) => (diffDays(start, d) / all) * width, floor = PAD + H, y = (n: number) => floor - (n / top) * H, w = (length / all) * width
  const strip = floor + AXIS + GAP, height = strip + STRIP + 26, R = (r: number) => strip + STRIP / 2 - (Math.log(Math.min(2.2, Math.max(1 / 2.2, r))) / Math.log(2.2)) * (STRIP / 2 - 6), each = width / years.length, shown = each >= 46
  const paths = useMemo(() => {
    let area = `M0 ${floor}`, line = '', open = false
    spans.forEach((s, i) => {
      const x = i * w
      area += `L${x.toFixed(1)} ${y(s.aqua || 0).toFixed(1)}L${(x + w).toFixed(1)} ${y(s.aqua || 0).toFixed(1)}`
      if (!s.days) { open = false; return }
      line += `${open ? 'L' : 'M'}${(x + w / 2).toFixed(1)} ${y(s.estimate).toFixed(1)}`
      open = true
    })
    return { area: `${area}L${(spans.length * w).toFixed(1)} ${floor}Z`, line }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spans, width, top])
  const at = (e: PointerEvent<SVGSVGElement>) => Math.min(spans.length - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / w))), yearAt = (i: number) => Number(spans[i].start.slice(0, 4))
  const keys = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 } as Record<string, number>)[e.key], i = years.findIndex((t) => t.year === year)
    if (!by) return
    e.preventDefault()
    onYear(years[Math.min(years.length - 1, Math.max(0, i + by))].year)
  }
  const s = over ? spans[over.i] : null, now = years.find((t) => t.year === year)!
  return (
    <>
      <LEGEND />
      <div ref={box} className="relative w-full" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} tabIndex={0} role="slider" aria-label="Year shown day by day below. Left and right arrow keys change it" aria-valuemin={first} aria-valuemax={last} aria-valuenow={year} aria-valuetext={`${year}: the estimate is ${now.ratio === null ? 'without a ratio' : `${times(now.ratio)} what Aqua saw`}`}
            className="block cursor-pointer touch-pan-y select-none" onPointerMove={(e) => setOver({ i: at(e), x: e.clientX, y: e.clientY })} onPointerLeave={() => setOver(null)} onClick={() => over && onYear(Math.min(last, Math.max(first, yearAt(over.i))))} onKeyDown={keys}>
            <rect x={X(`${year}-01-01`)} y={0} width={(366 / all) * width} height={height} fill="var(--c-soft)" />
            {ticks(top, 3).map((t) => <g key={t}><line x1={0} x2={width} y1={y(t)} y2={y(t)} stroke="var(--c-line)" /><text x={0} y={y(t) - 5} fontSize={12} fill="var(--c-muted)" className="num">{fmtFine(t)}</text></g>)}
            <path d={paths.area} fill={ramp()[3]} /><path d={paths.line} fill="none" stroke="var(--c-ink)" strokeWidth={1.4} strokeLinejoin="round" />
            <line x1={0} x2={width} y1={floor + 0.5} y2={floor + 0.5} stroke="var(--c-edge)" />
            <rect x={0} y={R(BAND[1])} width={width} height={R(BAND[0]) - R(BAND[1])} fill="var(--c-line)" /><line x1={0} x2={width} y1={R(1)} y2={R(1)} stroke="var(--c-edge)" />
            <text x={0} y={strip - 10} fontSize={12} fill="var(--c-muted)">{narrow ? 'Estimate divided by Aqua. Band: 0.8 to 1.25' : 'Estimate divided by what Aqua saw. The band runs from 0.8 to 1.25 times.'}</text>
            {years.map((t) => {
              const x = X(`${t.year}-07-02`), on = t.year === year
              return (
                <g key={t.year}>
                  {(shown || on || t.year % 4 === 1) && <text x={Math.min(width - 16, Math.max(16, x))} y={floor + 19} textAnchor="middle" fontSize={13} fontWeight={on ? 700 : 400} fill={on ? 'var(--c-ink)' : 'var(--c-muted)'} className="num">{t.year}</text>}
                  {t.ratio !== null && <><circle cx={x} cy={R(t.ratio)} r={on ? 6 : 4.5} fill={within(t.ratio) ? 'var(--c-ink)' : 'var(--c-flag)'} stroke="var(--c-bg)" strokeWidth={1.5} />
                    {(shown || on) && <text x={Math.min(width - 14, Math.max(14, x))} y={strip + STRIP + 18} textAnchor="middle" fontSize={13} fontWeight={on ? 700 : 400} fill={on ? 'var(--c-ink)' : 'var(--c-muted)'} className="num">{t.ratio.toFixed(2)}</text>}</>}
                </g>
              )
            })}
            {over && <line x1={(over.i + 0.5) * w} x2={(over.i + 0.5) * w} y1={PAD} y2={floor} stroke="var(--c-ink)" strokeOpacity={0.5} pointerEvents="none" />}
          </svg>
        )}
        {over && s && <Tip x={over.x} y={over.y}><b>{fmtDate(s.start)} to {fmtDate(addDays(s.start, length - 1))}</b><br />{s.days ? <>Aqua {fmtFine(s.aqua)} per day<br />Estimate {fmtFine(s.estimate)} per day</> : 'not tested'}</Tip>}
        <table className="sr-only"><caption>Each year estimated without Aqua</caption><thead><tr><th>Year</th><th>Aqua</th><th>Estimate</th><th>Estimate divided by Aqua</th><th>Close to Aqua</th></tr></thead>
          <tbody>{years.map((t) => <tr key={t.year}><th scope="row">{t.year}</th><td>{fmtNum(t.sum_aqua)}</td><td>{fmtNum(t.sum_estimate)}</td><td>{t.ratio?.toFixed(2) ?? 'none'}</td><td>{t.within_level ? 'yes' : 'no'}</td></tr>)}</tbody></table>
      </div>
    </>
  )
}

function Days({ left, year }: { left: LeftOut; year: number }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<{ slot: number; x: number; y: number } | null>(null), height = 260, floor = height - 24
  const { aqua, estimate } = useMemo(() => testedDays(left, year), [left, year]), w = width / SLOTS
  const top = useMemo(() => { let m = 1; for (let i = 0; i < SLOTS; i++) m = Math.max(m, aqua[i] || 0, estimate[i] || 0); return m * 1.04 }, [aqua, estimate]), y = (n: number) => floor - (n / top) * (floor - 12)
  const paths = useMemo(() => {
    let area = `M0 ${floor}`, line = '', open = false
    for (let i = 0; i < SLOTS; i++) {
      const v = y(aqua[i] || 0).toFixed(1)
      area += `L${(i * w).toFixed(1)} ${v}L${((i + 1) * w).toFixed(1)} ${v}`
      if (Number.isNaN(estimate[i])) { open &&= i === 59; continue } // 29 February has no place in most years
      line += `${open ? 'L' : 'M'}${((i + 0.5) * w).toFixed(1)} ${y(estimate[i]).toFixed(1)}`
      open = true
    }
    return { area: `${area}L${width} ${floor}Z`, line }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aqua, estimate, width, top])
  const move = (e: PointerEvent<SVGSVGElement>) => setOver({ slot: Math.min(SLOTS - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / w))), x: e.clientX, y: e.clientY })
  return (
    <div ref={box} className="relative min-w-0" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Detections per day in ${year}: what Aqua saw and the estimate without it`} className="block touch-pan-y" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setOver(null)}>
          {ticks(top, 3).map((t) => <g key={t}><line x1={0} x2={width} y1={y(t)} y2={y(t)} stroke="var(--c-line)" /><text x={0} y={y(t) - 5} fontSize={12} fill="var(--c-muted)" className="num">{fmtFine(t)}</text></g>)}
          <path d={paths.area} fill={ramp()[3]} /><path d={paths.line} fill="none" stroke="var(--c-ink)" strokeWidth={1.4} strokeLinejoin="round" />
          <line x1={0} x2={width} y1={floor + 0.5} y2={floor + 0.5} stroke="var(--c-edge)" />
          {MONTH_SLOT.map((s, i) => (width > 560 || i % 2 === 0) && <text key={s} x={s * w + 1} y={height - 5} fontSize={12} fill="var(--c-muted)">{MON3[i]}</text>)}
          {over && <rect x={over.slot * w} y={12} width={Math.max(1.5, w)} height={floor - 12} fill="var(--c-ink)" fillOpacity={0.35} pointerEvents="none" />}
        </svg>
      )}
      {over && <Tip x={over.x} y={over.y}><b>{slotDate(over.slot)} {year}</b><br />{Number.isNaN(aqua[over.slot]) ? 'not tested' : <>Aqua {fmtNum(aqua[over.slot])}<br />Estimate {fmtNum(estimate[over.slot])}</>}</Tip>}
    </div>
  )
}
