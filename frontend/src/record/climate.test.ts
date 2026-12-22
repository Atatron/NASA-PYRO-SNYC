import { describe, expect, it } from 'vitest'
import { phaseFinding, phases, type ClimateYear } from './climate'

const table = ([[2001, 'La Niña'], [2002, 'La Niña'], [2003, 'La Niña'], [2004, 'El Niño'], [2005, 'El Niño'], [2006, 'El Niño'], [2007, 'neutral'], [2008, 'El Niño'], [2009, 'El Niño']] as [number, string][])
  .map(([year, enso]): ClimateYear => ({ year, oni: 0, enso, dmi: null, iod: null, oni_complete: true, dmi_complete: false }))
const totals = [[2001, 10], [2002, 20], [2003, 30], [2004, 100], [2005, 120], [2006, 80], [2007, 50], [2008, 999], [2009, 5000]].map(([year, total]) => ({ year, total, complete: year !== 2008 }))

describe('years by ocean phase', () => {
  const g = phases('enso', table, totals, 2009)
  it('leaves out incomplete years and the current one', () => expect(g.map((p) => p.years)).toEqual([[2001, 2002, 2003], [2007], [2004, 2005, 2006]]))
  it('gives no median for fewer than three years', () => expect(g.map((p) => p.median)).toEqual([20, null, 100]))
  it('puts the difference in words', () => expect(phaseFinding('enso', g, 'detections')).toBe('El Niño years had 5.0 times the detections of La Niña years.'))
  it('turns the sentence round when the other phase had more', () => expect(phaseFinding('iod', [{ phase: 'negative', years: [], median: 90 }, { phase: 'neutral', years: [], median: null }, { phase: 'positive', years: [], median: 30 }], 'detections')).toBe('Years with a negative dipole had 3.0 times the detections of years with a positive dipole.'))
  it('says nothing without both phases', () => expect(phaseFinding('enso', [g[0], g[1], { ...g[2], median: null }], 'detections')).toBeNull())
})
