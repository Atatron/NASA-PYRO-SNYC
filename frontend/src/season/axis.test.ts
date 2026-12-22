import { describe, expect, it } from 'vitest'
import { slotDate, slotOf365, ticks } from './axis'

describe('scales of the season figures', () => {
  it('names the date of a slot', () => {
    expect([slotDate(0), slotDate(59), slotDate(60), slotDate(287), slotDate(365)]).toEqual(['1 January', '29 February', '1 March', '14 October', '31 December'])
  })
  it('moves days of the 365-day calendar past 29 February', () => {
    expect([slotOf365(1), slotOf365(59), slotOf365(60), slotOf365(365)]).toEqual([0, 58, 60, 365])
  })
  it('picks few round marks', () => {
    expect(ticks(102_000)).toEqual([50_000, 100_000])
    expect(ticks(90)).toEqual([25, 50, 75])
    expect(ticks(0)).toEqual([])
  })
})
