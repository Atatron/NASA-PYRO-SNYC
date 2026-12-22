// Which satellite's daily true-colour picture is available for a date (NASA GIBS), and a coarse picture of the whole globe.
import type { Texture } from 'three'
import { tileUrl, type ImagerySource } from './imagery'
import { loadBitmap, pictureTexture } from './textures'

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

const OVERVIEW = { zoom: 1, cols: 3, rows: 2, width: 1280, height: 640 } // 0.28 degrees per pixel

/** The whole globe on one day, from six small tiles. Stripes without data show the undated base map. */
export async function loadOverview(source: ImagerySource, base: string, signal: AbortSignal): Promise<Texture> {
  const canvas = new OffscreenCanvas(OVERVIEW.width, OVERVIEW.height), c = canvas.getContext('2d')!
  const cells = Array.from({ length: OVERVIEW.cols * OVERVIEW.rows }, (_, i) => ({ col: i % OVERVIEW.cols, row: Math.floor(i / OVERVIEW.cols) }))
  const layers = await Promise.all(source.layers.map((l) => Promise.allSettled(cells.map((t) => loadBitmap(tileUrl(l, source.date, { zoom: OVERVIEW.zoom, ...t }), signal)))))
  if (layers.every((l) => l.every((t) => t.status === 'rejected'))) throw new Error('No overview for this day')
  if (source.keyBlack) { // additive in the gaps only: 'lighten' keeps the brighter of picture and darkened base map
    const b = await loadBitmap(base, signal)
    c.globalAlpha = 0.55
    c.drawImage(b, 0, 0, OVERVIEW.width, OVERVIEW.height)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'lighten'
    b.close()
  }
  for (const l of layers) l.forEach((t, i) => { if (t.status === 'fulfilled') { c.drawImage(t.value, cells[i].col * 512, cells[i].row * 512); t.value.close() } })
  return pictureTexture(await createImageBitmap(canvas, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), true)
}
