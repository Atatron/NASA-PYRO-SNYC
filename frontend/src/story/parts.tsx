// Building blocks of the opening: a pinned chapter and the live tables that stand beside the globe.
import { useRef, type ReactNode } from 'react'
import { useCounts } from '../globe/hud/Satellites'
import { Time } from '../globe/hud/Clock'
import { ORBITS, PLATFORMS, type Platform } from '../record/orbit'
import { SENSOR_DARK, SENSOR_NAME } from '../stage/colours'
import { Icon } from '../components/ui'
import { cls, fmtNum } from '../util'
import { CHAPTERS, type ChapterId } from './director'
import type { Facts } from './facts'
import type { RunDay } from './useRunDay'

/** The text stays in place while the page scrolls through the chapter's height, beside the picture or below it.
 *  `--tall` (useWords): what does not fit on the screen; so much scrolls by before the text stands still. */
export function Chapter({ id, children, wide = false }: { id: ChapterId; children: ReactNode; wide?: boolean }) {
  const c = CHAPTERS.find((x) => x.id === id)!
  return (
    <section id={`story-${id}`} data-testid={`story-${id}`} style={{ height: `${c.screens * 100}lvh` }} className="relative">
      <div style={{ top: 'calc(-1 * var(--tall, 0px))' }} className={cls('sticky flex min-h-svh flex-col justify-end px-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))] pt-6 md:px-8 md:pb-10 beside:justify-center beside:px-12 beside:py-8', !wide && 'beside:max-w-[42rem]')}>
        <div className={cls(!wide && 'words max-w-[34rem] beside:max-w-[min(34rem,42vw)]')} data-words={id}>{children}</div>
      </div>
    </section>
  )
}

export const Head = ({ children }: { children: ReactNode }) => <h2 className="display text-[clamp(1.9rem,3.6vw,3.25rem)] short:text-[clamp(1.7rem,2.9vw,2.5rem)]">{children}</h2>
export const Text = ({ children }: { children: ReactNode }) => <p className="font-display lining-nums mt-3 max-w-[52ch] text-[15px] leading-relaxed text-ink/90 beside:mt-5 beside:text-[17px] short:mt-3 short:text-[15px]">{children}</p>
export const Small = ({ children }: { children: ReactNode }) => <p className="mt-3 max-w-[56ch] text-[13px] leading-relaxed text-ink/75 beside:mt-4 short:mt-3">{children}</p>

/** A number set as large as a headline, with what it counts beside or below it. */
export function Figure({ value, children }: { value: string; children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline gap-x-4"><span className="display num text-[clamp(3rem,7.4vw,6.75rem)] leading-[.95]">{value}</span><span className="text-[15px] text-ink/90 beside:text-[17px]">{children}</span></div>
}

/** The five satellites counting while the clock runs. `whole`: their counts of the whole day, for a browser without a globe. */
export function DayTable({ run, whole }: { run: RunDay | null; whole?: Partial<Record<Platform, number>> }) {
  const live = useCounts(), top = useRef(1), counts = live ?? (whole ? Object.fromEntries(PLATFORMS.map((p) => [p, whole[p] ?? 0])) as Record<Platform, number> : null)
  const total = counts ? PLATFORMS.reduce((n, p) => n + counts[p], 0) : 0
  if (counts) top.current = Math.max(top.current, ...PLATFORMS.map((p) => counts[p]))
  return (
    <div className="mt-5 max-w-[24rem] beside:mt-8 short:mt-4">
      <div className="flex items-center gap-4"><Time />{run && <button type="button" className="btn h-10" onClick={run.running ? run.stop : run.start} data-testid="run-day"><Icon name={run.running ? 'pause' : 'play'} />{run.running ? 'Pause' : 'Run the day'}</button>}</div>
      <ul className="mt-3 beside:mt-5 short:mt-3">
        {PLATFORMS.map((p) => (
          <li key={p} className="grid grid-cols-[12px_1fr_auto] items-center gap-x-3 border-t border-white/15 py-1.5 beside:py-2 short:py-1">
            <span aria-hidden className="h-3 w-3" style={{ background: SENSOR_DARK[p] }} />
            <span className="text-sm beside:text-[15px]">{SENSOR_NAME[p]} <span className="text-[13px] text-muted">{ORBITS[p].instrument}</span></span>
            <span className="num text-sm font-bold beside:text-[15px]">{counts ? fmtNum(counts[p]) : ''}</span>
          </li>
        ))}
        <li className="flex items-baseline justify-between border-t border-white/40 pt-2"><span className="text-sm beside:text-[15px]">Together</span><span className="display num text-2xl" data-testid="story-total">{counts ? fmtNum(total) : ''}</span></li>
      </ul>
    </div>
  )
}

/** Counts on their own scale, then the same counts on Aqua's: the bars shrink to the same length. */
export function ScaleTable({ facts, scaled }: { facts: Facts; scaled: boolean }) {
  const c = facts.manifest.daily.indonesia.coefficients, max = Math.max(...PLATFORMS.map((p) => facts.now.by[p] ?? 0))
  const rows = PLATFORMS.map((p) => { const raw = facts.now.by[p] ?? 0, k = p === 'Aqua' ? 1 : c[p] ?? null; return { p, raw, k, value: k === null ? null : raw * k } })
  return (
    <table className="mt-5 w-full max-w-[30rem] text-[13px] beside:mt-8 beside:text-sm short:mt-4">
      <caption className="sr-only">Detections on 7 October 2026 per satellite, coefficient, and product of the two</caption>
      <thead><tr className="text-left text-muted"><th className="pb-1.5 font-normal">Satellite</th><th className="pb-1.5 text-right font-normal">Counted</th><th className="pb-1.5 text-right font-normal">Factor</th><th className="pb-1.5 text-right font-normal">On one scale</th></tr></thead>
      <tbody>
        {rows.map(({ p, raw, k, value }) => (
          <tr key={p} className="border-t border-white/15">
            <th scope="row" className="py-1.5 text-left font-normal beside:py-2 short:py-1"><span className="flex items-center gap-2.5"><span aria-hidden className="h-3 w-3 shrink-0" style={{ background: SENSOR_DARK[p] }} />{SENSOR_NAME[p]}</span>
              <span aria-hidden className="mt-1.5 block h-[3px] origin-left transition-[width] duration-[900ms] ease-out" style={{ width: `${(((scaled ? value ?? 0 : raw) / max) * 100).toFixed(2)}%`, background: SENSOR_DARK[p] }} /></th>
            <td className="num text-right align-top leading-[2.1]">{fmtNum(raw)}</td><td className="num text-right align-top leading-[2.1] text-muted">{k === null ? 'not used' : `× ${k.toFixed(k === 1 ? 0 : 3)}`}</td>
            <td className="num text-right align-top font-bold leading-[2.1]">{value === null ? '' : fmtNum(value)}</td>
          </tr>
        ))}
        <tr className="border-t border-white/40"><th scope="row" colSpan={3} className="py-2 text-left font-normal">Mean of the four</th><td className="display num py-2 text-right text-2xl">{fmtNum(facts.now.fused)}</td></tr>
      </tbody>
    </table>
  )
}
