// First and last day of the analysis: every year of the archive one click away, or any two dates.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state'
import { cls, fmtDate } from '../util'
import { Icon } from './ui'

export function RangePick() {
  const s = useApp(), dr = s.dataRange, [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  if (!dr) return null
  const [lo, hi] = dr, clip = (y: number): [string, string] => [`${y}-01-01` < lo ? lo : `${y}-01-01`, `${y}-12-31` > hi ? hi : `${y}-12-31`]
  const years = Array.from({ length: Number(hi.slice(0, 4)) - Number(lo.slice(0, 4)) + 1 }, (_, i) => Number(lo.slice(0, 4)) + i)
  const whole = s.start === lo && s.end === hi, year = years.find((y) => clip(y)[0] === s.start && clip(y)[1] === s.end)
  const done = () => { setOpen(false); box.current?.querySelector('button')?.focus() } // the button that was pressed goes away, so the focus goes back to the one that opened it
  const apply = (a: string, b: string) => s.set({ start: a, end: b, date: s.date < a || s.date > b ? b : s.date })
  const text = whole ? `${lo.slice(0, 4)} to ${hi.slice(0, 4)}` : year ? String(year) : `${fmtDate(s.start)} to ${fmtDate(s.end)}`
  return (
    <div ref={box} className="relative">
      <button type="button" className="pick" aria-expanded={open} aria-label={`Analysis range: ${fmtDate(s.start)} to ${fmtDate(s.end)}`} data-testid="range" onClick={() => setOpen(!open)}><span className="num">{text}</span><Icon name="down" className="h-3.5 w-3.5 opacity-60" /></button>
      {open && (
        <div className="panel absolute left-0 top-full z-20 mt-1 w-[min(21rem,calc(100vw-2rem))] p-4" role="dialog" aria-label="Analysis range, UTC days">
          <button type="button" className={cls('btn w-full', whole && 'btn-primary')} onClick={() => { apply(lo, hi); done() }}>Whole archive, {lo.slice(0, 4)} to {hi.slice(0, 4)}</button>
          <div className="num mt-3 grid grid-cols-6 gap-px bg-line">{years.map((y) => <button key={y} type="button" aria-pressed={y === year} className={cls('h-9 text-[13px]', y === year ? 'bg-ink font-bold text-bg' : 'bg-panel hover:bg-hover active:bg-line')} onClick={() => { apply(...clip(y)); done() }}>{y}</button>)}</div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-[13px] text-muted">First day<input type="date" className="field mt-1 w-full" aria-label="Analysis range start" value={s.start} min={lo} max={s.end} onChange={(e) => e.target.value && apply(e.target.value, s.end)} /></label>
            <label className="text-[13px] text-muted">Last day<input type="date" className="field mt-1 w-full" aria-label="Analysis range end" value={s.end} min={s.start} max={hi} onChange={(e) => e.target.value && apply(s.start, e.target.value)} /></label>
          </div>
        </div>
      )}
    </div>
  )
}
