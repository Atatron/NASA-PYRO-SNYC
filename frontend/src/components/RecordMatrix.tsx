// The whole record on one picture: a row per year, a cell per day, the total of each year beside it.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { namedRows, numberedRows, scaleTop, yearRows, yearTotal } from '../record/series'
import { CHART_DARK, CHART_LIGHT, RAMP_DARK, RAMP_LIGHT } from '../theme'
import { useApp } from '../state'
import { MON3, addDays, daysInMonth, diffDays } from '../util'
import { useCanvas } from './useCanvas'

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] // every row keeps a place for 29 February, so months stay in line
const MONTH_AT = DAYS.reduce<number[]>((a, n, i) => [...a, a[i] + n], [0])
const TOP = 18, YEAR_W = 40
const columnOf = (iso: string) => MONTH_AT[Number(iso.slice(5, 7)) - 1] + Number(iso.slice(8)) - 1

export interface MatrixProps {
  start: string // date of the first value
  values: Float32Array | null
  label: string // what is shown, for people who do not see the picture
  dark?: boolean
  selected?: string | null
  rowHeight?: number
  totals?: boolean
  onPick?: (date: string) => void
  onHover?: (day: { date: string; value: number; x: number; y: number } | null) => void
}
interface Layout { cells: Float32Array; bars: Float32Array; totals: number[]; known: boolean[] }

/** Values as shares of the scale: a few extreme days must not turn the rest black. */
export const matrixTop = (values: Float32Array): number => scaleTop(values, 0.996)
function layoutOf(start: string, values: Float32Array): Layout {
  const top = matrixTop(values), rows = yearRows({ start, end: addDays(start, values.length - 1) }), years = rows.map((r) => yearTotal(values, r)), sums = years.map((y) => y.total), most = Math.max(1e-6, ...sums)
  return { cells: values.map((v) => (v > 0 ? Math.sqrt(Math.min(1, v / top)) : v)), bars: Float32Array.from(sums, (s) => s / most), totals: sums, known: years.map((y) => y.known > 0) }
}

