import { describe, expect, it } from 'vitest'
import { applyViewConfig, isDefaultFilter, readHash, serializeState, settingsOf, useApp, viewConfig } from './state'

describe('settings from links', () => {
  it('starts with the opening when the address names nothing', () => {
    expect(readHash('')).toEqual({ page: 'story' })
    expect(readHash('#section')).toEqual({ page: 'story' })
  })

  it('reads valid settings with their types', () => {
    const s = readHash('#page=calendar&aoi=region:kalimantan&date=2015-10-14&platforms=Terra,Aqua&modisMinConf=80&frameMode=7&threshold=&minute=108.5')
    expect(s).toMatchObject({ page: 'calendar', aoi: 'region:kalimantan', date: '2015-10-14', platforms: ['Terra', 'Aqua'], modisMinConf: 80, frameMode: 7, threshold: null, minute: 108.5 })
  })

  it('drops everything that is not valid', () => {
    const s = readHash('#page=admin&aoi=region:../../etc&date=2015-02-30&platforms=Terra,Sputnik&modisMinConf=900&frameMode=3&grid=0.5&minute=5000&camera=1,2&metric=<script>&theme=pink&circleFrac=NaN')
    expect(s).toEqual({ platforms: ['Terra'] })
  })

  it('keeps the manual grid of links made before there was a grid mode', () => {
    expect(readHash('#page=explore&grid=0.05')).toMatchObject({ grid: 0.05, gridMode: 'manual' })
  })

  it('translates the flat map of 1.x links: place, background and picture', () => {
    const s = readHash('#page=explore&view=-2.5,113.9,7&basemap=light&imagery=MODIS_Terra_CorrectedReflectance_TrueColor')
    expect(s).toMatchObject({ ground: 'picture', picture: 'MODIS_Terra' })
    const [lon, lat, dist] = s.camera!.split(',').map(Number)
    expect([lon, lat]).toEqual([113.9, -2.5])
    expect(dist).toBeGreaterThan(0.15) // zoom 7 shows about 850 km on a laptop
    expect(dist).toBeLessThan(0.3)
    expect(readHash('#page=explore&basemap=none&imagery=off').ground).toBe('none')
    expect(readHash('#page=explore&basemap=dark&imagery=off').ground).toBe('places')
    expect(readHash('#page=explore&imagery=Something_Else')).toEqual({ page: 'explore' })
  })

  it('prefers the camera of a newer link', () => {
    expect(readHash('#view=-2.5,113.9,7&camera=100,0,0.5,0,0').camera).toBe('100,0,0.5,0,0')
  })

  it('accepts circles, own areas and camera positions', () => {
    expect(readHash('#aoi=circle:-2.5000,113.9000,50').aoi).toBe('circle:-2.5000,113.9000,50')
    expect(readHash('#aoi=custom:0123456789abcdef').aoi).toBe('custom:0123456789abcdef')
    expect(readHash('#camera=113.9,-2.5,0.25,10,40').camera).toBe('113.9,-2.5,0.25,10,40')
  })

  it('survives a round trip through the address and through a view file', () => {
    const s = { ...useApp.getState(), page: 'explore' as const, aoi: 'region:sumatra', percentile: 95, minute: 120 }
    const back = settingsOf(`#${serializeState(s)}`)
    expect(back).toMatchObject({ page: 'explore', aoi: 'region:sumatra', percentile: 95, minute: 120, viirsConf: s.viirsConf })
    expect(applyViewConfig(JSON.parse(JSON.stringify(viewConfig(s))))).toEqual(back)
  })

  it('refuses files that are not view files', () => {
    expect(() => applyViewConfig(null)).toThrow()
    expect(() => applyViewConfig({ settings: 3 })).toThrow()
  })

  it('moves the analysis range along when a day lies outside it', () => {
    const s = useApp.getState()
    s.goTo('2015-10-14')
    expect(useApp.getState()).toMatchObject({ date: '2015-10-14', start: '2015-01-01', end: '2015-12-31' })
    s.goTo('2015-09-01')
    expect(useApp.getState()).toMatchObject({ date: '2015-09-01', start: '2015-01-01', end: '2015-12-31' })
    s.goTo('1999-01-01')
    expect(useApp.getState()).toMatchObject({ date: '2000-11-01', start: '2000-11-01', end: '2000-12-31' })
    s.goTo('2026-10-07')
    expect(useApp.getState().end).toBe('2026-11-14')
  })

  it('knows the default filters in any order', () => {
    const s = useApp.getState()
    expect(isDefaultFilter({ ...s, types: ['unknown', '0'] })).toBe(true)
    expect(isDefaultFilter({ ...s, modisMinConf: 50 })).toBe(false)
  })
})
