import { describe, expect, it } from 'vitest'
import { aboveNormal, criticalFinding, hotWeeks, lastDaysFinding } from './words'

const weeks = (hot: Record<number, number>) => Array.from({ length: 52 }, (_, i) => ({ known: 24, critical: hot[i] ?? 0 }))

describe('sentences of the season page', () => {
  it('names the week that was critical most often', () => {
    expect(criticalFinding(weeks({ 38: 16, 37: 13 }))).toBe('The week of 24 to 30 September was critical in 16 of 24 years, more often than any other')
  })
  it('names both weeks when two are level, and counts them when more are', () => {
    expect(criticalFinding(weeks({ 38: 13, 37: 13 }))).toMatch(/^The weeks of 17 to 23 September and 24 to 30 September were critical in 13 of 24 years/)
    expect(criticalFinding(weeks({ 30: 5, 37: 5, 38: 5 }))).toBe('3 weeks were each critical in 5 of 24 years, more often than any other')
  })
  it('says so when no week was critical', () => {
    expect(hotWeeks(weeks({}))).toEqual([])
    expect(criticalFinding(weeks({}))).toBe('No week of the year was critical')
  })
  it('counts the days above normal, also none and one', () => {
    expect(aboveNormal(97, 'the last 180 days')).toBe('97 of the last 180 days were above normal for their date')
    expect(aboveNormal(1, '365 days of 2020')).toBe('1 of 365 days of 2020 was above normal for its date')
    expect(aboveNormal(0, 'the last 90 days')).toBe('None of the last 90 days was above normal for its date')
  })
  it('compares the last days with earlier years', () => {
    const w = { value: 2106, higher_than_years: 7, n_years: 7 }
    expect(lastDaysFinding('NOAA-20', w, '2026-12-13', '2026-12-21')).toBe('NOAA-20 made 2,106 detections from 13 to 21 December, more than on the same dates of any earlier year')
    expect(lastDaysFinding('NOAA-20', w, '2026-11-28', '2026-12-05')).toMatch(/from 28 November to 5 December,/)
    expect(lastDaysFinding('NOAA-20', { ...w, higher_than_years: 0 }, '2026-12-13', '2026-12-21')).toMatch(/fewer than on the same dates of any earlier year$/)
    expect(lastDaysFinding('NOAA-20', { ...w, higher_than_years: 3 }, '2026-12-13', '2026-12-21')).toMatch(/more than on the same dates of 3 of 7 earlier years$/)
    expect(lastDaysFinding('NOAA-21', null, '2026-12-13', '2026-12-21')).toMatch(/too few earlier years/)
  })
})
