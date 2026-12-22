import { describe, expect, it } from 'vitest'
import { amount, count, detections, latitudes, limitSays, nounOf, periodSays, span } from './words'

describe('span', () => {
  it('writes two dates without repeating what they share', () => {
    expect(span('2026-10-04', '2026-10-08')).toBe('4 to 8 October 2026')
    expect(span('2026-09-28', '2026-10-03')).toBe('28 September to 3 October 2026')
    expect(span('2015-12-30', '2016-01-02')).toBe('30 December 2015 to 2 January 2016')
    expect(span('2026-10-04', '2026-10-04')).toBe('4 October 2026')
  })
})
it('periodSays gives length, dates, threshold and peak', () => {
  const p = { start: '2026-10-04', end: '2026-10-08', duration_days: 5, thresholds: [956.17, 956.17], peak: 1606.51, peak_date: '2026-10-07' }
  expect(periodSays(p, 'detections')).toBe('5 days in a row, 4 to 8 October 2026, each above 956. The highest was 1,607 on 7 October.')
  expect(periodSays({ ...p, thresholds: [900, 956] }, 'detections')).toContain('each above the usual high of its date')
})
it('limitSays explains the limit that was used', () => {
  expect(limitSays({ mode: 'range_percentile', value: 956.17, percentile: 90 }, 'detections')).toBe('A day counts when it is above 956. 90% of the days in the chosen range stay below that, so the limit moves with the range.')
  expect(limitSays({ mode: 'range_percentile', value: 0, percentile: 90 }, 'detections')).toBe('A day counts when it has any at all, because at least 90% of the days in the chosen range have none.')
  expect(limitSays({ mode: 'fixed', value: 250 }, 'detections')).toBe('A day counts when it is above 250, the number you entered.')
  expect(limitSays({ mode: 'baseline' }, 'detections')).toContain('95% of the days around its date stayed below in earlier years')
})
it('nounOf never calls cells of several sensors detections', () => {
  expect(nounOf('UNION', 'cells')).toBe('cells with fire')
  expect(nounOf('VIIRS_N20', 'detections')).toBe('NOAA-20 detections')
})

describe('small numbers', () => {
  it('never shows a value above zero as 0', () => {
    expect([0, 0.04, 0.43, 1.36, 9.4, 9.97, 12.6, 1606.51].map((v) => amount(v, 'detections'))).toEqual(['0', '0.04', '0.43', '1.4', '9.4', '10', '13', '1,607'])
  })
  it('keeps whole counts whole', () => {
    expect([1, 5, 9].map((v) => amount(v, 'cells'))).toEqual(['1', '5', '9'])
    expect(amount(5.93, 'frp_mean')).toBe('5.9')
  })
  it('counts one thing in the singular', () => {
    expect([0, 1, 2, 475].map((n) => count(n, 'place'))).toEqual(['0 places', '1 place', '2 places', '475 places'])
  })
})
describe('words for a cell', () => {
  it('counts one detection in the singular', () => {
    expect([0, 1, 2, 1234].map(detections)).toEqual(['0 detections', '1 detection', '2 detections', '1,234 detections'])
  })
  it('names the hemisphere of a band of latitude instead of a sign', () => {
    expect(latitudes(-7, 0.25)).toBe('6.75° to 7.00° S')
    expect(latitudes(0.5, 0.25)).toBe('0.50° to 0.75° N')
    expect(latitudes(-0.25, 0.25)).toBe('0.00° to 0.25° S')
    expect(latitudes(0, 0.25)).toBe('0.00° to 0.25° N')
  })
})
