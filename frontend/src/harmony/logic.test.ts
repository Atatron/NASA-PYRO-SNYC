import { describe, expect, it } from 'vitest'
import type { FusionReport, FusionValidation, LeftOut } from '../fusion'
import { testedDays, testedSpans } from './leftOut'
import { place, ratioRows, swarm, within } from './ratios'
import { spell } from './Rules'
import { against, closeTo, closeYears, failure, headline, lead, rules } from './verdict'

const metric = (ratio: number | null, n = 100) => ({ n, ratio, mae: 1, rmse: 1, mbe: 0, sum_pred: 1, sum_obs: 1 })
const year = (y: number, ratio: number) => ({ year: y, contributors: ['SNPP'], test_days: 360, ratio, mae: 1, constant_mae: 2, sum_aqua: 100, sum_estimate: 100 * ratio, within_level: ratio >= 0.8 && ratio <= 1.25 })
const validation = (total: number, years: number[], high = 1): FusionValidation => ({
  status: 'ok', design: '', held_out_days: 1737, held_out_period: ['2022-01-08', '2026-11-14'], train_coefficients: { SNPP: 0.13, N20: 0.13, N21: null },
  held_out: { fusion_leave_reference_out: metric(total, 1737) }, activity: { threshold: 351, high: { fusion_leave_reference_out: metric(high, 112) } },
  rolling_origin: { years: years.map((r, i) => year(2013 + i, r)), rule: '' },
})
const report = (v: FusionValidation, status: string, failed: string[] = []) => ({
  validation: v, gate: { version: '', label: '', status, checks: ['level', 'roll_share', 'roll_hard', 'high_activity', 'transitions'].map((id) => ({ id, label: id, passed: !failed.includes(id), value: '', rule: '' })) },
}) as unknown as FusionReport

describe('the result in words', () => {
  it('says how much of the count of Aqua the others find', () => {
    expect(against(0.963)).toBe('recover 96% of its count')
    expect(against(1.004)).toBe('match its count to within 1%')
    expect(against(1.09)).toBe('count 9% more than it did')
    expect(against(2.31)).toBe('count 2.3 times as many')
    expect(headline(report(validation(0.963, [1, 1]), 'passes'), 'Indonesia')).toBe('Without Aqua, the newer satellites recover 96% of its count')
  })
  it('names the failed rule that matters most', () => {
    expect(headline(report(validation(1.09, [1, 0.5, 0.5]), 'not_validated', ['roll_share', 'roll_hard']), 'Central Kalimantan')).toBe('In Central Kalimantan the shared scale fails its test: only 1 of 3 years comes close to Aqua')
    expect(headline(report(validation(1.09, [1, 0.5, 0.5]), 'not_validated', ['roll_share']), 'this area')).toMatch(/^In this area the shared scale/)
    expect(failure(report(validation(1, [0.5, 0.5]), 'not_validated', ['roll_share']))).toBe('none of 2 years comes close to Aqua')
    expect(failure(report(validation(1, [1, 1, 0.5]), 'not_validated', ['roll_share']))).toBe('only 2 of 3 years come close to Aqua')
    expect(failure(report(validation(0.72, [1]), 'not_validated', ['level', 'high_activity']))).toBe("the others recover 72% of Aqua's count")
    expect(failure(report(validation(1, [1], 0.45), 'not_validated', ['high_activity']))).toBe('on its worst fire days the estimate is 0.45 times what Aqua saw')
    expect(failure(report(validation(1, [1, 0.53]), 'not_validated', ['roll_hard']))).toBe('the estimate for 2014 is 0.53 times what Aqua saw')
    expect(failure(report(validation(1, [1]), 'not_validated', ['transitions']))).toBe('the level jumps when a satellite joins')
  })
  it('counts only years in which Aqua saw fire', () => {
    const v = validation(0.5, [1, 0]), years = v.rolling_origin!.years
    const quiet = { ...v, rolling_origin: { ...v.rolling_origin!, years: [{ ...years[0], within_level: false }, ...years.slice(1).map((y) => ({ ...y, ratio: null, within_level: false }))] } } as FusionValidation
    expect(closeYears(quiet)).toEqual([0, 1])
    const r = report(quiet, 'not_validated', ['roll_share'])
    expect(failure({ ...r, gate: { ...r.gate, checks: [...r.gate.checks, { ...r.gate.checks[0], id: 'roll_years', passed: false }] } })).toBe('Aqua saw fire in only 1 of 2 tested years')
  })
  it('says how many come close, also none, one and all', () => {
    expect(closeTo(14, 14, 'year')).toBe('all 14 years come close to Aqua')
    expect(closeTo(6, 14, 'year')).toBe('6 of 14 years come close to Aqua')
    expect(closeTo(1, 14, 'cell')).toBe('1 of 14 cells comes close to Aqua')
    expect(closeTo(0, 3, 'cell')).toBe('none of 3 cells comes close to Aqua')
    expect([closeTo(1, 1, 'cell'), closeTo(0, 1, 'year')]).toEqual(['the one tested cell comes close to Aqua', 'the one tested year is far from Aqua'])
  })
  it('spells one year in the singular', () => {
    expect(spell('1 years')).toBe('1 year')
    expect(spell('0 of 1 years within 0.80–1.25×')).toMatch(/^0 of 1 year within/)
    expect(spell('11 years; 803 days')).toBe('11 years; 803 days')
  })
  it('does not pretend to a result without a test', () => {
    const none = { status: 'insufficient', design: '', reason: 'Too few days' } as FusionValidation
    expect(headline(report(none, 'insufficient'), 'this area')).toBe('This area has too few fires to test the shared scale')
    expect(lead(none)).toBeNull()
  })
  it('tells what was done and how many rules hold', () => {
    expect(lead(validation(1, [1]))).toContain('taken out for 1,737 days, from 8 Jan 2022 to 14 Nov 2026, and estimated from Suomi NPP and NOAA-20')
    expect(rules(report(validation(1, [1]), 'passes')).says).toBe('Passes all 5 rules of this project.')
    expect(rules(report(validation(1, [1]), 'not_validated', ['level'])).says).toContain('Meets 4 of the 5 rules')
  })
})