export function RecordMatrix({ start, values, label, dark, selected, rowHeight = 15, totals = true, onPick, onHover }: MatrixProps) {
  const theme = useApp((s) => s.theme), night = dark ?? theme === 'dark'
  const to = useMemo(() => (values ? layoutOf(start, values) : null), [start, values]), shown = useMorph(to)
  const rows = useMemo(() => (values ? yearRows({ start, end: addDays(start, values.length - 1) }) : []), [start, values])
  const height = TOP + Math.max(27, rows.length) * rowHeight, box = useRef<HTMLDivElement>(null)
  const side = (w: number) => (totals ? (w < 640 ? 74 : 190) : 0), cellW = (w: number) => (w - YEAR_W - side(w)) / 366
  const { ref, width } = useCanvas(({ ctx, width: w }) => {
    const c = night ? CHART_DARK : CHART_LIGHT, ramp = night ? RAMP_DARK : RAMP_LIGHT, cw = cellW(w), dpr = Math.min(3, window.devicePixelRatio || 1)
    const px = (v: number) => Math.round(v * dpr) / dpr
    ctx.font = '12px "Hanken Grotesk", sans-serif'
    ctx.fillStyle = c.muted
    MONTH_AT.slice(0, 12).forEach((d, m) => { if (cw > 1.4 || m % 2 === 0) ctx.fillText(MON3[m], YEAR_W + d * cw, 11) })
    if (!shown || !values) return
    const named = namedRows(rows.length, rowHeight), numbered = numberedRows(to?.totals ?? [], rowHeight)
    rows.forEach((r, i) => {
      const y = TOP + i * rowHeight, h = rowHeight - (rowHeight > 11 ? 2 : 1)
      const line = y + h / 2 + 4.5 // the baseline that centres 12 px text on the row
      ctx.fillStyle = c.muted
      if (named.has(i)) ctx.fillText(String(r.year), 0, line)
      ctx.fillStyle = c.faint
      ctx.fillRect(YEAR_W, y, px(366 * cw), h)
      for (let d = 0; d < r.days; d++) {
        const k = r.first + d
        if (k < 0 || k >= shown.cells.length) continue
        const v = shown.cells[k], col = d + (r.days === 365 && d >= 59 ? 1 : 0), x = px(YEAR_W + col * cw), end = px(YEAR_W + (col + 1) * cw)
        if (Number.isNaN(v)) { ctx.fillStyle = c.unknown; if (d % 3 === 0) ctx.fillRect(x, y + h / 2, Math.max(1, end - x), 1); continue }
        if (v <= 0.001) continue
        ctx.fillStyle = ramp[Math.min(ramp.length - 1, Math.floor(v * ramp.length))]
        ctx.fillRect(x, y, Math.max(1 / dpr, end - x), h)
      }
      if (!totals) return
      if (!shown.known[i]) { ctx.fillStyle = c.muted; if (named.has(i)) ctx.fillText('no data', YEAR_W + 366 * cw + 10, line); return }
      const x0 = YEAR_W + 366 * cw + 10, room = side(w) - 10 - (w < 640 ? 0 : 72)
      ctx.fillStyle = c.ink
      ctx.fillRect(x0, y + h * 0.25, Math.max(1, shown.bars[i] * room), h * 0.5)
      if (w >= 640 && numbered.has(i)) { ctx.fillStyle = c.muted; ctx.fillText(Math.round(shown.totals[i]).toLocaleString('en-US'), x0 + shown.bars[i] * room + 7, line) }
    })
  }, [shown, night, rowHeight, totals])

  const dayAt = (e: PointerEvent): { date: string; k: number } | null => {
    const b = box.current!.getBoundingClientRect(), col = Math.floor((e.clientX - b.left - YEAR_W) / cellW(b.width)), row = rows[Math.floor((e.clientY - b.top - TOP) / rowHeight)]
    if (!row || col < 0 || col > 365) return null
    const m = MONTH_AT.findIndex((_, i) => col < MONTH_AT[i + 1]), day = Math.min(col - MONTH_AT[m] + 1, daysInMonth(row.year, m + 1))
    const date = `${row.year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, k = diffDays(start, date)
    return k >= 0 && k < (values?.length ?? 0) ? { date, k } : null
  }
  const [over, setOver] = useState<string | null>(null)
  const move = (e: PointerEvent) => {
    const d = dayAt(e)
    if ((d?.date ?? null) === over) return
    setOver(d?.date ?? null)
    onHover?.(d && values ? { date: d.date, value: values[d.k], x: e.clientX, y: e.clientY } : null)
  }
  const mark = (iso: string | null | undefined, tone: string) => {
    if (!iso || !rows.length || !width) return null
    const y = TOP + (Number(iso.slice(0, 4)) - rows[0].year) * rowHeight, cw = cellW(width)
    return <span aria-hidden className={tone} style={{ position: 'absolute', left: YEAR_W + columnOf(iso) * cw - 3, top: y - 2, width: Math.max(7, cw + 6), height: rowHeight + 2, pointerEvents: 'none' }} />
  }
  const step = (e: KeyboardEvent) => {
    if (!selected || !values || !onPick) return
    const years = ({ ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key], days = ({ ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 } as Record<string, number>)[e.key]
    if (!years && !days) return
    e.preventDefault()
    const next = days ? addDays(selected, days) : `${Number(selected.slice(0, 4)) + years}${selected.slice(4) === '-02-29' ? '-02-28' : selected.slice(4)}`, k = diffDays(start, next)
    if (k >= 0 && k < values.length) onPick(next)
  }
  const keys = onPick && selected ? { tabIndex: 0, role: 'slider', 'aria-label': `${label}. Arrow keys move by a day or a year`, 'aria-valuemin': 0, 'aria-valuemax': (values?.length ?? 1) - 1, 'aria-valuenow': diffDays(start, selected), 'aria-valuetext': selected, onKeyDown: step } : {}
  return (
    <div ref={box} {...keys} data-testid="record-matrix" className={onPick ? 'relative w-full cursor-pointer' : 'relative w-full'} style={{ height }} onPointerMove={move} onPointerLeave={() => { setOver(null); onHover?.(null) }}
      onClick={(e) => { const d = dayAt(e as unknown as PointerEvent); if (d) onPick?.(d.date) }}>
      <canvas ref={ref} className="h-full w-full" {...(onPick ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })} />
      {mark(over, night ? 'border border-white/70' : 'border border-black/60')}{mark(selected, night ? 'border-2 border-white' : 'border-2 border-black')}
      {to && <table className="sr-only"><caption>{label}, total per year</caption><tbody>{rows.map((r, i) => <tr key={r.year}><th scope="row">{r.year}</th><td>{Math.round(to.totals[i]).toLocaleString('en-US')}</td></tr>)}</tbody></table>}
    </div>
  )
}

/** Moves from the old picture to the new one, so that the eye can follow what a change of scale does to every year. */
function useMorph(to: Layout | null): Layout | null {
  const [now, setNow] = useState(to), from = useRef(to)
  useEffect(() => {
    const a = from.current
    if (!to || !a || a === to || a.cells.length !== to.cells.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = to; setNow(to); return }
    let raf = 0, t0 = 0
    const mix = (x: Float32Array, y: Float32Array, k: number) => y.map((v, i) => (Number.isNaN(v) || Number.isNaN(x[i]) ? v : x[i] + (v - x[i]) * k))
    const step = (t: number) => {
      t0 ||= t
      const p = Math.min(1, (t - t0) / 650), k = p * p * (3 - 2 * p)
      const mid = p < 1 ? { cells: mix(a.cells, to.cells, k), bars: mix(a.bars, to.bars, k), totals: to.totals.map((v, i) => a.totals[i] + (v - a.totals[i]) * k), known: to.known } : to
      from.current = mid
      setNow(mid)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to])
  return now
}
