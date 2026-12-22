// One colour per satellite, everywhere in the interface. Both sets were searched and checked for separation under
// red-green colour blindness (all pairs above 8 in OKLab), for contrast on their surface and for normal vision.
import type { Platform } from '../record/orbit'

export const SENSOR_DARK: Record<Platform, string> = { Terra: '#01881a', Aqua: '#0cafbd', SNPP: '#658afe', N20: '#9ea301', N21: '#fe518c' }
export const SENSOR_LIGHT: Record<Platform, string> = { Terra: '#16a829', Aqua: '#0c9aef', SNPP: '#314ed7', N20: '#766e15', N21: '#d140ab' }
export const SENSOR_NAME: Record<Platform, string> = { Terra: 'Terra', Aqua: 'Aqua', SNPP: 'Suomi NPP', N20: 'NOAA-20', N21: 'NOAA-21' }

/** Linear light for the shaders. */
export function linearRgb(hex: string): [number, number, number] {
  const f = (i: number) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return [f(1), f(3), f(5)]
}

/** The heat scale of detections and columns as it looks on screen after the tone curve of the globe (HEAT_GLSL in fires.ts). */
const HEAT_STOPS: [number, string][] = [[0, '#c63f1b'], [0.34, '#ff6f28'], [0.62, '#ffa94e'], [0.82, '#ffd99a'], [1, '#fff3dc']]
export const HEAT_GRADIENT = `linear-gradient(90deg,${HEAT_STOPS.map(([at, c]) => `${c} ${at * 100}%`).join()})`

/** Colour at a place of the heat scale, 0 to 1. */
export function heatAt(e: number): string {
  const v = Math.min(1, Math.max(0, e)), i = Math.max(1, HEAT_STOPS.findIndex(([at]) => at >= v)), [a, from] = HEAT_STOPS[i - 1], [b, to] = HEAT_STOPS[i]
  const part = (hex: string, n: number) => parseInt(hex.slice(n, n + 2), 16), k = (v - a) / (b - a)
  return `#${[1, 3, 5].map((n) => Math.round(part(from, n) + (part(to, n) - part(from, n)) * k).toString(16).padStart(2, '0')).join('')}`
}
