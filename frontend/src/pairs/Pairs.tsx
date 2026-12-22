// Two satellites compared fire by fire. The result explains why the shared scale is built on whole days.
import { useState } from 'react'
import { Sheet, WhenNear } from '../atlas/Sheet'
import { ErrorNote } from '../components/ui'
import type { PairTest } from '../fusion'
import { RatioScale } from '../harmony/RatioScale'
import { Rules } from '../harmony/Rules'
import { times } from '../harmony/verdict'
import { cls, fmtDate, fmtNum, plain } from '../util'
import { Curve } from './Curve'
import { DayMap } from './DayMap'
import { ErrorMap } from './ErrorMap'
import { Apart, Matched } from './Matched'
import { Settings } from './Settings'
import { usePair, type PairAnswer } from './usePair'
import { MODIS, VIIRS, dayRows, daysFinding, daysLead, equationFinding, matchedFinding, misses, nameOf } from './words'

export function Pairs({ area }: { area: string }) {
  const p = usePair()
  return (
    <>
      <Sheet testid="pairs" title={p.data ? matchedFinding(p.data.run) : 'Two satellites, compared fire by fire'}
        lead="An event is everything one satellite reports in one cell during one pass. FIRMS lists only what was detected, so for most events nobody can tell whether the other satellite looked and saw nothing, or did not look."
        notes={p.data && <><p>{plain(p.data.run.stage2.matching_rule)}</p><p>{plain(p.data.run.stage2.coverage_verification.note)}</p></>}>
        <Settings p={p} area={area} />
        {p.error && <div className="mt-5"><ErrorNote msg={`The comparison could not be finished: ${p.error}. A smaller area or fewer days need less time.`} /></div>}
        {p.data && <Events d={p.data} />}
      </Sheet>
      {p.data && <Results p={p} d={p.data} />}
    </>
  )
}

function names(d: PairTest): { modis: string; viirs: string } {
  const s = d.run.stage2
  return { modis: `MODIS on ${nameOf(MODIS, s.modis_platforms.join(','))}`, viirs: `VIIRS on ${nameOf(VIIRS, s.viirs_series)}` }
}

function Events({ d }: { d: PairTest }) {
  const s = d.run.stage2, missing = s.platforms_missing
  return (
    <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0"><Matched s={s} {...names(d)} />{missing.length > 0 && <p className="mt-3 text-sm text-[var(--c-warn-ink)]">No detection of {missing.join(', ')} in these days.</p>}</div>
      <Apart s={s} />
    </div>
  )
}

function Results({ p, d }: { p: PairAnswer; d: PairTest }) {
  const r = d.run, s = r.stage3, all = misses(r), most = Math.max(...all.map((m) => m.err.mae), 0), e = d.daily.quantities.detections, big = s.bins?.[s.bins.length - 1], unit = r.config.metric === 'frp_sum' ? 'fire power (MW)' : 'detections', rows = dayRows(e), events = e.held_out?.event_loglog_all_viirs?.ratio, v = r.validity
  const [oneDay, setOneDay] = useState(false)
  return (
    <>
      <Sheet beside testid="equation" title={equationFinding(r)}
        lead={s.status === 'ok' && s.fit && s.split ? <>Fitted on {fmtNum(s.split.n_train)} pairs, tested on the {fmtNum(s.split.n_test)} from {fmtDate(s.split.test_starts)} on. {big && <>Large fires come out too small: from {big.V_range.replace(/\D/g, '')} VIIRS {unit === 'detections' ? 'detections' : 'MW'} on, MODIS counts {big.mean_M.toFixed(1)} on average and the equation {big.mean_M_hat.toFixed(1)}.</>}</> : plain(s.reason ?? '')}
        notes={s.fit && <><p>{plain(s.equation)}, with α = {s.fit.alpha.toFixed(3)} and β = {s.fit.beta.toFixed(3)} (95% interval {s.fit.ci95_beta.map((x) => x.toFixed(3)).join(' to ')}), R² = {s.fit.r2_log?.toFixed(2) ?? 'n/a'}. {plain(s.estimator)}. {plain(s.split?.rule ?? '')}</p><p>Dots are pairs, larger where several coincide. The line is the equation, the rings are the means of what MODIS counted.</p>{r.interpretation.map((t) => <p key={t}>{plain(t)}</p>)}</>}>
        {s.status === 'ok' && (
          <div className="space-y-8">
            <Curve s={s} unit={unit} />
            <div data-testid="misses">
              <p className="mb-2 text-sm text-muted">Mean miss per pair, {unit}</p>
              {all.map((m) => <div key={m.name} className="grid grid-cols-[11rem_minmax(0,1fr)] items-center gap-x-4 border-t border-line py-2 text-sm max-sm:grid-cols-[8.5rem_minmax(0,1fr)]"><span className={cls(m.own && 'font-bold')}>{m.name}</span><span className="flex items-center gap-3"><span aria-hidden className={cls('h-3.5', m.own ? 'bg-ink' : 'bg-edge')} style={{ width: `${(m.err.mae / most) * 82}%` }} /><b className="num">{m.err.mae.toFixed(2)}</b></span></div>)}
            </div>
          </div>
        )}
      </Sheet>

      <Sheet testid="pair-days" title={daysFinding(e)} lead={<>{daysLead(e)} {events != null && `The equation for single fires, summed over a day, gives ${times(events)} the total.`}</>}
        notes={<><p>{plain(d.daily.equation)}. {plain(d.daily.split_rule)}</p>{d.daily.limitations.map((t) => <p key={t}>{plain(t)}</p>)}</>}>
        {rows.length > 0 && <RatioScale rows={rows} of="MODIS" />}
      </Sheet>

      {d.errors && s.status === 'ok' && (
        <Sheet testid="error-cells" title="How far the equation misses, place by place" lead={<>Mean miss on pairs that were not used for the fit, in cells of {d.errors.error_grid_deg}° with at least {d.errors.min_n} of them.{d.errors.summary && ` In ${fmtNum(d.errors.summary.validated_cells_worse_than_unadjusted)} of ${fmtNum(d.errors.summary.cells_validated)} cells it is worse than the VIIRS count as it is.`}</>}>
          <WhenNear height={420}><ErrorMap e={d.errors} /></WhenNear>
        </Sheet>
      )}

      <Sheet beside testid="pair-rules" title={v.status === 'passes' ? `All ${v.checks.length} rules of this comparison are met` : `${v.checks.filter((c) => !c.passed).length} of ${v.checks.length} rules are not met`}
        lead="These are rules of this project for the equation. Passing them does not make the two sensors equal, and nothing here is an official validation." notes={<p>{plain(v.scope)}</p>}>
        <Rules checks={v.checks} testid="pair-checks" />
      </Sheet>

      {p.query && p.days && (
        <Sheet testid="single-days" title="One day on the map" lead="What each sensor counted in every cell, and where the two met." actions={!oneDay && <button type="button" className="btn" data-testid="show-day" onClick={() => setOneDay(true)}>Show a day</button>}>
          {oneDay && <DayMap query={p.query} days={p.days} />}
        </Sheet>
      )}
    </>
  )
}
