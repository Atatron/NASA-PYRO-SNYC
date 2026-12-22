// Daily true-colour pictures of NASA GIBS: which satellite, under which layer name, and for which days.
import type { ImagerySource } from './imagery'

export interface PictureLayer { id: string; gibs: string; name: string; from: string; to: string | null; gaps: boolean } // gaps: black stripes between swaths
export const PICTURES: PictureLayer[] = [
  { id: 'VIIRS_N20', gibs: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor', name: 'NOAA-20 VIIRS', from: '2018-01-05', to: null, gaps: false },
  { id: 'VIIRS_N21', gibs: 'VIIRS_NOAA21_CorrectedReflectance_TrueColor', name: 'NOAA-21 VIIRS', from: '2023-02-10', to: null, gaps: false },
  { id: 'VIIRS_SNPP', gibs: 'VIIRS_SNPP_CorrectedReflectance_TrueColor', name: 'Suomi NPP VIIRS', from: '2015-11-24', to: '2026-11-02', gaps: false },
  { id: 'MODIS_Terra', gibs: 'MODIS_Terra_CorrectedReflectance_TrueColor', name: 'Terra MODIS', from: '2000-02-24', to: '2026-12-02', gaps: true },
  { id: 'MODIS_Aqua', gibs: 'MODIS_Aqua_CorrectedReflectance_TrueColor', name: 'Aqua MODIS', from: '2002-07-03', to: null, gaps: true },
]
export const covers = (l: PictureLayer, date: string) => date >= l.from && (!l.to || date <= l.to)

export interface Picture { source: ImagerySource; name: string }

/** `choice` is a layer id, or 'auto': VIIRS without gaps where it exists, otherwise Terra with its gaps filled by Aqua. */
export function pictureFor(date: string, choice: string): Picture | null {
  const make = (layers: PictureLayer[]): Picture => ({ source: { date, layers: layers.map((l) => l.gibs), keyBlack: layers.some((l) => l.gaps) }, name: layers.map((l) => l.name).join(' + ') })
  if (choice !== 'auto') { const l = PICTURES.find((p) => p.id === choice); return l && covers(l, date) ? make([l]) : null }
  const whole = PICTURES.filter((l) => !l.gaps && l.id !== 'VIIRS_N21').find((l) => covers(l, date))
  if (whole) return make([whole])
  const modis = PICTURES.filter((l) => l.gaps && covers(l, date))
  return modis.length ? make(modis) : null
}
