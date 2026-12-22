import { Suspense, lazy, useEffect, useId, useState, type ReactNode } from 'react'
import type { EChartsCoreOption } from 'echarts/core'
import { serverAwake, useLoadProgress } from '../api'
import { closed, cls } from '../util'

const EChartImpl = lazy(() => import('./EChartImpl'))
export function EChart(props: {
  option: EChartsCoreOption; height?: number | string; onClick?: (p: { dataIndex: number; seriesName?: string; name?: string }) => void
  ariaLabel: string; className?: string
}) {
  return <Suspense fallback={<div role="img" aria-label={props.ariaLabel} className={props.className} style={{ height: props.height ?? 220, width: '100%' }} />}><EChartImpl {...props} /></Suspense>
}

export function Info({ children, label = 'More information' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="relative inline-block align-middle">
      <button type="button" aria-label={label} aria-expanded={open} aria-describedby={open ? id : undefined}
        className="tap-around ml-1.5 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border border-edge text-[11px] font-bold text-muted hover:border-ink hover:text-ink active:bg-soft"
        onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>?</button>
      {open && (
        <span id={id} role="tooltip" className="absolute left-1/2 top-6 z-[1200] w-[min(18rem,80vw)] -translate-x-1/2 border border-line bg-raised p-3 text-left text-xs font-normal leading-relaxed text-ink">
          {children}
        </span>
      )}
    </span>
  )
}

/** Two or three options: a segmented pill. Four or more: a compact dropdown (same values, same onChange). */
export function Seg<T extends string | number>({ value, options, onChange, label, pills }: { value: T; options: { value: T; label: string; title?: string }[]; onChange: (v: T) => void; label: string; pills?: boolean }) {
  if (options.length >= 4 && !pills) {
    const i = options.findIndex((o) => o.value === value)
    return (
      <select className="field" aria-label={label} value={i < 0 ? '' : String(i)} title={options[i]?.title} onChange={(e) => { const o = options[Number(e.target.value)]; if (o) onChange(o.value) }}>
        {i < 0 && <option value="" disabled>{label}</option>}
        {options.map((o, k) => <option key={String(o.value)} value={String(k)} title={o.title}>{o.label}</option>)}
      </select>
    )
  }
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="max-w-[60ch] py-2">
      <p className="text-[15px] font-bold">{title}</p>
      {children && <div className="mt-1 text-sm leading-relaxed text-muted">{children}</div>}
    </div>
  )
}

/** What a printed page says where the screen still waits. */
export const NotOnPaper = () => <p className="hidden text-[13px] text-muted print:block">Not loaded yet when this page was printed. Scroll through the page once, then print it again.</p>

export function Loading({ label = 'Loading' }: { label?: string }) {
  const waking = useWaking()
  return (
    <div className="flex items-start gap-2 text-[13px] leading-relaxed text-muted" role="status">
      <NotOnPaper />
      <span className="spinner mt-1 shrink-0 print:hidden" aria-hidden /><span className="print:hidden">{label}{waking && <span className="block max-w-[60ch]">The analysis server sleeps between visits and needs up to half a minute to wake. After that it answers within seconds.</span>}</span>
    </div>
  )
}

/** True once the caller has been on screen for `ms`, so that a short wait passes without a flicker of text. */
function useLate(ms: number): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setLate(true), ms); return () => window.clearTimeout(t) }, [ms])
  return late
}

/** True when a question has waited for some seconds and the server has not said anything yet in this visit. */
function useWaking(): boolean {
  const asking = useLoadProgress().total > 0, late = useLate(4000)
  return asking && late && !serverAwake()
}

/** `Loading` for the side panels of the globe, where a spinner already turns beside the empty value: words only, and only when the wait lasts. */
export function LateNote() {
  const late = useLate(900)
  return late ? <span role="status">Being worked out for this area.{!serverAwake() && ' The analysis server sleeps between visits and needs up to half a minute to wake.'}</span> : null
}

export function ErrorNote({ msg, retry }: { msg: string; retry?: () => void }) {
  return <div role="alert" className="note-warn max-w-[76ch] px-3 py-2 text-[13px] leading-relaxed">{closed(msg)}{retry && <> <button type="button" className="link text-ink" onClick={retry}>Try again</button></>}</div>
}

export function Warnings({ items }: { items?: string[] }) {
  if (!items || !items.length) return null
  return (
    <ul className="space-y-1">
      {items.map((w, i) => <li key={i} className="note-warn px-2 py-1 text-xs leading-snug">{w}</li>)}
    </ul>
  )
}

export { Icon } from './icons'

export function StatusSwatch({ status, color }: { status: string; color?: string }) {
  const box = 'inline-block h-3 w-3 shrink-0'
  if (status === 'unknown') return <span className={cls(box, 'hatch border border-edge')} aria-hidden />
  if (status === 'zero_reported') return <span className={cls(box, 'border border-edge')} aria-hidden />
  if (status === 'outside_range' || status === 'sensor_unavailable') return <span className={cls(box, 'border border-dashed border-edge')} aria-hidden />
  return <span className={box} style={{ background: color ?? 'var(--c-ink)' }} aria-hidden />
}
