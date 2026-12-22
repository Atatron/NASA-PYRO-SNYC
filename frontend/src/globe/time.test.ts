import { describe, expect, it } from 'vitest'
import { clock, localClock, zoneOf } from './time'

describe('clock', () => {
  it('writes minutes as hours and minutes', () => { expect(clock(0)).toBe('00:00'); expect(clock(788.4)).toBe('13:08'); expect(clock(1440)).toBe('00:00') })
  it('converts to the three Indonesian zones and says when the date changes', () => {
    expect(localClock(108, 'WIB')).toEqual({ time: '08:48', nextDay: false })
    expect(localClock(1100, 'WIT')).toEqual({ time: '03:20', nextDay: true })
  })
  it('knows the zone of a province and falls back to the longitude', () => {
    expect(zoneOf('prov-id-kt', 113.9)).toBe('WIB') // Central Kalimantan
    expect(zoneOf('prov-id-ks', 114.6)).toBe('WITA') // South Kalimantan
    expect(zoneOf('prov-id-pe', 139)).toBe('WIT')
    expect(zoneOf(null, 120)).toBe('WITA')
  })
})
