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

/** Steps of the heat scale used for detections and columns, for legends (same stops as HEAT_GLSL in fires.ts). */
export const HEAT_STEPS = ['#c63f1b', '#ff6f28', '#ffa94e', '#ffd99a', '#fff3dc']
