// Which area and which day the globe shows, in large type, each one a control.
import { useLayoutEffect, useRef } from 'react'
import type { Region } from '../../api'
import { AreaOptions, chooseArea } from '../../components/AreaSelect'
import { Icon, Seg } from '../../components/ui'
import { useApp, type FrameMode } from '../../state'
import { MONTHS, addDays } from '../../util'
import { shortName } from '../area'
import { useGlobe } from '../store'

export const longDate = (d: string): string => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}` }

/** Sets the largest type size at which the text fits its line. A name that would have to be smaller than `smallest` goes on two lines. */
function useFit(text: string, largest: number, smallest: number) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.classList.remove('two-lines')
      el.style.fontSize = `${largest}px`
      const size = Math.floor(largest * Math.min(1, el.clientWidth / el.scrollWidth) * 2) / 2
      el.classList.toggle('two-lines', size < smallest)
      el.style.fontSize = `${size < smallest ? smallest + 3 : size}px`
    }
    fit()
    document.fonts.addEventListener('loadingdone', fit)
    return () => document.fonts.removeEventListener('loadingdone', fit)
  }, [text, largest, smallest])
  return ref
}

export function Place({ regions, title, small = false }: { regions: Region[]; title: string; small?: boolean }) {
  const s = useApp(), shape = useGlobe((x) => x.shape)
  const lo = s.dataRange?.[0] ?? '2000-11-01', hi = s.dataRange?.[1] ?? '2026-11-14'
  const name = shape?.id === s.aoi ? shape.name : shortName(regions.find((r) => r.id === s.aoi)?.name ?? (s.aoi === 'region:indonesia' ? 'Indonesia' : 'Area')), fitted = useFit(name, small ? 26 : 38, 18), day = longDate(s.date), dayFitted = useFit(day, small ? 17 : 21, 14)
  return (
    <div>
      <h1 className="sr-only">{title}</h1>
      <label className="relative -ml-1 inline-flex max-w-[calc(100%+0.25rem)] items-center gap-2 px-1 hover:bg-white/10 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink">
        <span ref={fitted} className="display min-w-0 truncate" aria-hidden>{name}</span>
        <Icon name="down" className="h-5 w-5 shrink-0 opacity-70" />
        <select className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&_*]:bg-panel" aria-label="Area" data-testid="aoi-select" value={s.aoi} onChange={(e) => chooseArea(e.target.value)}><AreaOptions regions={regions} /></select>
      </label>
      <div className="mt-1 flex items-center">
        <button type="button" className="-ml-2 flex h-9 w-8 shrink-0 items-center justify-center hover:bg-white/10 active:bg-white/20 disabled:opacity-35 max-lg:h-11 max-lg:w-10" aria-label="Previous day" disabled={s.date <= lo} onClick={() => s.goTo(addDays(s.date, -1))}><Icon name="prev" className="h-5 w-5" /></button>
        <span className="relative inline-flex h-9 min-w-0 items-center px-1 hover:bg-white/10 max-lg:h-11">
          <span ref={dayFitted} className="display num min-w-0 truncate" aria-hidden>{day}</span>
          {/* the native field lies over the large date and shows itself while it is being typed into */}
          <input type="date" className="absolute inset-0 w-full cursor-pointer bg-panel px-1 text-sm opacity-0 focus-visible:opacity-100" aria-label="Date (UTC)" data-testid="date-input" value={s.date} min={lo} max={hi}
            onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* the browser opens its own picker or none */ } }} onChange={(e) => e.target.value && s.goTo(e.target.value)} />
        </span>
        <button type="button" className="flex h-9 w-8 shrink-0 items-center justify-center hover:bg-white/10 active:bg-white/20 disabled:opacity-35 max-lg:h-11 max-lg:w-10" aria-label="Next day" disabled={s.date >= hi} onClick={() => s.goTo(addDays(s.date, 1))}><Icon name="next" className="h-5 w-5" /></button>
      </div>
    </div>
  )
}

export function WindowSeg() {
  const { frameMode, set } = useApp()
  return <Seg<FrameMode> label="Days shown, ending on the chosen day" value={frameMode} onChange={(v) => set({ frameMode: v })} options={[{ value: 1, label: '1 day' }, { value: 7, label: '7 days' }, { value: 30, label: '30 days' }]} />
}
