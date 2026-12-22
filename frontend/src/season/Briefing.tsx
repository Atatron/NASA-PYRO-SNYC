// One printed page about the season, in English or Indonesian. It repeats the numbers of the page and adds none.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { dayOnCalendar, weekSpan, type Critical } from '../record/rules'
import type { ClimateTable } from '../record/climate'
import { loadClimate } from '../record/client'
import { finding, median } from '../record/seasons'
import type { SeasonOf } from './useSeason'
import { SERIES_IN, WORDS, dateIn, monthIn, monthsShort, number, seasonIn, spanIn, temuan, type Lang } from './briefingText'
import { Race } from './Race'
import { hotWeeks } from './words'

const PRINTING = 'printing-briefing'

export function Briefing({ season, crit, share, area, lang, onClose }: { season: SeasonOf; crit: Critical | null; share: number; area: string; lang: Lang; onClose: () => void }) {
  const t = WORDS[lang], first = useRef<HTMLButtonElement>(null), [climate, setClimate] = useState<ClimateTable | null>(null), base = season.base!, own = base.place?.focus, others = base.place?.others ?? []
  useEffect(() => { loadClimate().then(setClimate, () => { /* the sheet is complete without the ocean lines */ }) }, [])
  useEffect(() => {
    const root = document.getElementById('root'), back = document.activeElement as HTMLElement | null
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }, after = () => document.body.classList.remove(PRINTING)
    root?.setAttribute('inert', '')
    first.current?.focus()
    window.addEventListener('keydown', key)
    window.addEventListener('afterprint', after)
    return () => { root?.removeAttribute('inert'); window.removeEventListener('keydown', key); window.removeEventListener('afterprint', after); after(); back?.focus() }
  }, [onClose])
  const usual = others.length >= 5 ? median(others.map((x) => x.toDate)) : null, until = base.year === base.latest ? base.asOf : null, says = lang === 'id' ? temuan(base.place, until) : finding(base.place, until && dateIn('en', until), 'detections'), season3 = base.usual?.season
  const hot = useMemo(() => (crit ? hotWeeks(crit.weeks) : []), [crit]), months = useMemo(() => monthsShort(lang), [lang])
  const print = () => { document.body.classList.add(PRINTING); window.print() }
  return createPortal(
    <div className="briefing-overlay fixed inset-0 z-[3000] overflow-auto bg-black/70 p-3 md:p-6" role="dialog" aria-modal="true" aria-label={`${t.title}, ${area}`}>
      <div className="no-print mx-auto mb-3 flex max-w-[820px] justify-end gap-2">
        <button ref={first} type="button" className="btn btn-primary" onClick={print}>{t.print}</button>
        <button type="button" className="btn bg-bg" onClick={onClose}>{t.close}</button>
      </div>
      <article className="briefing-sheet mx-auto max-w-[820px] p-6 text-[13px] leading-relaxed md:p-10" lang={lang}>
        <p className="text-[13px]">{t.title}, {area}</p>
        <h1 className="display mt-2 text-[1.75rem] leading-[1.12]">{says ?? `${area}, ${base.year}`}</h1>
        <p className="mt-2 text-muted">{t.counted} {dateIn(lang, base.asOf, true)}. {t.series}: {SERIES_IN[lang][season.series]}.</p>
        <h2 className="mt-5">{t.chart}</h2>
        <Race all={base.all} year={base.year} usualSeason={null} noun={season.noun} months={months} usual={t.usualword} />
        <div className="mt-4 grid gap-x-10 gap-y-1 sm:grid-cols-2">
          <section>
            <h2>{base.year}</h2>
            <Rows rows={[[`${t.total} ${dateIn(lang, base.asOf)}`, number(own?.toDate ?? 0, lang)], ...(usual !== null ? [[t.usual, number(usual, lang)], ...(usual > 0 && own ? [[t.against, `${number(own.toDate / usual, lang, 1)} ${t.times}`]] : [])] : []), ...(own ? [[t.known, String(own.known)]] : [])]} />
            <h2>{t.season}</h2>
            {season3 ? <Rows rows={[[t.tenth, dateIn(lang, dayOnCalendar(season3.onset.median))], [t.half, dateIn(lang, dayOnCalendar(season3.peak.median))], [t.ninetenths, dateIn(lang, dayOnCalendar(season3.end.median))]]} /> : <p>{t.none}</p>}
          </section>
          <section>
            <h2>{t.weeks}</h2>
            {crit && hot.length ? <Rows rows={hot.slice(0, 2).map((i) => [dateIn(lang, weekSpan(i)), `${crit.weeks[i].critical} ${t.of} ${crit.weeks[i].known} ${t.years}`])} /> : <p>{t.none}</p>}
            <h2>{t.periods}</h2>
            {crit?.periods.length ? <Rows rows={crit.periods.slice(0, 3).map((p) => [spanIn(lang, p.start, p.end), `${p.days} ${t.days}, ${number(p.total, lang)}`])} /> : <p>{t.none}</p>}
          </section>
        </div>
        {climate && <><h2>{t.climate}</h2><p>{t.oni}, {seasonIn(lang, climate.latest.oni.season)} {climate.latest.oni.year}: <b>{number(climate.latest.oni.value, lang, 2)} °C</b>. {t.dmi}, {monthIn(lang, climate.latest.dmi.month)} {climate.latest.dmi.year}: <b>{number(climate.latest.dmi.value, lang, 2)} °C</b>.</p></>}
        <h2>{t.readfirst}</h2>
        <p>{t.disclaimer} {t.critical.replace('{p}', String(share))}</p>
        <p className="mt-3 border-t border-line pt-2 text-xs text-muted">{t.sources}</p>
      </article>
    </div>, document.body)
}

const Rows = ({ rows }: { rows: string[][] }) => <table className="w-full"><tbody>{rows.map(([k, v]) => <tr key={k} className="border-b border-line align-top"><th scope="row" className="py-1 pr-3 text-left font-normal text-muted">{k}</th><td className="num whitespace-nowrap py-1 text-right font-bold">{v}</td></tr>)}</tbody></table>
