// The opening: nine chapters over the live globe. The page scrolls normally; the stage follows (see useDirector).
import { useEffect, useRef, useState } from 'react'
import { Flame } from '../components/Header'
import { PageLink } from '../components/PageLink'
import { RecordMatrix } from '../components/RecordMatrix'
import { Seg } from '../components/ui'
import type { Scene } from '../globe/scene'
import { longDate } from '../globe/hud/Place'
import type { Stage } from '../stage/engine'
import { atDay, useApp } from '../state'
import { useView } from '../workspace'
import { cls, fmtDate, fmtNum } from '../util'
import { STORY_DATE } from './director'
import { useFacts, type Facts } from './facts'
import { Chapter, DayTable, Figure, Head, ScaleTable, Small, Text } from './parts'
import { useDirector } from './useDirector'
import { useRunDay } from './useRunDay'

const GLOBE = { page: 'explore', surface: 'globe', camera: '', minute: null } as const
const onGlobe = (date: string) => ({ ...GLOBE, ...atDay(useApp.getState(), date), aoi: 'region:indonesia', frameMode: 1 as const })

export function Story({ stage, onScene }: { stage: Stage | null; onScene: (s: Scene) => void }) {
  const page = useRef<HTMLElement>(null), [still, setStill] = useState(false), { facts, error } = useFacts()
  const chapter = useDirector(stage, page, still, onScene)
  const run = useRunDay(stage), noGlobe = useView((s) => s.noGlobe !== null)
  return (
    <>
      <div aria-hidden className={cls('pointer-events-none fixed inset-0 z-[5] hidden bg-gradient-to-r from-[rgba(5,7,10,.93)] via-[rgba(5,7,10,.76)] via-35% to-transparent to-65% transition-opacity duration-500 beside:block', chapter === 'title' || chapter === 'years' ? 'opacity-0' : chapter === 'open' ? 'opacity-100 xl:opacity-0' : 'opacity-100')} />
      <div aria-hidden className={cls('pointer-events-none fixed inset-0 z-[5] bg-[rgba(5,7,10,.86)] transition-opacity duration-500', chapter === 'years' ? 'opacity-100' : 'opacity-0')} />
      <main id="main" ref={page} className="relative z-10 overflow-x-clip text-ink" data-testid="story">
        <Title watch={noGlobe ? null : run.start} still={still} setStill={setStill} calm={stage?.calm ?? true} />
        <Chapter id="day">
          <Head>One day, five satellites</Head>
          <Text>Terra, Aqua, Suomi NPP, NOAA-20 and NOAA-21 circle the Earth from pole to pole. Each time one of them crosses the islands, it leaves behind the fires it recorded.</Text>
          <DayTable run={stage?.calm || noGlobe ? null : run} whole={noGlobe ? facts?.now.by : undefined} />
        </Chapter>
        <Chapter id="count">{facts ? <Count facts={facts} /> : <Waiting error={error} />}</Chapter>
        <Chapter id="modis">
          <Head>In 2002, two satellites looked down</Head>
          <Text>Terra and Aqua carry MODIS. {noGlobe ? 'One of its detections covers about 1 km on the ground.' : 'Each outline is one detection at its true size on the ground, about 1 km across.'}{facts && <> With those two satellites, {noGlobe ? 'a' : 'this'} fire in South Sumatra on 7 October counts as <b className="num">{fmtNum(facts.place.modis)} detections</b>.</>}</Text>
        </Chapter>
        <Chapter id="viirs">
          <Head>In 2026, five did</Head>
          <Text>The other three carry VIIRS, which sees pixels of 375 m.{facts && <> The same fire on the same day now counts as <b className="num">{fmtNum(facts.place.modis + facts.place.viirs)} detections</b>.</>} More satellites and finer pixels raise the number. The fire is the same.</Text>
        </Chapter>
        <Chapter id="scale">{facts ? <Scale facts={facts} scaled={chapter === 'scale'} /> : <Waiting error={error} />}</Chapter>
        <Chapter id="years" wide>{facts ? <Years facts={facts} /> : <Waiting error={error} />}</Chapter>
        <Chapter id="terra">
          <Head>Terra has stopped looking</Head>
          <Text>It watched these islands since 2000, the only one of the five to pass in the morning. Its observations ended on 1 December 2026. NASA projects the same for Aqua in 2027.</Text>
          <Text>Then VIIRS counts alone. Whether a new day is a bad one can only be said by someone who knows what one of its detections is worth.</Text>
        </Chapter>
        <Closing facts={facts} noGlobe={noGlobe} />
      </main>
    </>
  )
}

/** The words before the first scroll. index.html holds a copy, so that they stand there before the program has loaded; a test compares the two.
 *  `watch`: runs the day; null in a browser that cannot draw the globe. */