describe('spans and days of the test', () => {
  // from 30 December 2015: two days, then 1 January 2016 without a test, then daily until 2 March 2016
  const n = 2 + 60 + 2, t: LeftOut = { available: true, start: '2015-12-30', aqua: Array.from({ length: n }, (_, i) => (i === 2 ? null : 2)), estimate: Array.from({ length: n }, (_, i) => (i === 2 ? null : 1.5)) }
  it('averages tested days only and leaves a span without any empty', () => {
    const s = testedSpans(t, 7)
    expect(s).toHaveLength(Math.ceil(n / 7))
    expect(s[0]).toEqual({ start: '2015-12-30', days: 6, aqua: 2, estimate: 1.5 })
    expect(s[1].start).toBe('2016-01-06')
    const gap = testedSpans({ ...t, aqua: t.aqua.map((v, i) => (i < 7 ? null : v)) }, 7)[0]
    expect(gap.days).toBe(0)
    expect(gap.aqua).toBeNaN()
    expect(testedSpans({ available: false, start: null, aqua: [], estimate: [] }, 7)).toEqual([])
  })
  it('puts a year into 366 places, 29 February included', () => {
    const d = testedDays(t, 2016)
    expect(d.aqua[0]).toBeNaN()
    expect(d.aqua[1]).toBe(2)
    expect(d.estimate[59]).toBe(1.5) // 29 February
    expect(d.aqua[62]).toBeNaN() // after the record
    expect(testedDays({ available: false, start: null, aqua: [], estimate: [] }, 2016).aqua.every(Number.isNaN)).toBe(true)
  })
})

describe('all ratios on one scale', () => {
  it('counts what lies in the band and leaves out what could not be tested', () => {
    const v = { ...validation(0.963, [1.07, 1.24, 1.4]), transitions: { platforms: [{ platform: 'SNPP', joins: '2012-01-20', leave_reference_out: null, fused: null }, { platform: 'N20', joins: '2018-04-01', leave_reference_out: { before: 1, after: 1, step: 1 }, fused: null }], rule: '' } }
    const cells = { available: true, grid_deg: 1, min_days: 20, cells: [{ ci: 1, cj: 1, west: 0, south: 0, aqua: 50, fusion: 40, ratio: 0.8, active_days: 30, status: 'within' }, { ci: 2, cj: 1, west: 0, south: 0, aqua: 1, fusion: 4, ratio: 4, active_days: 3, status: 'too_few' }] }
    const rows = ratioRows(v, cells)
    expect(rows.map((r) => [r.id, r.dots.length, r.inside])).toEqual([['all', 1, 1], ['high', 1, 1], ['joins', 1, 1], ['years', 3, 2], ['cells', 1, 1]])
    expect(within(0.8) && within(1.25) && !within(1.26)).toBe(true)
  })
  it('is logarithmic, so half and double are equally far from one', () => {
    expect(place(1)).toBeCloseTo(0.5)
    expect(place(2) - place(1)).toBeCloseTo(place(1) - place(0.5))
    expect(place(100)).toBe(1)
    expect(place(0)).toBe(0)
  })
  it('never lets two dots cover each other', () => {
    const xs = Array.from({ length: 200 }, (_, i) => 100 + Math.sin(i * 12.9898) * 40), ys = swarm(xs, 6)
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(xs[i] - xs[j], ys[i] - ys[j])).toBeGreaterThan(5.99)
    expect(swarm([10], 6)).toEqual([0])
  })
})
