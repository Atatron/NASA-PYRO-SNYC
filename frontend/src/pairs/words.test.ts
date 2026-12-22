import { describe, expect, it } from 'vitest'
import type { AggEval, HarmonizationRun } from '../harmonization'
import { MODIS, classOf, dayRows, daysFinding, daysLead, edges, equationFinding, matchedFinding, misses, nameOf, together } from './words'

const err = (mae: number) => ({ mae, rmse: mae * 2, mbe: 0, n: 100 })
const run = (matched: number, modis: number, viirs: number, own = 0.844, median = 0.878) => ({
  stage2: { events: { modis, viirs }, class_counts: { matched } },
  stage3: { status: 'ok', evaluation: { held_out: { calibrated: err(own), training_mean_reference: err(1.007), training_median_reference: err(median), unadjusted: err(3.636) } } },
}) as unknown as HarmonizationRun
const days = (status: string, ratio: number | null = 0.987) => ({ c: 0.1315, gate: { status, checks: [] }, held_out: { day_ratio: { ratio, n: 1066 } }, rolling_origin: { years: [{ within_level: true }, { within_level: false }], rule: '' } }) as unknown as AggEval

describe('days that two satellites share', () => {
  const records: Record<string, [string, string]> = { Terra: ['2000-11-01', '2026-11-14'], Aqua: ['2002-07-04', '2026-11-14'], SNPP: ['2012-01-20', '2026-11-02'], N21: ['2023-03-01', '2026-11-14'] }
  it('runs from the later start to the earlier end', () => {
    expect(together(records, 'VIIRS_SNPP', 'Aqua')).toEqual(['2012-01-20', '2026-11-02'])
    expect(together(records, 'VIIRS_N21', 'Aqua,Terra')).toEqual(['2023-03-01', '2026-11-14'])
    expect(together(records, 'VIIRS_N20', 'Aqua')).toBeNull()
    expect(together({ SNPP: ['2012-01-20', '2012-02-01'], Aqua: ['2013-01-01', '2014-01-01'] }, 'VIIRS_SNPP', 'Aqua')).toBeNull()
  })
})

describe('results in words', () => {
  it('tells how many fires have a partner', () => {
    expect(matchedFinding(run(93676, 276867, 1299245))).toBe('Fire by fire, 34% of what MODIS saw has a partner')
    expect(matchedFinding(run(5, 1000, 10))).toBe('Fire by fire, fewer than 1% of what MODIS saw has a partner')
    expect(matchedFinding(run(0, 10, 10))).toBe('The two never saw the same place within this time')
    expect(matchedFinding(run(0, 0, 10))).toBe('MODIS has no detection to compare in these days')
  })
  it('measures the equation against the better of two fixed numbers, not against raw VIIRS', () => {
    expect(misses(run(1, 1, 1)).map((m) => m.name)).toEqual(['Equation', 'Always the usual count', 'Always the mean count', 'VIIRS count as it is'])
    expect(equationFinding(run(1, 1, 1))).toBe('An equation for single fires is barely better than one fixed number')
    expect(equationFinding(run(1, 1, 1, 0.5))).toBe('An equation for single fires misses 43% less than one fixed number')
    expect(equationFinding(run(1, 1, 1, 0.9))).toBe('An equation for single fires is worse than one fixed number')
    expect(equationFinding({ stage3: { status: 'insufficient' } } as unknown as HarmonizationRun)).toBe('Too few pairs for an equation')
  })
  it('judges whole days by the gate', () => {
    expect(daysFinding(days('passes'))).toBe('By whole days, one ratio is enough')
    expect(daysLead(days('passes'))).toBe('VIIRS counts divided by 7.6 give 0.99 times the MODIS total over 1,066 later days, and 1 of 2 years come close. That is why the shared scale is built on whole days.')
    expect(daysFinding(days('not_validated'))).toContain('not enough')
    expect(daysFinding({ ...days('insufficient'), c: null })).toContain('Too few')
    expect(daysLead({ ...days('insufficient', null), reason: 'Only 12 days' })).toBe('Only 12 days')
  })
})

describe('one ratio per day', () => {
  it('puts the period, the days with many fires and the years on one scale', () => {
    const e = { held_out: { day_ratio: { ratio: 0.99, n: 1066 } }, activity: { threshold: 300, high: { day_ratio: { ratio: 0.7, n: 90 } } }, rolling_origin: { years: [{ year: 2013, ratio: 1.07 }, { year: 2014, ratio: null }, { year: 2015, ratio: 1.4 }], rule: '' } } as unknown as AggEval
    expect(dayRows(e).map((r) => [r.id, r.dots.length, r.inside])).toEqual([['all', 1, 1], ['high', 1, 0], ['years', 2, 1]])
    expect(dayRows({} as AggEval)).toEqual([])
  })
})

describe('classes for a map', () => {
  it('parts values into equal groups with round edges', () => {
    const at = edges(Array.from({ length: 100 }, (_, i) => i / 10))
    expect(at).toEqual([2, 4, 6, 8])
    expect([0, 2, 7.9, 9].map((v) => classOf(v, at))).toEqual([0, 1, 3, 4])
    expect(edges([])).toEqual([])
    expect(edges([1, 1, 1])).toEqual([1])
  })
  it('finds the word for a setting', () => expect(nameOf(MODIS, 'Aqua,Terra')).toBe('Aqua and Terra'))
})
