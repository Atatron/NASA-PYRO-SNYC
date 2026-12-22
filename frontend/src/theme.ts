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

const themed = <T extends object>(light: T, dark: T): T => new Proxy(light, {
  get: (_, key) => Reflect.get(pick(light, dark), key), has: (_, key) => key in pick(light, dark), ownKeys: () => Reflect.ownKeys(pick(light, dark)), getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(pick(light, dark), key),
})
/** Days and cells against what is usual: grey is normal, blue below, and the steps of the heat ramp above. */
export const BAND_COLOR: Record<string, string> = themed({ exceptional: '#8f2f0d', 'well above normal': '#e5651d', 'above normal': '#ffb45e', normal: '#b9bdc3', 'below normal': '#3d7fc4' },
  { exceptional: '#ffe3b0', 'well above normal': '#ff7426', 'above normal': '#b8390f', normal: '#5b6067', 'below normal': '#5aa2ff' })
export const TRACKER_COLOR: Record<string, string> = themed({ 'among the highest on record': '#8f2f0d', 'above the usual range': '#e5651d', 'within the usual range': '#8d939b', 'below the usual range': '#3d7fc4', 'among the lowest on record': '#1f4f8a' },
  { 'among the highest on record': '#ffa544', 'above the usual range': '#e0561f', 'within the usual range': '#8f8d88', 'below the usual range': '#5aa2ff', 'among the lowest on record': '#a9ceff' })
/** Estimates wear the ink of the harmonized series, never the heat of an observation. */
export const estRamp = (): string[] => pick(['#eceef0', '#d4d8dc', '#b6bcc3', '#949ba4', '#717983', '#525a63', '#343a42', '#14171b'], ['#1c2025', '#30353b', '#494f56', '#666c73', '#868b91', '#a9adb1', '#cfd1d2', '#ffffff'])
/** Size of a held-out error: blue, stronger where the error is larger. */
export const errRamp = (): string[] => pick(['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#1d4ed8', '#1e3a8a'], ['#12233b', '#163259', '#1c477f', '#245da8', '#3277cf', '#5594e6', '#8bb7f3', '#cfe2fd'])
/** Estimate against reference: blue too low, grey close to it, orange too high. Edges at 0.67, 0.8, 1.25 and 1.5 times. */
export const ratioSteps = (): string[] => pick(['#1f4f8a', '#7fb0e2', '#c3c7cc', '#ffb45e', '#bf4512'], ['#8fc2ff', '#3a78c2', '#6c7178', '#d6451a', '#ffb066'])
export const ratioColor = (r: number | null): string => (r === null ? 'transparent' : ratioSteps()[r < 0.67 ? 0 : r < 0.8 ? 1 : r <= 1.25 ? 2 : r <= 1.5 ? 3 : 4])

const luminance = (hex: string): number => [1, 3, 5].reduce((sum, i, k) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return sum + [0.2126, 0.7152, 0.0722][k] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) }, 0)
/** Black or white, whichever reads better on a filled cell. With the softer black of the texts neither would reach 4.5 to 1 on a middle orange. */
export const inkOn = (hex: string): string => { const l = luminance(hex) + 0.05; return l / 0.05 > 1.05 / l ? '#000000' : '#ffffff' }
