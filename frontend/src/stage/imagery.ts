// Streams daily satellite pictures from NASA GIBS into three window textures of neighbouring zoom levels.
// A window covers a fixed number of tiles; tile (col, row) always lives in cell (col mod w, row mod h), so moving the
// window only replaces the tiles that enter it. A small mask texture carries the opacity of every cell.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoColorSpace, RGBAFormat, RepeatWrapping, Texture, UnsignedByteType, Vector2, type Vector4, type WebGLRenderer } from 'three'
import type { View } from './camera'
import { loadBitmap } from './textures'
import { MAX_ZOOM, MIN_ZOOM, columnsAt, finestZoom, placeWindow, sampleGround, tileKey, tileSpan, wantedTiles, type TileId } from './tilemath'

export const LEVELS = 3
export const TILE = 512
const PARALLEL = 12
const FADE_MS = 280
const RETRY_MS = 2500

export interface ImagerySource { date: string; layers: string[]; keyBlack: boolean } // several layers: later ones fill the gaps of earlier ones
export interface ImageryStatus { wanted: number; ready: number; missing: number }

interface Cell { tile: string; source: string; opacity: number; state: 'empty' | 'loading' | 'ready' | 'missing'; abort: AbortController | null; failed: string; retryAt: number }
interface Slot { texture: Texture; zoom: number; origin: [number, number] | null; cells: Cell[] }
interface Arrival { slot: Slot; index: number; tile: string; source: string; image: ImageBitmap }

