// Clock labels. The record runs on UTC; people in Indonesia read one of three zones.
export type Zone = 'WIB' | 'WITA' | 'WIT'
const OFFSET: Record<Zone, number> = { WIB: 7, WITA: 8, WIT: 9 }
const WITA = ['ba', 'nb', 'nt', 'ki', 'ks', 'ku', 'sa', 'st', 'sn', 'sg', 'sr', 'go'], WIT = ['ma', 'mu', 'pa', 'pb', 'pd', 'pe', 'ps', 'pt']

/** Zone of a province id such as 'prov-id-kt'; anything else gets the zone of its longitude. */
export function zoneOf(province: string | null, lon: number): Zone {
  const code = province?.startsWith('prov-id-') ? province.slice(8) : ''
  if (code) return WITA.includes(code) ? 'WITA' : WIT.includes(code) ? 'WIT' : 'WIB'
  return lon < 114.5 ? 'WIB' : lon < 126 ? 'WITA' : 'WIT'
}

const two = (n: number) => String(n).padStart(2, '0')
export const clock = (minute: number): string => { const m = Math.round(minute); return `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}` }

/** Local time of a UTC minute, with a note when that is already the next calendar day. */
export function localClock(minute: number, zone: Zone): { time: string; nextDay: boolean } {
  const m = minute + OFFSET[zone] * 60
  return { time: clock(m % 1440), nextDay: m >= 1440 }
}
