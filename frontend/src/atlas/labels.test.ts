import { describe, expect, it } from 'vitest'
import { placeLabels } from './labels'

describe('names beside points', () => {
  it('stands right of a lone point', () => expect(placeLabels([{ x: 100, y: 100, text: '2015' }], 400, 300)[0]).toMatchObject({ tx: 108, ty: 104, anchor: 'start' }))
  it('turns to the left at the right edge', () => expect(placeLabels([{ x: 395, y: 100, text: '2015' }], 400, 300)[0]!.anchor).toBe('end'))
  it('covers neither the other point nor its name', () => {
    const [a, b] = placeLabels([{ x: 100, y: 100, text: '2015' }, { x: 114, y: 104, text: '2006' }], 400, 300)
    expect([a!.anchor, b!.anchor]).toEqual(['end', 'start'])
  })
  it('gives up instead of printing over others', () => {
    const crowd = Array.from({ length: 12 }, (_, i) => ({ x: 100 + (i % 3), y: 100 + (i % 4), text: '2000' }))
    expect(placeLabels(crowd, 400, 300).filter(Boolean).length).toBeLessThan(12)
  })
})
