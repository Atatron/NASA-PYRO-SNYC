// The result of the test in words. Every sentence takes its numbers from the report, and a failed rule is named, never softened.
import type { FusionReport, FusionValidation } from '../fusion'
import { fmtDate, fmtNum, sentence } from '../util'

const NAMES: Record<string, string> = { Terra: 'Terra', Aqua: 'Aqua', SNPP: 'Suomi NPP', N20: 'NOAA-20', N21: 'NOAA-21' }
export const list = (xs: string[]): string => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
/** "0.96 times"; from ten on without decimals. */
export const times = (r: number): string => `${r < 10 ? r.toFixed(2) : fmtNum(r)} times`

/** The estimate of the other satellites against the count of Aqua, as the end of a sentence about them. */
export function against(ratio: number): string {
  const p = Math.round(ratio * 100)
  if (p === 100) return 'match its count to within 1%'
  return p < 100 ? `recover ${p}% of its count` : p < 200 ? `count ${p - 100}% more than it did` : `count ${ratio.toFixed(1)} times as many`
}

const estimate = (v: FusionValidation) => v.held_out?.fusion_leave_reference_out
/** Years close to Aqua, of the years in which Aqua saw fire at all: without fire there is nothing to divide by. */
export const closeYears = (v: FusionValidation): [number, number] => { const y = (v.rolling_origin?.years ?? []).filter((x) => x.ratio !== null); return [y.filter((x) => x.within_level).length, y.length] }
/** "6 of 14 years come close to Aqua", and the same for none, one and all. */
export function closeTo(close: number, n: number, one: 'year' | 'cell'): string {
  if (n === 1) return `the one tested ${one} ${close ? 'comes close to' : 'is far from'} Aqua`
  if (close === n) return `all ${n} ${one}s come close to Aqua`
  return `${close || 'none'} of ${n} ${one}s ${close < 2 ? 'comes' : 'come'} close to Aqua`
}

/** The failed rule that says most to a reader, in the order in which people ask: the years, the total, the days with many fires. */
export function failure(r: FusionReport): string {
  const v = r.validation, failed = new Set(r.gate.checks.filter((c) => !c.passed).map((c) => c.id)), [close, all] = closeYears(v)
  if (failed.has('roll_years') && all > 0) return `Aqua saw fire in only ${all} of ${v.rolling_origin!.years.length} tested years`
  if (failed.has('roll_share') && all > 0) return `${close > 0 ? 'only ' : ''}${closeTo(close, all, 'year')}`
  const total = estimate(v)?.ratio
  if (failed.has('level') && total != null) return `the others ${against(total).replace('its count', 'Aqua’s count').replace('it did', 'Aqua did')}`
  const high = v.activity?.high.fusion_leave_reference_out
  if (failed.has('high_activity')) return !high || high.ratio === null || high.n < 10 ? 'too few days with many fires to tell' : `on its worst fire days the estimate is ${times(high.ratio)} what Aqua saw`
  const worst = (v.rolling_origin?.years ?? []).filter((y) => y.ratio).sort((a, b) => Math.abs(Math.log(b.ratio!)) - Math.abs(Math.log(a.ratio!)))[0]
  if (failed.has('roll_hard') && worst) return `the estimate for ${worst.year} is ${times(worst.ratio!)} what Aqua saw`
  return failed.has('transitions') ? 'the level jumps when a satellite joins' : 'too few fires to tell'
}

/** `area` as it reads inside a sentence: "this area", "Central Kalimantan". */
export function headline(r: FusionReport, area: string): string {
  const ratio = estimate(r.validation)?.ratio
  if (r.gate.status === 'insufficient' || ratio == null) return sentence(`${area} has too few fires to test the shared scale`)
  return r.gate.status === 'passes' ? `Without Aqua, the newer satellites ${against(ratio)}` : `In ${area} the shared scale fails its test: ${failure(r)}`
}

/** What was done, in one paragraph. Null when nothing could be tested; the reason is then shown instead. */
export function lead(v: FusionValidation): string | null {
  if (!v.held_out_period || !v.held_out_days) return null
  const names = Object.entries(v.train_coefficients ?? {}).filter(([, c]) => c !== null).map(([p]) => NAMES[p])
  return `MODIS on Aqua is the yardstick of the harmonized index. For this test it is taken out for ${fmtNum(v.held_out_days)} days, from ${fmtDate(v.held_out_period[0])} to ${fmtDate(v.held_out_period[1])}, and estimated from ${list(names)}, with ratios fitted on earlier days only.`
}

export function rules(r: FusionReport): { passed: number; all: number; says: string } {
  const all = r.gate.checks.length, passed = r.gate.checks.filter((c) => c.passed).length
  return { passed, all, says: passed === all ? `Passes all ${all} rules of this project.` : `Meets ${passed} of the ${all} rules of this project, so every harmonized value of this area is marked as not validated.` }
}
