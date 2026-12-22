// Plays the day: a satellite clock in UTC with the local time below it.
import { useEffect, useRef } from 'react'
import { Icon } from '../../components/ui'
import type { Stage } from '../../stage/engine'
import { useApp } from '../../state'
import { cls } from '../../util'
import { showMinute, togglePlay } from '../actions'
import { useGlobe } from '../store'
import { clock, localClock, zoneOf, type Zone } from '../time'

/** Jakarta time for the whole country, otherwise the zone of the area's middle. */
export function useZone(): Zone {
  const shape = useGlobe((s) => s.shape), aoi = useApp((s) => s.aoi)
  if (!shape || aoi === 'region:indonesia' || aoi === 'none') return 'WIB'
  return zoneOf(aoi.startsWith('region:') ? aoi.slice(7) : null, (shape.bbox[0] + shape.bbox[2]) / 2)
}

export function PlayDay({ stage, compact = false }: { stage: Stage | null; compact?: boolean }) {
  const playing = useGlobe((s) => s.playing), whole = useGlobe((s) => s.minute === null), some = useGlobe((s) => Object.values(s.passes).some((p) => p && p.length > 0))
  return (
    <div className={cls('flex items-center gap-3', compact && 'gap-2.5')}>
      <button type="button" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ink text-bg transition-transform hover:scale-[1.04] active:scale-95 disabled:opacity-40 max-lg:h-12 max-lg:w-12" disabled={!stage || !some} data-testid="play-day"
        aria-label={playing ? 'Pause the day' : 'Play the day: satellites pass over and the fires they saw light up'} title={playing ? 'Pause' : 'Play the day'} onClick={() => stage && togglePlay(stage)}><Icon name={playing ? 'pause' : 'play'} className={cls('h-6 w-6', !playing && 'translate-x-0.5')} /></button>
      <div className="min-w-[8.25rem]"><Time />
        <button type="button" className={cls('link -my-1 py-1 text-xs text-muted hover:text-ink', whole && 'invisible')} onClick={() => stage && showMinute(stage, null)} data-testid="whole-day">Show the whole day</button>
      </div>
    </div>
  )
}

export function Time() {
  const utc = useRef<HTMLSpanElement>(null), local = useRef<HTMLSpanElement>(null), zone = useZone()
  useEffect(() => {
    const put = (m: number | null) => {
      if (!utc.current || !local.current) return
      const l = m === null ? null : localClock(Math.min(m, 1439.4), zone)
      utc.current.textContent = m === null ? 'Whole day' : `${clock(Math.min(m, 1439.4))} UTC`
      local.current.textContent = l ? `${l.time} ${zone}${l.nextDay ? ', next day' : ''}` : '00:00 to 24:00 UTC'
    }
    put(useGlobe.getState().minute)
    return useGlobe.subscribe((s) => put(s.minute))
  }, [zone])
  return <div className="num leading-tight" data-testid="clock"><span ref={utc} className="display block text-[19px]" /><span ref={local} className="mt-0.5 block text-xs text-muted" /></div>
}
