// The layout of the analysis pages: one question per section, one figure for it, the method folded below.
// Sections are divided by a rule and by space. They have no frames, because the figures need that width.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ErrorNote, Loading, NotOnPaper } from '../components/ui'
import { cls } from '../util'

export function Page({ children, testid }: { children: ReactNode; testid?: string }) {
  return <div className="page-frame mx-auto w-full max-w-[1560px] space-y-14 px-4 pb-20 pt-8 md:px-8 lg:space-y-20 lg:px-12 lg:pt-12" data-testid={testid}>{children}</div>
}

/** The answer of the page, in words, before any figure. */
export function Finding({ children, lead }: { children: ReactNode; lead?: ReactNode }) {
  return (
    <div>
      <h1 className="display max-w-[24ch] text-[clamp(1.75rem,3.4vw,3rem)] sm:max-w-[30ch]">{children}</h1>
      {lead && <p className="mt-4 max-w-[68ch] text-[15px] leading-relaxed text-muted">{lead}</p>}
    </div>
  )
}

export interface SheetProps { title: ReactNode; lead?: ReactNode; actions?: ReactNode; notes?: ReactNode; notesLabel?: string; aside?: ReactNode; id?: string; beside?: boolean; open?: boolean; screenOnly?: boolean; className?: string; children?: ReactNode; testid?: string }

/** `beside`: the text stands left of the figure, for figures that are taller than wide or for tables. `open`: the first section, which belongs to the headline above it. `screenOnly`: of no use on paper. */
export function Sheet({ title, lead, actions, notes, notesLabel = 'How this is worked out', aside, id, beside, open, screenOnly, className, children, testid }: SheetProps) {
  const own = useId(), hid = id ?? own
  const head = (
    <div className={cls(!beside && 'flex flex-wrap items-end justify-between gap-x-8 gap-y-3')}>
      <div className="min-w-0">
        <h2 id={hid} className="sheet-title max-w-[36ch]">{title}</h2>
        {lead && <div className="mt-2 max-w-[68ch] text-sm leading-relaxed text-muted">{lead}</div>}
      </div>
      {actions && <div className={cls('flex flex-wrap items-center gap-2', beside && 'mt-4')}>{actions}</div>}
      {aside && <div className="mt-5">{aside}</div>}
      {beside && notes && <Notes label={notesLabel}>{notes}</Notes>}
    </div>
  )
  return (
    <section aria-labelledby={hid} data-testid={testid} className={cls(open ? '-mt-6 wide:-mt-10' : 'border-t border-line pt-5', beside && 'wide:grid wide:grid-cols-[minmax(15rem,21rem)_minmax(0,1fr)] wide:gap-x-14', screenOnly && 'print:hidden', className)}>
      {head}
      <div className={cls('min-w-0', beside ? 'mt-5 wide:mt-1' : 'mt-6')}>{children}</div>
      {!beside && notes && <Notes label={notesLabel}>{notes}</Notes>}
    </section>
  )
}

export function Notes({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-5 max-w-[76ch] text-[13px] leading-relaxed text-muted">
      <summary className="inline-flex list-none items-center gap-2 py-1 text-ink underline decoration-line underline-offset-4 hover:decoration-ink [&::-webkit-details-marker]:hidden">{label}</summary>
      <div className="mt-2 space-y-2 [&_b]:text-ink">{children}</div>
    </details>
  )
}

/** Waits until the section is about to be read: the analysis server answers one heavy question after the other. */
export function WhenNear({ height, children }: { height: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true) }, { rootMargin: '500px 0px' })
    o.observe(el)
    return () => o.disconnect()
  }, [near])
  return near ? <>{children}</> : <div ref={ref} className="held" style={{ minHeight: height }}><NotOnPaper /></div>
}

/** The three states of every request, with the height reserved so that nothing jumps when the answer arrives. */
export function Answer<T>({ q, height = 240, what, children }: { q: { data: T | null; error: string | null; retry?: () => void }; height?: number; what: string; children: (d: T) => ReactNode }) {
  if (q.error) return <ErrorNote msg={`${what} could not be loaded: ${q.error}`} retry={q.retry} />
  if (!q.data) return <div className="held flex items-start" style={{ minHeight: height }}><Loading label={`Working out ${what.charAt(0).toLowerCase()}${what.slice(1)}`} /></div>
  return <>{children(q.data)}</>
}

/** A named number in running layout: the name small, the value large, one line of context. */
export function Readout({ name, value, children }: { name: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{name}</dt>
      <dd className="display num mt-0.5 text-[1.375rem]">{value}</dd>
      {children && <dd className="mt-1 text-[13px] leading-snug text-muted">{children}</dd>}
    </div>
  )
}
