import { describe, expect, it } from 'vitest'
import type { Pass } from '../record/orbit'
import { CHAPTERS, START, STORY_SCENE, chapterAt, dayClock, direct, restOf, sceneAt, track, wordsAt } from './director'

const pass = (t: number): Pass => ({ t, lon: 110, ascending: true })
const clock = dayClock({ Terra: [pass(108)], N20: [pass(411), pass(513)] })

describe('opening', () => {
  it('runs the clock from midnight to midnight without going back', () => {
    const m = Array.from({ length: 201 }, (_, i) => clock(i / 200))
    expect(m[0]).toBe(0)
    expect(m[200]).toBeCloseTo(1440, 5)
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeGreaterThan(m[i - 1])
  })

  it('gives a pass more scroll than an empty stretch of the same length', () => {
    const shareOf = (from: number, to: number) => { let n = 0; for (let i = 0; i < 4000; i++) { const m = clock(i / 4000); if (m >= from && m < to) n++ } return n }
    expect(shareOf(102, 114)).toBeGreaterThan(5 * shareOf(200, 212))
  })

  it('stands still over a day without passes instead of failing', () => { expect(dayClock({})(0.5)).toBeCloseTo(720, 0) })

  it('eases between keys and holds outside them', () => {
    const keys = [[1, 0], [2, 10]] as const
    expect([track(keys, 0), track(keys, 1.5), track(keys, 9)]).toEqual([0, 5, 10])
  })

  it('begins at dawn, plays the day and shows whole days afterwards', () => {
    expect(direct(0, false, clock).minute).toBeGreaterThan(1200)
    expect(direct(START.day, false, clock).minute).toBe(0)
    expect(direct(restOf('day'), false, clock).minute).toBeNull()
    expect(direct(restOf('scale'), false, clock).minute).toBeNull()
  })

  it('changes to the spacecraft and back only in the dark', () => {
    for (const portrait of [false, true]) {
      let was = false
      for (let s = 0; s < START.open + 1; s += 0.002) {
        const f = direct(s, portrait, clock), now = f.shot !== null
        if (now !== was) expect(f.exposure).toBeLessThan(0.03)
        was = now
      }
    }
  })

  it('moves the camera without jumps while there is something to see', () => {
    let last = direct(0, false, clock)
    for (let s = 0.002; s < START.open + 0.5; s += 0.002) {
      const f = direct(s, false, clock)
      if (f.exposure > 0.05 && last.exposure > 0.05 && !f.shot && !last.shot) {
        expect(Math.abs(Math.log(f.pose.dist / last.pose.dist))).toBeLessThan(0.08)
        expect(Math.abs(f.pose.lon - last.pose.lon)).toBeLessThan(1.2)
      }
      last = f
    }
  })

  it('leaves the picture the part of an upright screen that the words of each chapter do not need', () => {
    const heights = { day: 480, count: 200, modis: 180, viirs: 190, scale: 600, terra: 300, open: 260 }
    expect(wordsAt(0, heights)).toBe(0)
    expect(wordsAt(restOf('day'), heights)).toBe(480)
    expect(wordsAt(restOf('scale'), heights)).toBe(600)
    expect(wordsAt(START.open + 3, heights)).toBe(260)
    const between = wordsAt(START.count - 0.5, heights)
    expect(between).toBeGreaterThan(200)
    expect(between).toBeLessThan(480)
    for (let s = 0, last = 0; s < START.open + 1; s += 0.01) { const h = wordsAt(s, heights); expect(Math.abs(h - last)).toBeLessThan(12); last = h } // no jumps
  })

  it('does not move the picture for a chapter whose words are not measured yet', () => {
    expect(wordsAt(restOf('scale'), {})).toBe(0)
  })

  it('names the chapter whose text is on screen', () => {
    expect(chapterAt(0)).toBe('title')
    for (const c of CHAPTERS) expect(chapterAt(restOf(c.id))).toBe(c.id)
  })

  it('shows the two old satellites alone before all five', () => {
    expect(sceneAt(restOf('modis')).filter.platforms).toEqual(['Terra', 'Aqua'])
    expect(sceneAt(restOf('viirs')).filter.platforms).toHaveLength(5)
    expect(sceneAt(restOf('scale')).layer).toBe('harmonized')
    expect(sceneAt(restOf('open'))).toBe(STORY_SCENE)
  })
})
