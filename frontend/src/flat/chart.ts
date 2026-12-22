// The flat map: a street map with place names, the day's picture and the detections of the record drawn over it.
// It stands in for the globe (globe/surface), so the same controls and the same loading work on both.
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import '@geoman-io/leaflet-geoman-free' // adds `map.pm`; used only to draw a rectangle or an outline
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css'
import { distOf, kmOf, type Insets, type RecordGrid, type Surface } from '../globe/surface'
import type { Instances } from '../record/frame'
import type { ColumnCell } from '../stage/columns'
import type { ImagerySource, ImageryStatus } from '../stage/imagery'
import type { Rings } from '../stage/lines'
import { describeFire, type FireHit } from '../stage/pick'
import { kmPerPixel } from '../record/geo'
import type { Pose } from '../stage/camera'
import { drawCells, drawFires, drawMark, drawRings, nearestFire, onMercator, type Frame } from './paint'

export type Ground = 'places' | 'none'
export type Shape = 'Rectangle' | 'Polygon'
export interface ChartHooks {
  settled(pose: Pose): void
  hover(hit: FireHit | null, x: number, y: number, ground: [number, number] | null): void
  click(hit: FireHit | null, ground: [number, number]): void
  imagery(status: ImageryStatus): void
  drawn(feature: GeoJSON.Feature): void
}

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_'
const ESRI_CREDIT = 'Map: Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
const gibsTiles = (layer: string, date: string) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`
const INK = '#f2f0ec'
const STEP = 0.25 // of a zoom level: whole levels often leave an area small in the middle of the screen

interface Painter { redraw(): void }
type Paint = (ctx: CanvasRenderingContext2D, frame: Frame) => void

/** One canvas over the visible part of the map. Leaflet's renderer base keeps it in place while the map moves and zooms. */
function canvasLayer(paint: Paint): L.Layer & Painter {
  const Base = L.Renderer as unknown as { extend(o: object): new (options: L.RendererOptions) => L.Layer & Painter; prototype: { _update(): void } }
  interface Self { _container: HTMLCanvasElement; _map: L.Map & { _animatingZoom?: boolean }; _bounds?: L.Bounds }
  const Sheet = Base.extend({
    _initContainer(this: Self) { this._container = L.DomUtil.create('canvas') },
    _destroyContainer(this: Self) { this._container.remove() },
    _update(this: Self) {
      if (this._map._animatingZoom && this._bounds) return // the old picture is stretched until the new zoom rests
      Base.prototype._update.call(this)
      const b = this._bounds!, size = b.getSize(), corner = b.min!, c = this._container, dpr = Math.min(2, window.devicePixelRatio || 1), origin = this._map.getPixelOrigin()
      L.DomUtil.setPosition(c, corner)
      c.width = size.x * dpr
      c.height = size.y * dpr
      c.style.width = `${size.x}px`
      c.style.height = `${size.y}px`
      const ctx = c.getContext('2d')!
      ctx.scale(dpr, dpr)
      paint(ctx, { scale: 256 * 2 ** this._map.getZoom(), x: origin.x + corner.x, y: origin.y + corner.y, width: size.x, height: size.y })
    },
    redraw(this: Self & { _update(): void }) { if (this._map) this._update() },
  })
  return new Sheet({ padding: 0.2, pane: 'overlayPane' })
}

export class FlatChart implements Surface {
  readonly map: L.Map
  private readonly hooks: ChartHooks
  private readonly calm: boolean
  private readonly sheet: L.Layer & Painter
  private readonly base = L.tileLayer(`${ESRI}Base/MapServer/tile/{z}/{y}/{x}`, { attribution: ESRI_CREDIT, maxNativeZoom: 16, maxZoom: 16, className: 'street-map' })
  private readonly names = L.tileLayer(`${ESRI}Reference/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, maxZoom: 16, pane: 'names', className: 'street-names' })
  private pictures: L.TileLayer[] = []
  private pictureKey = ''
  private lines: { all: Float64Array[]; country: Float64Array[]; chosen: Float64Array[] } = { all: [], country: [], chosen: [] }
  private spot: Float64Array[] = []
  private data: { d: Instances; grid: RecordGrid } | null = null
  private cells: { list: ColumnCell[]; size: number; max: number; picked: number } = { list: [], size: 1, max: 1, picked: -1 }
  private layer: 'fires' | 'columns' = 'fires'
  private by: 'energy' | 'sensor' = 'energy'
  private marker: FireHit | null = null
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private placed = false // the first place comes from the link or the area, not from the map's own start
  private raf = 0
  private pointing = 0
  private dead = false

  constructor(box: HTMLElement, hooks: ChartHooks, calm: boolean) {
    this.hooks = hooks
    this.calm = calm
    this.map = L.map(box, { center: [-2, 118], zoom: 5, minZoom: 3, maxZoom: 16, zoomSnap: STEP, zoomControl: false, zoomAnimation: !calm, fadeAnimation: !calm, inertia: !calm, maxBounds: [[-82, -30], [82, 260]], maxBoundsViscosity: 0.6 })
    this.map.attributionControl.setPrefix(false).addAttribution('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>')
    this.map.createPane('names').style.cssText = 'z-index:450;pointer-events:none'
    this.sheet = canvasLayer((ctx, f) => this.paint(ctx, f)).addTo(this.map) as L.Layer & Painter
    this.map.on('moveend', () => this.report())
    this.map.on('mousemove', (e: L.LeafletMouseEvent) => this.point(e))
    this.map.on('mouseout', () => { cancelAnimationFrame(this.pointing); hooks.hover(null, 0, 0, null) })
    this.map.on('click', (e: L.LeafletMouseEvent) => { if (!this.map.pm.globalDrawModeEnabled()) hooks.click(this.fireAt(e), [e.latlng.lng, e.latlng.lat]) })
    this.map.on('pm:create', (e: { layer: L.Layer }) => { e.layer.remove(); hooks.drawn((e.layer as L.Polygon).toGeoJSON()) })
    this.setGround('places')
  }

  // ---- view

  get viewHeight(): number { return this.map.getSize().y }
  setInsets(insets: Insets): void { this.insets = insets; this.map.getContainer().style.setProperty('--below', `${insets.bottom}px`) } // lifts the credits above the panels
  showBox([w, s, e, n]: readonly number[], ms?: number): void {
    const { left, right, top, bottom } = this.insets, size = this.map.getSize(), fits = left + right < size.x * 0.7 && top + bottom < size.y * 0.7
    const pad = fits ? { paddingTopLeft: [left + 16, top + 16] as [number, number], paddingBottomRight: [right + 16, bottom + 16] as [number, number] } : { padding: [16, 16] as [number, number] }
    this.placed = true
    this.map.fitBounds([[s, w], [n, e]], { ...pad, maxZoom: 13, animate: !this.calm && ms !== 0 })
  }
  visit(to: Pose, ms?: number): void {
    const size = this.map.getSize(), zoom = Math.log2((kmPerPixel(1, to.lat) * Math.min(size.x, size.y)) / kmOf(to.dist) / 256)
    this.placed = true
    this.map.setView([to.lat, to.lon], Math.round(zoom / STEP) * STEP, { animate: !this.calm && ms !== 0 })
  }
  zoomBy(step: number): void { this.map.setZoom(this.map.getZoom() + step) }
  resize(): void { this.map.invalidateSize({ pan: false }) }
  private report() {
    if (!this.placed) return
    const c = this.map.getCenter(), size = this.map.getSize()
    this.hooks.settled({ lat: c.lat, lon: c.lng, dist: distOf(kmPerPixel(256 * 2 ** this.map.getZoom(), c.lat) * Math.min(size.x, size.y)), bearing: 0, pitch: 0 })
  }

  // ---- ground

  /** `none`: outlines only, for places without a network and for plain pictures. */
  setGround(ground: Ground): void {
    if (ground === 'places') { this.base.addTo(this.map).bringToBack(); this.names.addTo(this.map) } else { this.base.remove(); this.names.remove() }
  }
  setPicture(source: ImagerySource | null, settled = true): void {
    const key = source ? `${source.date}|${source.layers.join()}` : ''
    if (key === this.pictureKey || (source && !settled)) return
    this.pictureKey = key
    this.pictures.forEach((p) => p.remove())
    const status: ImageryStatus = { wanted: 0, ready: 0, missing: 0 }
    const tell = (add: Partial<ImageryStatus>) => { if (this.pictureKey !== key) return; for (const k of Object.keys(add) as (keyof ImageryStatus)[]) status[k] += add[k]!; this.hooks.imagery({ ...status }) }
    // MODIS leaves black stripes between two passes: of two satellites, the brighter pixel shows
    this.pictures = (source?.layers ?? []).map((id, i) => L.tileLayer(gibsTiles(id, source!.date), { maxNativeZoom: 9, maxZoom: 16, attribution: i ? '' : 'Picture: NASA GIBS', className: `day-picture${i ? ' fills-gaps' : ''}` })
      .on('tileloadstart', () => tell({ wanted: 1 })).on('tileload', () => tell({ ready: 1 })).on('tileerror', () => tell({ missing: 1 })).addTo(this.map))
    this.hooks.imagery({ ...status })
  }
  setOutlines(all: Rings, country: Rings, chosen: Rings): void { this.lines = { all: onMercator(all), country: onMercator(country), chosen: onMercator(chosen) }; this.redraw() }
  setSpot(rings: Rings): void { this.spot = onMercator(rings); this.redraw() }

  // ---- fires and cells

  setFires(d: Instances | null, grid: RecordGrid): void { this.data = d && { d, grid }; this.marker = null; this.redraw() }
  refreshFires(): void { this.redraw() }
  setMarker(hit: FireHit | null): void { this.marker = hit; this.redraw() }
  setLayer(layer: 'fires' | 'columns'): void { this.layer = layer; this.redraw() }
  setColourBy(by: 'energy' | 'sensor'): void { this.by = by; this.redraw() }
  setColumns(list: ColumnCell[], size: number, max: number): void { this.cells = { list, size, max, picked: -1 }; this.redraw() }
  pickColumn(picked: number): void { if (picked !== this.cells.picked) { this.cells = { ...this.cells, picked }; this.redraw() } }

  // a flat map has neither a sun nor satellites above it
  setLight(): void {}
  setDay(): void {}
  setPasses(): void {}
  async loadSky(): Promise<void> {}
  async loadCraft(): Promise<void> {}

  // ---- an area of one's own

  startShape(shape: Shape): void {
    const line = { color: INK, weight: 1.75 }
    this.map.pm.enableDraw(shape, { snappable: false, tooltips: false, cursorMarker: true, templineStyle: line, hintlineStyle: { ...line, dashArray: '5 5' }, pathOptions: { ...line, fillColor: INK, fillOpacity: 0.08 } })
  }
  stopShape(): void { this.map.pm.disableDraw() }

  // ---- drawing

  private redraw() {
    if (!this.raf && !this.dead) this.raf = requestAnimationFrame(() => { this.raf = 0; this.sheet.redraw() })
  }
  private paint(ctx: CanvasRenderingContext2D, f: Frame) {
    drawRings(ctx, f, this.lines.all, 'rgba(242,240,236,.42)', 0.75)
    drawRings(ctx, f, this.lines.country, 'rgba(242,240,236,.5)', 1)
    if (this.layer === 'columns') drawCells(ctx, f, this.cells.list, this.cells.size, this.cells.max, this.cells.picked)
    else if (this.data) { ctx.lineWidth = 1; drawFires(ctx, f, this.data.d, this.data.grid, this.by) }
    drawRings(ctx, f, this.lines.chosen, 'rgba(5,7,10,.75)', 4)
    drawRings(ctx, f, this.lines.chosen, INK, 1.75)
    drawRings(ctx, f, this.spot, 'rgba(5,7,10,.75)', 4.5)
    drawRings(ctx, f, this.spot, INK, 2.25)
    if (this.marker && this.layer === 'fires') drawMark(ctx, f, this.marker.lon, this.marker.lat, this.marker.scanKm)
  }

  private fireAt(e: L.LeafletMouseEvent): FireHit | null {
    if (!this.data || this.layer !== 'fires') return null
    const at = this.map.project(e.latlng), scale = 256 * 2 ** this.map.getZoom(), size = this.map.getSize()
    const i = nearestFire(this.data.d, this.data.grid, { scale, x: at.x, y: at.y, width: size.x, height: size.y }, 0, 0)
    return i < 0 ? null : describeFire(this.data.d, this.data.grid, i)
  }
  private point(e: L.LeafletMouseEvent) {
    cancelAnimationFrame(this.pointing)
    this.pointing = requestAnimationFrame(() => this.hooks.hover(this.fireAt(e), e.containerPoint.x, e.containerPoint.y, [e.latlng.lng, e.latlng.lat]))
  }
  cursor(style: string): void { this.map.getContainer().style.cursor = style }

  dispose(): void {
    this.dead = true
    cancelAnimationFrame(this.raf)
    cancelAnimationFrame(this.pointing)
    this.map.off()
    this.map.stop()
    this.map.remove()
  }
}
