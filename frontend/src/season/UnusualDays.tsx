// Day by day against the usual range of the same dates in earlier years.
import { useState } from 'react'
import { Steps } from '../atlas/CellMap'
import { Tip } from '../atlas/Tip'
import { useWidth } from '../atlas/useWidth'
import { longDate } from '../record/seasons'
import { BANDS, type Band, type DayScore } from '../record/rules'
import { BAND_COLOR } from '../theme'
import { MON3, fmtFine } from '../util'
import { ticks } from './axis'

export function UnusualDays({ days, byBand, noun, onPick }: { days: DayScore[]; byBand: Record<Band, number>; noun: string; onPick: (date: string) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), [over, setOver] = useState<number | null>(null), [at, setAt] = useState({ x: 0, y: 0 })
  const height = width < 640 ? 230 : 290, base = height - 24, top = 18, band = width / Math.max(1, days.length), most = Math.max(1, ...days.map((d) => d.value ?? 0)) * 1.02
  const y = (v: number) => base - (Math.min(v, most) / most) * (base - top), edges = (k: 'p25' | 'p75' | 'median') => days.map((d, i) => `${((i + 0.5) * band).toFixed(1)} ${y(d[k] ?? 0).toFixed(1)}`)
  const d = over !== null ? days[over] : null
  return (
    <>
    <div ref={box} className="relative w-full" style={{ height }} data-testid="unusual-days">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Daily ${noun} against the usual range of the date`} className="block cursor-pointer touch-pan-y" onPointerLeave={() => setOver(null)}
          onPointerMove={(e) => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / band); setOver(i >= 0 && i < days.length ? i : null); setAt({ x: e.clientX, y: e.clientY }) }} onClick={() => d && onPick(d.date)}>
          {ticks(most, 3).map((v) => <g key={v}><line x1={0} x2={width} y1={y(v)} y2={y(v)} stroke="var(--c-line)" /><text x={0} y={y(v) - 5} fontSize={12} fill="var(--c-muted)" className="num">{fmtFine(v)}</text></g>)}
          {days.map((x, i) => x.value === null
            ? <rect key={x.date} x={i * band} y={base - 6} width={Math.max(1, band - 1)} height={6} fill="var(--c-line)" />
            : <rect key={x.date} x={i * band + band * 0.12} y={y(x.value)} width={Math.max(1, band * 0.76)} height={Math.max(x.value > 0 ? 1 : 0, base - y(x.value))} fill={x.band ? BAND_COLOR[x.band] : 'var(--c-edge)'} opacity={over === null || over === i ? 1 : 0.6} />)}
          {days.some((x) => x.p75 !== undefined) && <>
            <path d={`M${edges('p75').join('L')}L${edges('p25').reverse().join('L')}Z`} fill="var(--c-ink)" fillOpacity={0.2} pointerEvents="none" />
            <path d={`M${edges('p75').join('L')}`} fill="none" stroke="var(--c-ink)" strokeWidth={1.5} pointerEvents="none" /></>}
          <line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke="var(--c-edge)" />
          {days.map((x, i) => x.date.endsWith('-01') && i * band < width - 30 && <text key={x.date} x={i * band} y={height - 6} fontSize={12} fill="var(--c-muted)">{MON3[Number(x.date.slice(5, 7)) - 1]}</text>)}
        </svg>
      )}
      {d && <Tip x={at.x} y={at.y}><b>{longDate(d.date)}</b><br />{d.value === null ? 'no record' : <>{fmtFine(d.value)}{d.band && `, ${d.band}`}{d.median !== undefined && <><br />usual {fmtFine(d.p25!)} to {fmtFine(d.p75!)}, median {fmtFine(d.median)}</>}</>}</Tip>}
    </div>
    <div className="mt-3"><Steps items={BANDS.filter((b) => byBand[b]).map((b) => ({ color: BAND_COLOR[b], label: `${b}, ${fmtFine(byBand[b])}` }))} unit="Days" /></div>
    </>
  )
}
