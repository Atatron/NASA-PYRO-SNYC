// What each satellite recorded, and the one number that puts them on a common scale.
import { useMemo } from 'react'
import { Info, LateNote } from '../../components/ui'
import { ORBITS, PLATFORMS, type Platform } from '../../record/orbit'
import { SENSOR_DARK, SENSOR_NAME } from '../../stage/colours'
import { useApp } from '../../state'
import { closed, cls, fmtNum } from '../../util'
import { useHarmonized } from '../columns'
import { BINS } from '../scene'
import { useGlobe } from '../store'

/** Counts inside the area: of the whole window, or up to the clock while it runs. */
export function useCounts(): Record<Platform, number> | null {
  const counts = useGlobe((s) => s.counts), bins = useGlobe((s) => s.bins), upto = useGlobe((s) => (s.minute === null ? null : Math.floor((s.minute / 1440) * BINS)))
  return useMemo(() => {
    if (!counts) return null
    if (upto === null || !bins) return counts.inside
    return Object.fromEntries(PLATFORMS.map((p) => [p, counts.inside[p] - counts.lastDay[p] + (bins[p]?.subarray(0, upto + 1).reduce((a, b) => a + b, 0) ?? 0)])) as Record<Platform, number>
  }, [counts, bins, upto])
}

const range = (r: [string, string] | undefined, date: string) => (!r ? null : date < r[0] ? `starts ${r[0].slice(0, 4)}` : date > r[1] ? `ends ${r[1]}` : null)

export function Satellites() {
  const s = useApp(), counts = useCounts(), whole = useGlobe((x) => x.counts), records = useGlobe((x) => x.manifest?.records)
  const max = Math.max(1, ...PLATFORMS.map((p) => whole?.inside[p] ?? 0))
  const toggle = (p: Platform) => { const next = s.platforms.includes(p) ? s.platforms.filter((x) => x !== p) : [...s.platforms, p]; if (next.length) s.set({ platforms: next }) }
  return (
    <fieldset data-testid="hud-counters">
      <legend className="mb-1 flex w-full items-baseline text-xs text-muted"><span>Fire detections</span><Info>Active-fire pixels inside the area as reported by NASA FIRMS, after the filters. A detection is a pixel that contained fire, not a fire event and not burned area. A satellite with smaller pixels reports more of them for the same fire.</Info></legend>
      {PLATFORMS.map((p) => {
        const on = s.platforms.includes(p), away = range(records?.[p], s.date), n = counts?.[p]
        return (
          <label key={p} className={cls('group relative grid cursor-pointer grid-cols-[14px_1fr_auto] items-center gap-x-2.5 py-1.5 hover:bg-white/5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink max-lg:py-2.5', !on && 'opacity-55')}>
            <input type="checkbox" className="sr-only" checked={on} disabled={on && s.platforms.length === 1} onChange={() => toggle(p)} data-testid={`sat-${p}`} />
            <span aria-hidden className="flex h-3.5 w-3.5 items-center justify-center border" style={{ borderColor: SENSOR_DARK[p], background: on ? SENSOR_DARK[p] : 'transparent' }} />
            <span className="truncate text-[13px]">{SENSOR_NAME[p]} <span className="text-xs text-muted">{ORBITS[p].instrument}</span></span>
            <span className="num text-[13px] font-bold" data-testid={`det-${p}`}>{!on ? 'off' : away ? <span className="text-xs font-normal text-muted">{away}</span> : n === undefined ? '' : fmtNum(n)}</span>
            <span aria-hidden className="col-span-2 col-start-2 mt-1 h-[3px] bg-white/10"><span className="block h-full transition-[width] duration-200" style={{ width: `${on ? ((n ?? 0) / max) * 100 : 0}%`, background: SENSOR_DARK[p] }} /></span>
          </label>
        )
      })}
    </fieldset>
  )
}

const STATUS: Record<string, { text: string; good: boolean }> = {
  passes: { text: 'Validated for this area', good: true },
  not_validated: { text: 'Experimental: fails the validation rules here', good: false },
  insufficient: { text: 'Too little data here to validate', good: false },
}

export function Harmonized() {
  const s = useApp(), filter = useMemo(() => ({ platforms: s.platforms, modisMinConf: s.modisMinConf, viirsConf: s.viirsConf, types: s.types, daynight: s.daynight }), [s.platforms, s.modisMinConf, s.viirsConf, s.types, s.daynight])
  const h = useHarmonized({ date: s.date, mode: s.frameMode, aoi: s.aoi, filter }), st = h.status ? STATUS[h.status] : null
  // the counts above follow the clock, this value cannot: a coefficient holds for a whole day
  const clock = useGlobe((x) => x.minute !== null), reach = s.frameMode > 1 ? `, sum of ${s.frameMode} days` : clock ? ', for the whole day' : ''
  return (
    <div className="border-t border-white/15 pt-2.5" data-testid="harmonized">
      <div className="flex items-baseline gap-2">
        <span aria-hidden className="h-3.5 w-3.5 shrink-0 self-center bg-white" />
        <span className="text-[13px]">Harmonized<Info>Each satellite's count is multiplied by a coefficient that puts it on the scale of MODIS on Aqua, then the satellites with data that day are averaged. It makes years comparable; it does not find fires that no satellite saw. Terra has no eligible fit to Aqua and is not used.</Info></span>
        <span className="num ml-auto text-[19px] font-bold leading-none" data-testid="harmonized-value">{h.loading ? <span className="spinner inline-block" /> : h.value === null ? 'none' : fmtNum(h.value, h.value < 100 ? 1 : 0)}</span>
      </div>
      <p className="mt-1.5 text-xs leading-snug text-muted">{h.error ? `No value: ${closed(h.error)}` : <>On the scale of MODIS on Aqua{reach}. {h.loading && <LateNote />}{st && <span className={st.good ? 'text-ink' : 'text-[#f5cf8b]'}>{st.text}.</span>} {h.source && !h.source.startsWith('this area') && <>Coefficients: {h.source}.</>}</>}</p>
    </div>
  )
}
