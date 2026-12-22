import { describe, expect, it } from 'vitest'
import { decodeRing, sharedBorders } from './outlines'

/** Two squares side by side and a third one apart from them; the first two share the edge from (1, 0) to (1, 1). */
const west = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0], east = [1, 1, 1, 0, 2, 0, 2, 1, 1, 1], apart = [5, 5, 6, 5, 6, 6, 5, 5]

describe('outlines', () => {
  it('reads a ring that is stored as whole steps from point to point', () => {
    expect(decodeRing([104123, -3001, 2, 5, -2, -5], 1000)).toEqual([104.123, -3.001, 104.125, -2.996, 104.123, -3.001])
  })

  it('gives the same number for the same point, however the ring got there', () => {
    const a = decodeRing([100000, 0, 1, 1, 1, 1, 1, 1], 1000), b = decodeRing([100003, 3, 7, 7], 1000)
    expect(a.slice(-2)).toEqual(b.slice(0, 2))
  })

  it('draws a border between two areas once, and no coast', () => {
    expect(sharedBorders([[west], [east], [apart]])).toEqual([[1, 1, 1, 0]])
  })

  it('joins neighbouring pieces of a border to one line, also across the start of a ring', () => {
    const left = [0, 0, 1, 0, 1, 1, 1, 2, 0, 2, 0, 0], right = [1, 1, 1, 0, 3, 0, 3, 2, 1, 2, 1, 1] // starts in the middle of the border
    expect(sharedBorders([[left], [right]])).toEqual([[1, 2, 1, 1, 1, 0]])
  })
})