export function Title({ watch, still, setStill, calm }: { watch: (() => void) | null; still: boolean; setStill: (v: boolean) => void; calm: boolean }) {
  return (
    <section data-testid="story-title" className="relative" style={{ minHeight: '115lvh' }}>
      <div aria-hidden className="absolute inset-x-0 top-0 hidden h-svh bg-gradient-to-l from-[rgba(5,7,10,.88)] via-[rgba(5,7,10,.66)] via-45% to-transparent to-80% beside:max-lg:block" />
      <div className="relative flex min-h-svh flex-col justify-between gap-6 px-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))] pt-[4.75rem] md:px-8 md:pb-10 beside:px-12 beside:pt-[6.25rem] short:pt-16">
        <h1 className="display max-w-[14ch] text-[clamp(2.35rem,5.1vw,5rem)] md:max-w-[20ch]">Indonesia’s fires, as five satellites saw them</h1>
        <div className="words over max-w-[25rem] beside:self-end">
          <p className="font-display lining-nums text-[15px] leading-relaxed text-ink/95 beside:text-[17px]">PyroSync puts 26 years of NASA fire detections on one globe and one scale, so a day in 2002 can be compared with a day in 2026.</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <PageLink to={GLOBE} className="btn btn-primary h-12 px-4 text-sm sm:px-5 sm:text-[15px]" data-testid="open-globe">{watch ? 'Open the globe' : 'Open the map'}</PageLink>
            {watch && <button type="button" className="btn h-12 bg-[rgba(5,7,10,.5)] px-4 text-sm sm:px-5 sm:text-[15px]" onClick={watch} data-testid="watch-day">Watch 7 October 2026</button>}
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-ink/75">Seen from above Sumatra at sunrise, 21:07 UTC on 7 October 2026. Orange points are fire detections, white ones are city lights.
            {!watch && ' This browser cannot turn the globe, so the picture stands still.'}
            {watch && !calm && <> <button type="button" className="link" aria-pressed={still} onClick={() => setStill(!still)} data-testid="still">{still ? 'Let the view drift' : 'Hold the view still'}</button></>}</p>
        </div>
      </div>
    </section>
  )
}

function Waiting({ error }: { error: boolean }) {
  return error ? <Text>The packed record could not be loaded, so the numbers of this part are missing. Reload the page to try again.</Text>
    : <p role="status" className="flex items-center gap-2 text-sm text-muted"><span className="spinner" aria-hidden />Loading the record</p>
}

function Count({ facts: { now, old } }: { facts: Facts }) {
  return (
    <>
      <h2 className="sr-only">Two days, two counts</h2>
      <Figure value={fmtNum(now.raw)}>detections on {longDate(now.date)}</Figure>
      <div className="mt-6 beside:mt-9"><Figure value={fmtNum(old.raw)}>on {longDate(old.date)}, the highest count of the years before VIIRS</Figure></div>
      <Text>Did Indonesia burn {fmtNum(now.raw / old.raw, 1)} times as much?</Text>
    </>
  )
}

function Scale({ facts, scaled }: { facts: Facts; scaled: boolean }) {
  return (
    <>
      <Head>No. On one scale, the old day was worse.</Head>
      <Text>PyroSync gives each VIIRS satellite one factor, fitted on the days it shared with Aqua. After that the counts of 7 October nearly agree, and they can be set beside 2002: <b className="num">{fmtNum(facts.now.fused)}</b> against <b className="num">{fmtNum(facts.old.fused)}</b>.</Text>
      <ScaleTable facts={facts} scaled={scaled} />
      <Small>Tested on days the fit never saw, the total came to 0.96 of what Aqua counted. The factors hold for Indonesia as a whole. Kalimantan and Sumatra alone fail the same test, and every page says so. Terra has no usable fit to Aqua.</Small>
    </>
  )
}

