import { describe, expect, it } from 'vitest'
import { addDays, diffDays } from '../util'
import { dayFinding, dayStanding, finding, isoWeeks, longDate, monthFinding, monthTotals, seasons, slotOf, standing, usualFor } from './seasons'

const START = '2001-01-01'
/** `perDay` detections on every day of the years 2001 to 2008; 2008 ends on 31 October. */
const make = (perDay: Record<number, number>, end = '2008-10-31') => Float32Array.from({ length: diffDays(START, end) + 1 }, (_, i) => perDay[Number(addDays(START, i).slice(0, 4))] ?? 1)

describe('slotOf', () => {
  it('gives a calendar date the same place in leap years and other years', () => {
    expect(slotOf('2015-03-01')).toBe(60)
    expect(slotOf('2016-03-01')).toBe(60)
    expect(slotOf('2016-02-29')).toBe(59)
    expect(slotOf('2015-12-31')).toBe(365)
  })
})

describe('seasons', () => {
  it('adds up the known days of every year to the same calendar date', () => {
    const s = seasons(START, make({ 2003: 5, 2008: 3 }), '2008-10-31')
    expect(s.map((x) => x.year)).toEqual([2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008])
    expect(s.find((x) => x.year === 2003)!.toDate).toBe(304 * 5) // 31 October is day 304 of an ordinary year
    expect(s.find((x) => x.year === 2004)!.toDate).toBe(305) // and day 305 of a leap year
    expect(s.find((x) => x.year === 2008)!.toDate).toBe(305 * 3)
  })
  it('lets the line of an ordinary year stand still on 29 February', () => {
    const y = seasons(START, make({}), '2008-10-31')[0]
    expect(y.sums[59]).toBe(y.sums[58])
    expect(y.sums[365]).toBe(365)
  })
  it('adds nothing for unknown days and does not compare years with too many of them', () => {
    const v = make({})
    for (let i = 0; i < 180; i++) v[i] = NaN
    const y = seasons(START, v, '2008-10-31')[0]
    expect(y.total).toBe(185)
    expect(y.complete).toBe(false)
    expect(seasons(START, v, '2008-10-31')[1].complete).toBe(true)
  })
  it('stops the line of a year where its record ends', () => {
    const y = seasons(START, make({}), '2008-10-31').at(-1)!
    expect(y.last).toBe(slotOf('2008-10-31'))
    expect(y.complete).toBe(true) // 305 of 366 days are known
  })
})

describe('finding', () => {
  const say = (perDay: Record<number, number>, asOf = '2008-10-31', date: string | null = '31 October') => finding(standing(seasons(START, make(perDay), asOf), 2008), date, 'detections')
  it('names the years that had more', () => {
    expect(say({ 2008: 9 })).toBe('No other year had as many detections by 31 October as 2008.')
    expect(say({ 2008: 9, 2003: 10 })).toBe('By 31 October, only 2003 had more detections than 2008.')
    expect(say({ 2008: 9, 2003: 12, 2006: 10 })).toBe('By 31 October, only 2003 and 2006 had more detections than 2008.')
    expect(say({ 2008: 9, 2003: 12, 2006: 10, 2002: 11 })).toBe('By 31 October, only 2002, 2003 and 2006 had more detections than 2008.')
  })
  it('gives the rank in the middle and says when few years had less', () => {
    expect(say({ 2008: 5, 2001: 6, 2002: 6, 2003: 6, 2004: 6 })).toBe('By 31 October, 2008 ranks 5th of 8 years for detections.')
    expect(say({ 2008: 0.5 })).toBe('Every other year had more detections by 31 October than 2008.')
  })
  it('refuses to compare with fewer than five complete years', () => {
    const s = seasons(START, make({}).slice(0, 365 * 3 + 100), '2004-04-09')
    expect(finding(standing(s, 2004), '9 April', 'detections')).toBeNull()
  })
})

describe('dayStanding', () => {
  it('ranks a day among the known days', () => {
    const v = Float32Array.from([1, NaN, 5, 3, 5, 0])
    expect(dayStanding(v, 3)).toEqual({ value: 3, rank: 3, known: 5 })
    expect(dayStanding(v, 2)).toEqual({ value: 5, rank: 1, known: 5 })
    expect(dayStanding(v, 1)).toBeNull()
  })
})

