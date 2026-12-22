import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addressOf, keepAddress } from './address'
import { DEFAULTS, readHash, useApp } from './state'
import { readView, useView } from './workspace'

const app = (p: Partial<typeof DEFAULTS>) => ({ ...useApp.getState(), ...DEFAULTS, ...p })
const view = (p: Partial<ReturnType<typeof useView.getState>> = {}) => ({ ...useView.getState(), ...readView(''), ...p })

describe('the address of a page', () => {
  it('is plain for the opening', () => expect(addressOf(app({ page: 'story' }), view())).toBe(''))

  it('names the page, the place and the days, and nothing else that is as on a first visit', () => {
    expect(addressOf(app({ page: 'calendar' }), view())).toBe('#page=calendar&aoi=region:indonesia&start=2026-01-01&end=2026-11-14&date=2026-10-07')
  })

  it('adds what was changed, but not the theme of the sender', () => {
    const a = addressOf(app({ page: 'explore', platforms: ['Terra'], minute: 108, theme: 'light' }), view())
    expect(a).toContain('&platforms=Terra&minute=108')
    expect(a).not.toContain('theme')
    expect(readHash(a)).toMatchObject({ platforms: ['Terra'], minute: 108 })
  })

  it('keeps an automatic grid automatic, although old links with a grid mean a fixed one', () => {
    expect(readHash(addressOf(app({ page: 'explore', grid: 0.05, gridMode: 'auto' }), view()))).toMatchObject({ grid: 0.05, gridMode: 'auto' })
  })

  it.each([
    ['insights', { insView: 'climate' }, 'part=oceans'], ['workbench', { wbView: 'records' }, 'part=records'], ['data', { metView: 'files' }, 'part=files'], ['insights', { year: 2015 }, 'year=2015'],
  ] as const)('names the open part of %s', (page, v, says) => {
    const a = addressOf(app({ page }), view(v))
    expect(a.endsWith(`&${says}`)).toBe(true)
    expect(readView(a)).toMatchObject(v)
  })

  it('does not name a part of another page', () => expect(addressOf(app({ page: 'calendar' }), view({ insView: 'climate', year: 2015 }))).not.toMatch(/part|year/))
  it('ignores parts and years that do not exist', () => expect(readView('#page=insights&part=admin&year=15e9')).toEqual(readView('')))
})

/** As much of a browser window as the address needs: a list of steps and a place in it. */
function fakeWindow(first: string) {
  let at = 0
  const steps = [{ hash: first, state: null as unknown }], heard = new Set<(e: { state: unknown }) => void>(), hash = (url: string) => (url.startsWith('#') ? url : '')
  return {
    steps, location: { get hash() { return steps[at].hash }, pathname: '/', search: '' },
    history: {
      get state() { return steps[at].state },
      pushState: (state: unknown, _: string, url: string) => { steps.splice(at + 1, steps.length, { hash: hash(url), state }); at++ },
      replaceState: (state: unknown, _: string, url: string) => { steps[at] = { hash: hash(url), state } },
    },
    addEventListener: (_: string, f: (e: { state: unknown }) => void) => { heard.add(f) }, removeEventListener: (_: string, f: (e: { state: unknown }) => void) => { heard.delete(f) },
    go: (n: number) => { at += n; heard.forEach((f) => f({ state: steps[at].state })) },
  }
}

describe('the Back button', () => {
  let stop = () => {}, w = fakeWindow('')
  beforeEach(() => { vi.useFakeTimers(); useView.setState(readView('')); useApp.setState({ ...DEFAULTS, page: 'story' }); w = fakeWindow(''); stop = keepAddress(w as unknown as Window) })
  afterEach(() => { stop(); vi.useRealTimers() })

  it('returns to the page before with its settings, and forward again', () => {
    useApp.getState().set({ page: 'explore', date: '2015-10-14' })
    useApp.getState().set({ page: 'calendar', aoi: 'region:sumatra' })
    expect(w.steps).toHaveLength(3)
    w.go(-1)
    expect(useApp.getState()).toMatchObject({ page: 'explore', date: '2015-10-14', aoi: 'region:indonesia' })
    w.go(-1)
    expect(useApp.getState().page).toBe('story')
    w.go(2)
    expect(useApp.getState()).toMatchObject({ page: 'calendar', aoi: 'region:sumatra' })
    vi.runAllTimers()
    expect(w.steps).toHaveLength(3)
  })

  it('goes through parts of a page and between globe and flat map', () => {
    useApp.getState().set({ page: 'insights' })
    useView.getState().set({ insView: 'climate' })
    useApp.getState().set({ page: 'explore' })
    useApp.getState().set({ surface: 'flat' })
    expect(w.steps).toHaveLength(5)
    w.go(-1); expect(useApp.getState().surface).toBe('globe')
    w.go(-1); expect([useApp.getState().page, useView.getState().insView]).toEqual(['insights', 'climate'])
    w.go(-1); expect([useApp.getState().page, useView.getState().insView]).toEqual(['insights', 'tracker'])
  })

  it('is not filled with every change of a setting', () => {
    useApp.getState().set({ page: 'explore' })
    for (const date of ['2026-10-08', '2026-10-09', '2026-10-10']) useApp.getState().set({ date })
    vi.runAllTimers()
    expect(w.steps).toHaveLength(2)
    expect(w.steps[1].hash).toContain('date=2026-10-10')
  })

  it('leaves the reader alone when the address changes to something else', () => {
    useApp.getState().set({ page: 'calendar' })
    w.steps[1] = { hash: '#main', state: null }
    w.go(0)
    expect(useApp.getState().page).toBe('calendar')
  })
})