const emptyCell = (): Cell => ({ tile: '', source: '', opacity: 0, state: 'empty', abort: null, failed: '', retryAt: 0 })
const mod = (a: number, n: number) => ((a % n) + n) % n
export const tileUrl = (layer: string, date: string, t: TileId) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/${layer}/default/${date}/250m/${t.zoom}/${t.row}/${t.col}.jpg`

/** Loads one tile of a source; MODIS gaps (black) are filled by the next layer and stay transparent where none has data. */
async function loadTile(source: ImagerySource, t: TileId, signal: AbortSignal): Promise<ImageBitmap> {
  if (!source.keyBlack) return loadBitmap(tileUrl(source.layers[0], source.date, t), signal)
  const got = await Promise.allSettled(source.layers.map((l) => loadBitmap(tileUrl(l, source.date, t), signal)))
  const images = got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : []))
  if (!images.length) throw (got[0] as PromiseRejectedResult).reason
  return createImageBitmap(mergeByBlack(images), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

export function fillGaps(target: Uint8ClampedArray, next: Uint8ClampedArray): void {
  for (let i = 0; i < target.length; i += 4) {
    if (target[i] + target[i + 1] + target[i + 2] > 24) continue
    target[i] = next[i]; target[i + 1] = next[i + 1]; target[i + 2] = next[i + 2]
  }
}

function mergeByBlack(images: ImageBitmap[]): ImageData {
  const { width, height } = images[0], c = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
  const layers = images.map((im) => { c.drawImage(im, 0, 0, width, height); im.close(); return c.getImageData(0, 0, width, height) })
  for (const next of layers.slice(1)) fillGaps(layers[0].data, next.data)
  const d = layers[0].data
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] <= 24) d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0
  return layers[0]
}

export class Imagery {
  readonly mask: DataTexture
  readonly size: [number, number]
  floor = 0 // levels below this one are already covered by a built-in picture
  private readonly slots: Slot[]
  private readonly renderer: WebGLRenderer
  private readonly onChange: () => void
  private source: ImagerySource | null = null
  private key = ''
  private arrivals: Arrival[] = []
  private loading = 0
  private queue: { slot: Slot; index: number; tile: TileId }[] = []
  private holdFine = 0 // time until which only the coarsest level loads (rapid changes of the date)
  private counts: ImageryStatus = { wanted: 0, ready: 0, missing: 0 }

  constructor(renderer: WebGLRenderer, size: [number, number], onChange: () => void) {
    this.renderer = renderer
    this.size = size
    this.onChange = onChange
    this.slots = Array.from({ length: LEVELS }, () => ({ texture: this.windowTexture(), zoom: -1, origin: null, cells: Array.from({ length: size[0] * size[1] }, emptyCell) }))
    this.mask = new DataTexture(new Uint8Array(size[0] * size[1] * LEVELS * 4), size[0], size[1] * LEVELS, RGBAFormat, UnsignedByteType)
    this.mask.minFilter = this.mask.magFilter = NearestFilter
    this.mask.needsUpdate = true
  }

  private windowTexture(): Texture {
    const t = new Texture({ width: this.size[0] * TILE, height: this.size[1] * TILE } as unknown as HTMLImageElement)
    const d = new DataTexture(null, this.size[0] * TILE, this.size[1] * TILE, RGBAFormat, UnsignedByteType)
    t.dispose()
    d.flipY = false
    d.colorSpace = NoColorSpace
    d.wrapS = d.wrapT = RepeatWrapping
    d.minFilter = LinearMipmapLinearFilter
    d.magFilter = LinearFilter
    d.generateMipmaps = true
    d.anisotropy = 8
    d.source.dataReady = false // only storage: tiles are copied in one by one
    d.needsUpdate = true
    return d
  }

  get textures(): Texture[] { return this.slots.map((s) => s.texture) }
  get status(): ImageryStatus { return this.counts }

  /** Old tiles stay on screen until their successors arrive. `settled` false: the date is still changing, load the overview only. */
  setSource(source: ImagerySource | null, settled = true): void {
    const key = source ? `${source.date}|${source.layers.join('+')}` : ''
    if (key === this.key) return
    this.source = source
    this.key = key
    this.holdFine = settled ? 0 : performance.now() + 320
    for (const s of this.slots) for (const c of s.cells) this.release(c, !source)
    this.queue = []
  }

  private release(c: Cell, clear: boolean): void {
    if (c.abort) { c.abort.abort(); c.abort = null }
    if (c.state === 'loading') c.state = 'empty'
    if (clear) Object.assign(c, emptyCell())
  }

  /** Decides what to load for this view, uploads what arrived and fades it in. Returns true while something is still moving. */
  update(view: View, centre: [number, number], dpr: number, now: number, dt: number): boolean {
    if (this.source) this.plan(view, centre, dpr, now)
    const uploading = this.upload(2)
    return this.fade(dt) || uploading || this.holdFine > now
  }

  private plan(view: View, centre: [number, number], dpr: number, now: number): void {
    const samples = sampleGround(view, dpr)
    if (!samples.length) return
    const finest = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(finestZoom(samples))))
    const counts: ImageryStatus = { wanted: 0, ready: 0, missing: 0 }, queue: typeof this.queue = [], used = new Set<Slot>()
    for (let level = LEVELS - 1; level >= 0; level--) {
      const zoom = finest - level
      if (zoom < Math.max(MIN_ZOOM, this.floor)) continue
      const slot = this.slots[zoom % LEVELS], tiles = wantedTiles(samples, zoom, 1.4)
      used.add(slot)
      this.moveWindow(slot, zoom, tiles, centre)
      if (level < LEVELS - 1 && zoom > MIN_ZOOM && now < this.holdFine) continue
      for (const t of tiles) this.request(slot, t, counts, queue, now)
    }
    for (const s of this.slots) if (!used.has(s)) s.zoom = -1
    this.counts = counts
    this.queue = queue
    this.pump()
  }

  private moveWindow(slot: Slot, zoom: number, tiles: TileId[], centre: [number, number]): void {
    if (slot.zoom !== zoom) {
      for (const c of slot.cells) this.release(c, true)
      slot.zoom = zoom
      slot.origin = null
    }
    const next = placeWindow(slot.origin, tiles, zoom, this.size, centre)
    if (slot.origin && next[0] === slot.origin[0] && next[1] === slot.origin[1]) return
    slot.origin = next
    const cols = columnsAt(zoom)
    for (let j = 0; j < this.size[1]; j++) {
      for (let i = 0; i < this.size[0]; i++) {
        const t = { zoom, col: mod(next[0] + i, cols), row: next[1] + j }, c = slot.cells[this.cellIndex(next[0] + i, t.row)]
        if (c.tile !== tileKey(t)) { this.release(c, true); c.tile = tileKey(t) }
      }
    }
  }

  private cellIndex(col: number, row: number): number { return mod(row, this.size[1]) * this.size[0] + mod(col, this.size[0]) }

  private request(slot: Slot, t: TileId, counts: ImageryStatus, queue: typeof this.queue, now: number): void {
    const cols = columnsAt(t.zoom), [x0] = slot.origin!
    for (let col = t.col + cols * Math.ceil((x0 - t.col) / cols); col < x0 + this.size[0]; col += cols) { // small zooms: the same tile fills several cells
      const index = this.cellIndex(col, t.row), c = slot.cells[index]
      if (c.tile !== tileKey(t)) continue
      counts.wanted++
      if (c.source === this.key && c.state === 'ready') counts.ready++
      else if (c.state === 'missing' && c.failed === this.key && now < c.retryAt) counts.missing++
      else if (c.state !== 'loading') queue.push({ slot, index, tile: t })
    }
  }

  private pump(): void {
    while (this.loading < PARALLEL && this.queue.length) {
      const { slot, index, tile } = this.queue.shift()!, cell = slot.cells[index], source = this.source!, key = this.key
      const abort = new AbortController()
      Object.assign(cell, { state: 'loading', abort })
      this.loading++
      loadTile(source, tile, abort.signal)
        .then((image) => {
          if (cell.abort === abort && cell.tile === tileKey(tile) && this.key === key) this.arrivals.push({ slot, index, tile: cell.tile, source: key, image })
          else image.close()
        })
        .catch((e: unknown) => {
          if (cell.abort !== abort) return
          // no picture for this day: show the undated base map instead of yesterday's tile; network trouble is tried again
          const gone = e instanceof Error && /\((4\d\d)\)/.test(e.message)
          Object.assign(cell, { state: 'missing', source: '', failed: key, abort: null, opacity: 0, retryAt: gone ? Infinity : performance.now() + RETRY_MS })
        })
        .finally(() => { this.loading--; this.onChange() })
    }
  }

  private upload(limit: number): boolean {
    let n = 0
    while (this.arrivals.length && n < limit) {
      const a = this.arrivals.shift()!, c = a.slot.cells[a.index]
      if (c.tile !== a.tile || this.key !== a.source) { a.image.close(); continue }
      const from = new Texture(a.image)
      from.flipY = false
      from.colorSpace = NoColorSpace
      from.wrapS = from.wrapT = ClampToEdgeWrapping
      from.generateMipmaps = false
      this.renderer.copyTextureToTexture(from, a.slot.texture, null, new Vector2((a.index % this.size[0]) * TILE, Math.floor(a.index / this.size[0]) * TILE))
      from.dispose()
      a.image.close()
      Object.assign(c, { state: 'ready', source: a.source, abort: null })
      n++
    }
    return this.arrivals.length > 0
  }

  private fade(dt: number): boolean {
    const data = this.mask.image.data as Uint8Array
    let moving = false, k = 0, changed = false
    for (const s of this.slots) {
      for (const c of s.cells) {
        const shown = c.source !== '' // a stale picture stays until the new one is there
        if (shown && c.opacity < 1) { c.opacity = Math.min(1, c.opacity + dt / FADE_MS); moving = moving || c.opacity < 1 }
        const v = shown ? Math.round(c.opacity * 255) : 0
        if (data[k] !== v) { data[k] = v; changed = true }
        k += 4
      }
    }
    if (changed) this.mask.needsUpdate = true
    return moving || changed
  }

  /** Fills the shader's window parameters, finest level first. */
  writeUniforms(win: Vector4[]): void {
    const order = this.slots.map((s, i) => ({ s, i })).filter((o) => o.s.zoom >= 0 && o.s.origin).sort((a, b) => b.s.zoom - a.s.zoom)
    win.forEach((w, k) => {
      const o = order[k]
      if (o && this.source) w.set(tileSpan(o.s.zoom), o.s.origin![0], o.s.origin![1], o.i + 1)
      else w.set(1, 0, 0, 0)
    })
  }

  dispose(): void {
    this.setSource(null)
    for (const a of this.arrivals) a.image.close()
    for (const s of this.slots) s.texture.dispose()
    this.mask.dispose()
  }
}