describe('monthTotals', () => {
  it('sums the same month of every year and marks months with too many unknown days', () => {
    const v = make({ 2003: 2 })
    for (let i = diffDays(START, '2005-10-01'); i < diffDays(START, '2005-10-21'); i++) v[i] = NaN
    const m = monthTotals(START, v, 10)
    expect(m.map((x) => x.total)).toEqual([31, 31, 62, 31, 11, 31, 31, 31])
    expect(m.filter((x) => !x.complete).map((x) => x.year)).toEqual([2005])
  })
})

it('longDate writes a date in words', () => expect(longDate('2026-10-07')).toBe('7 October 2026'))

describe('isoWeeks', () => {
  it('sums whole ISO weeks and gives the days around New Year to the right year', () => {
    const w = isoWeeks('2000-11-01', Float32Array.from({ length: diffDays('2000-11-01', '2005-12-31') + 1 }, () => 1))
    const at = (year: number, week: number) => w.find((x) => x.year === year && x.week === week)!
    expect(at(2001, 1)).toMatchObject({ from: '2001-01-01', total: 7, known: 7 })
    expect(at(2004, 53)).toMatchObject({ from: '2004-12-27', total: 7 })
    expect(at(2005, 53)).toBeUndefined()
    expect(at(2000, 44)).toMatchObject({ from: '2000-10-30', total: 5, known: 5 }) // the record starts on a Wednesday
  })
  it('keeps unknown days out of the sum', () => {
    const v = Float32Array.from([1, NaN, 2, NaN, NaN, NaN, NaN])
    expect(isoWeeks('2001-01-01', v)).toEqual([{ year: 2001, week: 1, from: '2001-01-01', total: 3, known: 2 }])
  })
})

describe('monthFinding', () => {
  const m = (totals: number[]) => totals.map((total, i) => ({ year: 2010 + i, total, known: 31, days: 31, complete: true }))
  it('puts the chosen year next to the usual one and the highest', () => {
    expect(monthFinding(m([10, 20, 30, 40, 50, 90]), 2014, 10)).toBe('October 2014 had 1.7 times the detections of a usual October.')
    expect(monthFinding(m([10, 20, 30, 40, 50, 90]), 2015, 10)).toBe('No October on record was busier than October 2015.')
    expect(monthFinding(m([30, 31, 32, 33, 34, 35]), 2012, 10)).toBe('October 2012 was close to a usual October.')
    expect(monthFinding(m([10, 20, 30, 40, 50, 90]), 2010, 10)).toBe('October 2010 had 25% of the detections of a usual October.')
    expect(monthFinding(m([10, 20]), 2010, 10)).toBeNull()
  })
})

describe('dayFinding', () => {
  const known = 8874
  it('continues the sentence that starts with the date', () => {
    expect(dayFinding(null)).toBe('has no record in this series.')
    expect(dayFinding({ value: 0, rank: 5000, known })).toBe('passed without a detection.')
    expect(dayFinding({ value: 9, rank: 1, known })).toBe('was the busiest of 8,874 days on record.')
    expect(dayFinding({ value: 9, rank: 9, known })).toBe('was the 9th busiest of 8,874 days on record.')
    expect(dayFinding({ value: 9, rank: 888, known })).toBe('was busier than 89% of the 8,874 days on record.')
    expect(dayFinding({ value: 9, rank: 8000, known })).toBe('was quieter than 90% of the 8,874 days on record.')
  })
})

describe('usualFor', () => {
  it('takes the median of the days around the same date in the other years', () => {
    const v = make({ 2001: 1, 2002: 2, 2003: 3, 2004: 100, 2005: 5, 2006: 6, 2007: 7, 2008: 50 })
    expect(usualFor(START, v, '2004-08-15')).toEqual({ median: 5, years: 7 }) // 1, 2, 3, 5, 6, 7 and 50
  })
  it('works over New Year and stays silent with too little history', () => {
    expect(usualFor(START, make({}), '2003-01-02')).toEqual({ median: 1, years: 7 })
    expect(usualFor(START, make({}).slice(0, 700), '2001-06-01')).toBeNull()
  })
})
