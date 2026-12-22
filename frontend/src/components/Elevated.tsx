// Runs of days above a limit that the visitor sets: the rule in the form, the periods as a list.
import type { ReactNode } from 'react'
import type { Elevated as El, Period } from '../api'
import { amount, span } from '../atlas/words'
import { useApp, type ElevatedMode, type Metric } from '../state'
import { METRIC_INFO, SERIES_SHORT, cls, diffDays, fmtNum, plain } from '../util'
import { MetricPick } from './ContextBar'
import { RangePick } from './RangePick'
import { Empty, ErrorNote, Loading } from './ui'

export function selectPeriod(p: Period) {
  const s = useApp.getState(), len = diffDays(p.start, p.end) + 1
  // the map shows a window that ends on the last day of the period
  s.set({ frameMode: len <= 1 ? 1 : len <= 7 ? 7 : 30 })
  s.setDate(p.end)
}

const MODES: Record<ElevatedMode, string> = { range_percentile: 'Percentile of the range', fixed: 'A number of your own', baseline: 'Usual high of the date, from earlier years' }
const Row = ({ name, children }: { name: string; children: ReactNode }) => <label className="flex min-h-10 items-center justify-between gap-3 border-b border-line py-1 text-[13px]"><span className="text-muted">{name}</span>{children}</label>

export function ElevatedSettings() {
  const s = useApp(), num = (v: string, lo: number, hi: number, other: number) => Math.min(hi, Math.max(lo, v === '' || Number.isNaN(Number(v)) ? other : Number(v)))
  return (
    <div className="border-t border-line text-[13px]">
      <div className="flex min-h-10 items-center justify-between gap-3 border-b border-line py-1"><span className="text-muted">Range</span><RangePick /></div>
      <div className="flex min-h-10 items-center justify-between gap-3 border-b border-line py-1"><span className="text-muted">Measure</span><MetricPick /></div>
      <Row name="Limit"><select className="field max-w-[13rem]" value={s.elevatedMode} onChange={(e) => s.set({ elevatedMode: e.target.value as ElevatedMode })}>{(Object.keys(MODES) as ElevatedMode[]).map((m) => <option key={m} value={m}>{MODES[m]}</option>)}</select></Row>
      {s.elevatedMode === 'range_percentile' && <Row name="Percentile"><input type="number" className="field num w-24" min={50} max={99.9} step={1} value={s.percentile} onChange={(e) => s.set({ percentile: num(e.target.value, 50, 99.9, 90) })} /></Row>}
      {s.elevatedMode === 'fixed' && <Row name={`More than, ${METRIC_INFO[s.metric].unit}`}><input type="number" className="field num w-28" min={0} step="any" value={s.threshold ?? ''} placeholder="Number" onChange={(e) => s.set({ threshold: e.target.value === '' ? null : num(e.target.value, 0, 1e9, 0) })} /></Row>}
      {s.elevatedMode === 'baseline' && <><Row name="Days around the date"><input type="number" className="field num w-24" min={3} max={45} value={s.baselineWindow} onChange={(e) => s.set({ baselineWindow: num(e.target.value, 3, 45, 15) })} /></Row><Row name="Earlier years needed"><input type="number" className="field num w-24" min={1} max={30} value={s.baselineMinYears} onChange={(e) => s.set({ baselineMinYears: num(e.target.value, 1, 30, 5) })} /></Row></>}
      <Row name="Days in a row, at least"><input type="number" className="field num w-24" min={1} max={60} value={s.minDays} onChange={(e) => s.set({ minDays: num(e.target.value, 1, 60, 3) })} /></Row>
      <Row name="Ignore days at or below"><input type="number" className="field num w-24" min={0} step="any" value={s.minActivity} onChange={(e) => s.set({ minActivity: num(e.target.value, 0, 1e9, 0) })} /></Row>
    </div>
  )
}

/** The rule in one sentence, for the limit that was really used. */
function ruleSays(limit: El['rule']['threshold'], metric: Metric): string {
  const value = limit.value === undefined ? '' : amount(limit.value, metric)
  if (limit.mode === 'fixed') return `A day counts when it is above ${value}, the number you entered.`
  if (limit.mode === 'range_percentile') return `A day counts when it is above ${value}. ${limit.percentile}% of the days in the chosen range stay below that, so the limit moves with the range.`
  return `A day counts when it is above the level that ${limit.config?.upper_percentile ?? 95}% of the days around its date stayed below in earlier years.`
}

/** The days of a period as bars, with its limit as a line. */
function Strip({ values, limits }: { values: number[]; limits: number[] }) {
  const w = Math.min(9, 150 / values.length), h = 30, top = Math.max(...values, ...limits, 1e-9), steady = limits.every((v) => v === limits[0])
  return <svg width={w * values.length} height={h} aria-hidden className="shrink-0">{values.map((v, i) => <rect key={i} x={i * w} y={h - (v / top) * h} width={Math.max(1, w - 1)} height={(v / top) * h} fill="var(--c-flag)" />)}{steady && <line x1={0} x2={w * values.length} y1={h - (limits[0] / top) * h} y2={h - (limits[0] / top) * h} stroke="var(--c-ink)" strokeDasharray="2 2" />}</svg>
}

export function ElevatedList({ q }: { q: { data: El | null; loading: boolean; error: string | null } }) {
  const s = useApp()
  if (q.error) return <ErrorNote msg={q.error} />
  if (!q.data && !q.loading) return <Empty title="No sensor to look at">The chosen series is not among the chosen satellites. Choose another series at the top.</Empty>
  if (!q.data) return <Loading label="Looking for periods above the limit" />
  const d = q.data
  return (
    <div data-testid="elevated-list">
      <p className="mb-3 text-[13px] leading-relaxed text-muted">{d.unavailable ? null : <>{ruleSays(d.rule.threshold, s.metric)} {d.rule.min_consecutive_days === 1 ? 'Every such day is listed.' : `${d.rule.min_consecutive_days} such days in a row make a period.`}</>}</p>
      {d.unavailable ? <Empty title="This limit cannot be worked out here">{plain(d.unavailable)}</Empty>
        : d.periods.length === 0 ? <Empty title="No period is above this limit">Lower the limit, ask for fewer days in a row, or choose a longer range. Series: {SERIES_SHORT[s.series]}.</Empty>
          : (
            <ol className="border-b border-line">
              {d.periods.map((p) => {
                const on = s.date >= p.start && s.date <= p.end
                return (
                  <li key={p.start} className="border-t border-line">
                    <button type="button" className={cls('flex w-full items-center justify-between gap-4 py-2 text-left hover:bg-hover', on && 'bg-soft')} aria-pressed={on} onClick={() => selectPeriod(p)} aria-label={`${span(p.start, p.end)}, ${p.duration_days} days above the limit. Go to its last day`}>
                      <span className="min-w-0"><span className="block text-sm font-bold">{span(p.start, p.end)}</span><span className="num block text-[13px] text-muted">{p.duration_days} days, highest {amount(p.peak, s.metric)} on {span(p.peak_date, p.peak_date).replace(/ \d{4}$/, '')}, {fmtNum(p.total)} in all</span>
                        {p.coverage_notes.map((n) => <span key={n} className="mt-0.5 block text-[13px] text-[var(--c-warn-ink)]">{plain(n)}</span>)}</span>
                      <Strip values={p.values} limits={p.thresholds} />
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
    </div>
  )
}
