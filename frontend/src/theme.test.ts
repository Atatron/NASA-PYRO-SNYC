import { describe, expect, it } from 'vitest'
import { inkOn } from './theme'

const light = (hex: string) => [1, 3, 5].reduce((sum, i, k) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return sum + [0.2126, 0.7152, 0.0722][k] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) }, 0.05)
const contrast = (a: string, b: string) => Math.max(light(a), light(b)) / Math.min(light(a), light(b))
const hex = (...rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`

describe('the numbers on filled cells', () => {
  it('reach a contrast of 4.5 on every colour, also on the middle orange of the calendar', () => {
    const steps = Array.from({ length: 16 }, (_, i) => i * 17), all = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => hex(r, g, b))))
    expect(all.filter((c) => contrast(inkOn(c), c) < 4.5)).toEqual([])
  })
})
