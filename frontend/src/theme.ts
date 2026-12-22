// Colours that code needs as values (canvas charts, map layers). CSS reads the same roles from the variables in index.css.
// The `dark` class on <html> is switched before React renders again (see state.ts), so these always match the page.
import { SENSOR_DARK, SENSOR_LIGHT } from './stage/colours'

export const isDark = (): boolean => document.documentElement.classList.contains('dark')
const pick = <T,>(light: T, dark: T): T => (isDark() ? dark : light)

/** Roles for chart text and lines. `mark`: the selected day and other marks the visitor placed. `flag`: documented exceedances only. */
export interface ChartColours { ink: string; muted: string; line: string; faint: string; panel: string; unknown: string; mark: string; flag: string }
export const CHART_LIGHT: ChartColours = { ink: '#0b0d10', muted: '#585d64', line: 'rgba(11,13,16,.13)', faint: 'rgba(11,13,16,.06)', panel: '#ffffff', unknown: 'rgba(88,93,100,.38)', mark: '#0b0d10', flag: '#b3261e' }
export const CHART_DARK: ChartColours = { ink: '#f2f0ec', muted: '#a3a19b', line: 'rgba(242,240,236,.14)', faint: 'rgba(242,240,236,.07)', panel: '#0e1115', unknown: 'rgba(163,161,155,.34)', mark: '#ffffff', flag: '#ff7466' }
/** The colours of the current theme. Pages over the globe are always dark and take CHART_DARK. */
export const chart: ChartColours = new Proxy({} as ChartColours, { get: (_, key) => (isDark() ? CHART_DARK : CHART_LIGHT)[key as keyof ChartColours] })

const seriesColours = () => {
  const s = pick(SENSOR_LIGHT, SENSOR_DARK)
  return { MODIS: s.Aqua, VIIRS_SNPP: s.SNPP, VIIRS_N20: s.N20, VIIRS_N21: s.N21, UNION: pick('#6f747b', '#8f8d88'), FUSED: pick('#0b0d10', '#ffffff'), Terra: s.Terra, Aqua: s.Aqua, SNPP: s.SNPP, N20: s.N20, N21: s.N21 } as Record<string, string>
}
/** One colour per satellite or series on every page. The harmonized series is the plain ink: it belongs to no satellite. */
export const SERIES_COLOR: Record<string, string> = new Proxy({} as Record<string, string>, { get: (_, key) => seriesColours()[key as string] })

// Activity from low to high. On dark ground more is brighter, on white more is darker. Zero and unknown have their own marks.
export const RAMP_DARK = ['#2e110c', '#5f1a0e', '#a02b10', '#d6451a', '#ff7426', '#ffa544', '#ffd38a', '#fff4dc']
export const RAMP_LIGHT = ['#ffeccc', '#ffd59a', '#ffb45e', '#fb8c34', '#e5651d', '#bf4512', '#8f2f0d', '#5a1b08']
export const ramp = (): string[] => pick(RAMP_LIGHT, RAMP_DARK)
export function rampColor(v: number, max: number, r = ramp()): string {
  if (max <= 0) return r[0]
  const t = Math.min(1, Math.max(0, v / max))
  return r[Math.min(r.length - 1, Math.floor(Math.sqrt(t) * r.length))]
}
/** Lower edge of every step, for legends (square-root scale). */
export const rampBins = (max: number): number[] => ramp().map((_, i, a) => Math.round((i / a.length) ** 2 * max * 100) / 100)
