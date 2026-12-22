import { beforeEach, describe, expect, it } from 'vitest'
import { useApp } from '../state'
import { squareAt, visitPlace } from './actions'
import { useGlobe } from './store'

describe('a visit to one place', () => {
  beforeEach(() => { useGlobe.getState().set({ spot: null }); useApp.getState().set({ page: 'insights', surface: 'flat', camera: '' }) })
  it('draws a closed square around the place', () => {
    expect(squareAt(115.5, -2.25, 0.5)).toEqual([115.25, -2.5, 115.75, -2.5, 115.75, -2, 115.25, -2, 115.25, -2.5])
  })
  it('opens the globe above it and marks the square', () => {
    visitPlace(115.625, -2.375, 0.25, 140)
    const s = useApp.getState()
    expect([s.page, s.surface]).toEqual(['explore', 'globe'])
    expect(s.camera).toMatch(/^115\.625,-2\.375,0\.0\d+,0\.0,0\.0$/)
    expect(useGlobe.getState().spot).toEqual(squareAt(115.625, -2.375, 0.25))
  })
})
