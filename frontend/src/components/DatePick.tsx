// A date in the page's own type. The native field lies over it and shows itself while it is typed into.
import { useApp } from '../state'
import { addDays, cls } from '../util'
import { longDate } from '../record/seasons'
import { Icon } from './ui'

/** `after`: both arrows follow the date, so that a date at the start of a headline keeps its left edge. */
export function DatePick({ size = 'text-[21px]', testid = 'date-input', className, after }: { size?: string; testid?: string; className?: string; after?: boolean }) {
  const s = useApp(), lo = s.dataRange?.[0] ?? '2000-11-01', hi = s.dataRange?.[1] ?? '2026-11-14', step = 'step flex h-9 w-8 items-center justify-center hover:bg-hover active:bg-line disabled:opacity-35 max-lg:h-11 max-lg:w-10'
  const back = <button type="button" className={cls(step, !after && '-ml-2')} aria-label="Previous day" disabled={s.date <= lo} onClick={() => s.goTo(addDays(s.date, -1))}><Icon name="prev" className="h-5 w-5" /></button>
  return (
    <span className={cls('inline-flex items-center', className)}>
      {!after && back}
      <span className={cls('relative inline-flex h-9 items-center hover:bg-hover max-lg:h-11', after ? 'mr-1' : 'px-1')}>
        <span className={cls('display num whitespace-nowrap', size)} aria-hidden>{longDate(s.date)}</span>
        <input type="date" className="absolute inset-0 w-full cursor-pointer bg-panel px-1 text-sm opacity-0 focus-visible:opacity-100" aria-label="Date (UTC)" data-testid={testid} value={s.date} min={lo} max={hi}
          onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* the browser opens its own picker or none */ } }} onChange={(e) => e.target.value && s.goTo(e.target.value)} />
      </span>
      {after && back}
      <button type="button" className={step} aria-label="Next day" disabled={s.date >= hi} onClick={() => s.goTo(addDays(s.date, 1))}><Icon name="next" className="h-5 w-5" /></button>
    </span>
  )
}
