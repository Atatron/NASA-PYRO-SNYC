import { describe, expect, it } from 'vitest'
import { cellCentre, cellKey, scaleBar } from './CellMap'

describe('cells on the flat map', () => {
  it('places a cell of the server at its centre', () => {
    expect(cellCentre({ ci: 1126, cj: 366 }, 0.25)).toEqual([101.625, 1.625])
    expect(cellKey({ ci: 1126, cj: 366 })).toBe('1126_366')
  })
  it('chooses the longest round scale bar that fits', () => {
    expect(scaleBar(4, 120)).toEqual({ km: 200, px: 50 })
    expect(scaleBar(0.5, 120)).toEqual({ km: 50, px: 100 })
  })
})
