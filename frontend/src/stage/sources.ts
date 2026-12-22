// A coarse picture of the whole globe on one day.
import type { Texture } from 'three'
import { tileUrl, type ImagerySource } from './imagery'
import { loadBitmap, pictureTexture } from './textures'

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
