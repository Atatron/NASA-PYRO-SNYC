import { describe, expect, it } from 'vitest'
import { printScale } from './print'

describe('a page on paper', () => {
  it('shrinks to the width of the sheet', () => {
    expect(printScale(2064)).toBeCloseTo(0.5)
    expect(printScale(1184)).toBeCloseTo(0.8716, 3)
  })
  it('is never enlarged and survives a page without a width', () => {
    expect(printScale(358)).toBe(1)
    expect(printScale(0)).toBe(1)
    expect(printScale(NaN)).toBe(1)
  })
})