function Years({ facts }: { facts: Facts }) {
  const row = useMatrixRow(), [one, setOne] = useState(false), [day, setDay] = useState<{ date: string; value: number; x: number; y: number } | null>(null)
  return (
    <div className="mx-auto max-w-[90rem]">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <div><Head>{one ? '2026 falls behind 2015 and 2006' : 'Counted raw, 2026 is the worst year by far'}</Head>
          <p className="font-display lining-nums mt-2 max-w-[70ch] text-[15px] leading-relaxed text-ink/90 beside:mt-3">{one ? 'Every day since November 2000 on the scale of MODIS on Aqua. The bright seasons are now years with fire. The index starts with Aqua in July 2002, and 2026 ends on 14 November.'
            : 'Every day since November 2000, all satellites added up. The picture brightens each time a VIIRS satellite joins: 2012, 2018 and 2023.'}</p></div>
        <Seg label="Scale of the picture" value={one ? 1 : 0} onChange={(v) => setOne(v === 1)} options={[{ value: 0, label: 'As counted' }, { value: 1, label: 'On one scale' }]} />
      </div>
      <div className="mt-4 beside:mt-6"><RecordMatrix dark start={facts.manifest.start} values={one ? facts.fused : facts.counted} rowHeight={row} selected={STORY_DATE} onHover={setDay} onPick={(d) => useApp.getState().set(onGlobe(d))} label={one ? 'Harmonized fire index of Indonesia per day' : 'Fire detections in Indonesia per day, all satellites'} /></div>
      <p className="num mt-2 h-5 text-[13px] text-muted">{day ? <><b className="text-ink">{fmtDate(day.date)}</b> {Number.isNaN(day.value) ? 'unknown' : `${fmtNum(day.value)} ${one ? 'on one scale' : 'detections'}`}</> : 'Select a day to open it. Dotted: no data.'}</p>
    </div>
  )
}
/** 27 years have to fit between the headline and the bottom of the screen. */
const matrixRow = () => Math.max(9, Math.min(19, Math.floor((window.innerHeight - (window.innerWidth < 1024 ? 400 : 330)) / 27)))
function useMatrixRow(): number {
  const [row, setRow] = useState(matrixRow)
  useEffect(() => { const read = () => setRow(matrixRow()); window.addEventListener('resize', read); return () => window.removeEventListener('resize', read) }, [])
  return row
}

const DAYS = ['2002-08-19', '2006-10-01', '2015-09-08', '2026-10-07', '2026-10-22']
function Closing({ facts, noGlobe }: { facts: Facts | null; noGlobe: boolean }) {
  return (
    <section data-testid="story-open" className="relative px-4 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:px-8 md:pb-10 beside:grid beside:min-h-lvh beside:grid-rows-[1fr_auto] beside:px-12 beside:pb-8 beside:pt-8">
      <div className="beside:max-w-[min(30rem,42vw)] beside:self-center">
        <div className="flex min-h-svh flex-col justify-end pb-8 beside:min-h-0">
          <div className="words" data-words="open">
            <h2 className="display max-w-[11ch] text-[clamp(2.2rem,4.4vw,4rem)] short:text-[clamp(1.9rem,3.6vw,3rem)]">{facts ? fmtNum(facts.days) : 'All'} days are in here</h2>
            <Text>{noGlobe ? 'Pick any day since 1 November 2000 and click a fire to read its record.' : 'Turn the globe, run any day since 1 November 2000, and click a fire to read its record.'}</Text>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <PageLink to={GLOBE} className="btn btn-primary h-12 px-5 text-[15px]">{noGlobe ? 'Open the map' : 'Open the globe'}</PageLink>
              <PageLink to={{ page: 'harmonization' }} className="btn h-12 bg-[rgba(5,7,10,.5)] px-5 text-[15px]">See how the scale was tested</PageLink>
            </div>
          </div>
        </div>
        {facts && <div className="words"><Days facts={facts} /></div>}
      </div>
      <div className="words"><Credits /></div>
    </section>
  )
}

function Days({ facts }: { facts: Facts }) {
  return (
    <table className="w-full border-separate border-spacing-0 text-[13px] beside:text-sm">
      <caption className="sr-only">Days to start with</caption>
      <thead><tr className="text-left text-muted"><th className="py-2 font-normal">Start with</th><th className="px-3 py-2 text-right font-normal">Counted</th><th className="py-2 text-right font-normal">On one scale</th></tr></thead>
      <tbody>{DAYS.map((d) => { const f = facts.day(d); return (
        <tr key={d} className="group relative hover:bg-white/10 [&>*]:border-t [&>*]:border-white/20">
          <th scope="row" className="text-left font-normal"><PageLink to={onGlobe(d)} className="display inline-flex min-h-11 items-center text-left text-[15px] after:absolute after:inset-0 beside:text-[17px]">{longDate(d)}</PageLink></th>
          <td className="num px-3 text-right">{fmtNum(f.raw)}</td><td className="num text-right font-bold">{fmtNum(f.fused)}</td>
        </tr>) })}</tbody>
    </table>
  )
}

function Credits() {
  return (
    <footer className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-white/20 pt-4 text-xs leading-relaxed text-ink/75">
      <span className="flex items-center gap-1.5"><Flame className="h-4 w-4" />Independent prototype made for the NASA Space Apps Challenge. Not an official NASA application.</span>
      <span>Detections: NASA FIRMS. Imagery: NASA GIBS and Black Marble. Spacecraft: NASA 3D Resources. Stars: Yale Bright Star Catalogue.</span>
      <a className="link tap" href="https://github.com/Atatron/NASA-PYRO-SNYC">Source code on GitHub</a>
    </footer>
  )
}
