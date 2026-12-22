// The globe: owns the WebGL context, the camera and the clock, and draws all layers. Draws only when something changes.
import { LinearSRGBColorSpace, Mesh, PerspectiveCamera, Scene, SphereGeometry, WebGLRenderer, type Texture } from 'three'
import { DEG, add, clamp, cross, dot, length, normalize, scale, subsolarPoint, toVec, type Vec3 } from '../record/geo'
import type { Instances } from '../record/frame'
import type { Manifest } from '../record/format'
import { ORBITS, PLATFORMS, craftAt, type CraftFrame, type Pass, type Platform } from '../record/orbit'
import { transmittanceTexture } from './atmosphere'
import { clampPose, degreesPerPixel, distanceToFit, flight, groundAt, viewOf, type Lens, type Pose, type View } from './camera'
import { SENSOR_DARK, SENSOR_NAME, linearRgb } from './colours'
import { createColumns, type ColumnCell } from './columns'
import { Controls, type ControlHost } from './controls'
import { createCraft } from './craft'
import { earthMaterial } from './earth'
import { createFires } from './fires'
import { Imagery, type ImagerySource, type ImageryStatus } from './imagery'
import { drawLabels, type Box, type CraftTag } from './labels'
import { createLines, type Rings } from './lines'
import { LOOK } from './look'
import { fullScreenMesh } from './pass'
import { pickFire, type FireHit } from './pick'
import { Post } from './post'
import { loadOverview } from './sources'
import { CameraUniforms, PROJECT_GLSL, layerMaterial } from './space'
import { createStars } from './stars'
import { craftPosition, createSwath } from './swath'
import { blackTexture, loadPicture } from './textures'

export type Light = 'sun' | 'day' | 'dim'
type Grid = Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms' | 'frp'>
type PassTable = Partial<Record<Platform, Pass[]>>
export interface StageHooks {
  moved?: () => void // the visitor took hold of the camera
  settled?: (p: Pose) => void // the camera came to rest
  minute?: (m: number | null, playing: boolean) => void
  hover?: (hit: FireHit | null, x: number, y: number, ground: [number, number] | null) => void
  click?: (hit: FireHit | null, ground: [number, number] | null) => void
  imagery?: (s: ImageryStatus) => void
  whole?: () => void // ground, city lights and fires are drawn for the first time
  lost?: () => void
}
export interface StageSetup { canvas: HTMLCanvasElement; overlay: HTMLCanvasElement; calm: boolean; small: boolean; hooks: StageHooks }

/** Close view of a spacecraft instead of a view of the ground. Angles in degrees around the spacecraft, distance in its lengths. */
export interface CraftShot { platform: Platform; yaw: number; pitch: number; dist: number; size: number }

const LIGHTS: Record<Light, { flat: number; bright: number; saturation: number }> = { sun: { flat: 0, bright: 1, saturation: 1 }, day: { flat: 1, bright: 0.95, saturation: 1 }, dim: { flat: 1, bright: 0.27, saturation: 0.55 } }
const NOON = 300 // 05:00 UTC: midday over western Indonesia
const FOV = 35
const BASE_MAP = '/earth/base-1k.webp'
const TRAIL = { minutes: 16, steps: 32 } // of its orbit drawn behind each satellite
const PLAY = { slow: 7, fast: 42 } // minutes of the day per second: over the archipelago, and elsewhere

export class Stage implements ControlHost {
  pose: Pose = { lon: 116, lat: -1.5, dist: 0.95, bearing: 0, pitch: 0 }
  lens: Lens = { width: 2, height: 2, fov: FOV, offset: [0, 0] }
  readonly calm: boolean
  readonly controls: Controls
  look = { ...LOOK }
  shot: CraftShot | null = null

  private readonly renderer: WebGLRenderer
  private readonly hooks: StageHooks
  private readonly overlay: HTMLCanvasElement
  private readonly pen: CanvasRenderingContext2D
  private readonly scene = new Scene()
  private readonly dummy = new PerspectiveCamera()
  private readonly cam = new CameraUniforms()
  private readonly post: Post
  private readonly earth
  private readonly empty = blackTexture()
  private readonly pictures: Imagery
  private readonly stars
  private readonly fires
  private readonly columns
  private readonly lines
  private readonly swaths
  private readonly crafts
  private readonly small: boolean
  private readonly stop = new AbortController()

  private day = '2026-10-07'
  private minute: number | null = null
  private playing = false
  private light: Light = 'sun'
  private shade = { ...LIGHTS.sun }
  private lightMinute = NOON
  private insets = { left: 0, right: 0, top: 0, bottom: 0 }
  /** Boxes of the panels in front of the globe [x, y, width, height]: no name is written below them. */
  covers: () => Box[] = () => []
  private trip: { at: (t: number) => Pose; from: number; ms: number; done?: () => void } | null = null
  private passes: PassTable = {}
  private shown = new Set<Platform>(PLATFORMS)
  private data: { d: Instances; grid: Grid } | null = null
  private marker: FireHit | null = null
  private pointer: { x: number; y: number } | null = null
  private base: { now: Texture | null; next: Texture | null; mix: number; key: string; abort: AbortController | null } = { now: null, next: null, mix: 0, key: '', abort: null }
  private raf = 0
  private last = 0
  private dpr = 1
  private quality = 1
  private pace = { ms: 16, frames: 0, since: 0 }
  private resting = true
  private placed = false // nobody has asked for a place yet: the start position is not one to report
  private dead = false
  private lit = false // the city lights have arrived
  private whole = false

  constructor({ canvas, overlay, calm, small, hooks }: StageSetup) {
    this.calm = calm
    this.small = small
    this.hooks = hooks
    this.overlay = overlay
    this.pen = overlay.getContext('2d')!
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = LinearSRGBColorSpace // the last pass encodes the picture itself
    this.renderer.autoClear = false
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV
    this.post = new Post(small ? 0 : 4)
    this.earth = earthMaterial({ transmittance: transmittanceTexture(), base: this.empty, lights: this.empty, empty: this.empty })
    this.pictures = new Imagery(this.renderer, small ? [4, 4] : [8, 4], this.invalidate)
    this.stars = createStars(this.cam)
    this.fires = createFires(this.cam)
    this.columns = createColumns(this.cam)
    this.lines = { all: createLines(this.cam, [1, 1, 1, 0.2], 1), nation: createLines(this.cam, [1, 1, 1, 0.7], 1.2), shape: createLines(this.cam, [1, 1, 1, 0.95], 1.8), spot: createLines(this.cam, [1, 1, 1, 0.95], 2.2) }
    this.swaths = Object.fromEntries(PLATFORMS.map((p) => [p, createSwath(this.cam, linearRgb(SENSOR_DARK[p]))])) as Record<Platform, ReturnType<typeof createSwath>>
    this.crafts = Object.fromEntries(PLATFORMS.map((p) => [p, createCraft(this.cam, p)])) as Record<Platform, ReturnType<typeof createCraft>>
    PLATFORMS.forEach((p, i) => this.fires.uniforms.uSensor.value[i].set(...linearRgb(SENSOR_DARK[p])))
    this.assemble()
    this.controls = new Controls(canvas, this)
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.hooks.lost?.() }, { signal: this.stop.signal })
    document.addEventListener('visibilitychange', () => { this.last = 0; this.invalidate() }, { signal: this.stop.signal })
    document.fonts?.ready.then(this.invalidate)
  }

  private assemble() {
    const put = (o: { renderOrder: number }, order: number) => { o.renderOrder = order; this.scene.add(o as Mesh) }
    const body = new Mesh(new SphereGeometry(0.9985, 256, 128), layerMaterial(this.cam, { emits: false, uniforms: {}, transparent: false, depthTest: true, depthWrite: true, colorWrite: false,
      vertexShader: `${PROJECT_GLSL}\nin vec3 position;\nvoid main() { gl_Position = toClip(position); }`, fragmentShader: 'precision highp float;\nlayout(location = 0) out vec4 c;\nvoid main() { c = vec4(0.0); }' }))
    body.frustumCulled = false
    put(fullScreenMesh(this.earth), -10)
    put(body, -5)
    put(this.stars.object, -4)
    for (const p of PLATFORMS) { put(this.swaths[p].object, 10); put(this.crafts[p].object, 60) }
    put(this.lines.all.object, 20)
    put(this.lines.nation.object, 21)
    put(this.lines.shape.object, 22)
    put(this.lines.spot.object, 23)
    this.fires.layers.forEach((m, i) => put(m, 30 + i))
    put(this.columns.object, 40)
  }

  // ---- loading

  /** City lights and stars come after the first picture; none of them blocks it. */
  async loadSky(): Promise<void> {
    const [whole, near] = await Promise.all([loadPicture('/earth/lights-4k.webp', true), loadPicture('/earth/lights-region.webp', false), this.stars.load('/earth/stars.bin')])
    if (this.dead) return
    this.lit = true
    this.earth.uniforms.uLights.value = whole
    this.earth.uniforms.uLightsPatch.value = near
    this.earth.uniforms.uPatchBox.value.set(88, -16, 148, 14)
    this.invalidate()
  }
  async loadCraft(): Promise<void> { await Promise.all(PLATFORMS.map((p) => this.crafts[p].load())); this.invalidate() }

  /** Shows the first of `urls` as soon as it is there and replaces it with the next, sharper one. */
  private async setBase(key: string, load: ((signal: AbortSignal) => Promise<Texture>)[]): Promise<void> {
    if (this.base.key === key) return
    this.base.abort?.abort()
    const abort = new AbortController()
    this.base = { ...this.base, key, abort }
    for (const f of load) {
      const t = await f(abort.signal)
      if (abort.signal.aborted || this.dead) { t.dispose(); return }
      this.crossfade(t)
    }
  }
  private crossfade(t: Texture) {
    if (this.base.next) this.finishFade()
    if (this.base.now) this.base = { ...this.base, next: t, mix: 0 }
    else { this.base.now = t; this.earth.uniforms.uBase.value = t }
    this.invalidate()
  }
  private finishFade() {
    this.base.now?.dispose()
    this.base = { ...this.base, now: this.base.next, next: null, mix: 0 }
    this.earth.uniforms.uBase.value = this.base.now
  }

  /** Daily picture from the satellites, or null for the undated, cloud-free base map. `settled` false while dates are flying by. */
  setPicture(source: ImagerySource | null, settled = true): void {
    const packed = source?.date === '2026-10-07' && source.layers[0].includes('NOAA20')
    const undated = (s: AbortSignal) => loadPicture(BASE_MAP, true, s)
    if (packed) {
      this.setBase('2026-10-07', [(s) => loadPicture('/earth/2026-10-07-global-1k.webp', true, s), (s) => loadPicture('/earth/2026-10-07-global.webp', true, s)]).catch(this.ignoreAbort)
      this.loadPatch()
    } else if (source) {
      const key = `${source.date}|${source.layers.join()}`
      this.setBase(key, [(s) => loadOverview(source, BASE_MAP, s)]).catch((e) => { this.ignoreAbort(e); if (this.base.key === key) this.setBase('undated', [undated]).catch(this.ignoreAbort) })
    } else this.setBase('undated', [undated, (s) => loadPicture('/earth/base-4k.webp', true, s)]).catch(this.ignoreAbort)
    this.patchWanted = packed ? 1 : 0
    this.pictures.floor = packed && !this.small ? 6 : 0
    this.pictures.setSource(source, settled)
    this.invalidate()
  }
  private patchWanted = 0
  private patchAsked = false
  private loadPatch() {
    if (this.patchAsked) return
    this.patchAsked = true
    loadPicture('/earth/2026-10-07-region.webp', false).then((t) => { if (this.dead) { t.dispose(); return } this.earth.uniforms.uPatch.value = t; this.patchReady = true; this.earth.uniforms.uPatchBox.value.set(88, -16, 148, 14); this.invalidate() }).catch(() => { this.patchAsked = false })
  }
  private patchReady = false
  private ignoreAbort = (e: unknown) => { if (!(e instanceof Error) || e.name !== 'AbortError') this.invalidate() } // the previous picture simply stays

  // ---- what is shown

  setFires(d: Instances | null, grid: Grid): void { this.data = d && { d, grid }; this.fires.set(d, grid); this.marker = null; this.invalidate() }
  refreshFires(): void { this.fires.refresh(); this.invalidate() }
  setLayer(layer: 'fires' | 'columns'): void { this.firesOn = layer === 'fires'; this.invalidate() }
  private firesOn = true
  setColumns(cells: ColumnCell[], size: number, max: number, height: number): void { this.columns.set(cells, size, max, height); this.invalidate() }
  /** Highlights one column, by its place in the list given to `setColumns`; -1 for none. */
  pickColumn(index: number): void { if (this.columns.uniforms.uPicked.value !== index + 1) { this.columns.uniforms.uPicked.value = index + 1; this.invalidate() } }
  setColourBy(by: 'energy' | 'sensor'): void { this.fires.uniforms.uBySensor.value = by === 'sensor' ? 1 : 0; this.invalidate() }
  setPasses(passes: PassTable, shown: Iterable<Platform>): void { this.passes = passes; this.shown = new Set(shown); this.invalidate() }
  setOutlines(all: Rings, nation: Rings, shape: Rings): void { this.lines.all.set(all); this.lines.nation.set(nation); this.lines.shape.set(shape); this.invalidate() }
  setSpot(rings: Rings): void { this.lines.spot.set(rings); this.invalidate() }
  setMarker(hit: FireHit | null): void { this.marker = hit; this.invalidate() }
  setLight(light: Light): void { this.light = light; if (this.calm) this.shade = { ...LIGHTS[light] }; this.invalidate() }
  setDay(date: string): void { this.day = date; this.invalidate() }

  /** Null shows the whole day at once, in midday light. */
  setMinute(m: number | null, playing = false): void {
    this.minute = m === null ? null : clamp(m, 0, 1440)
    this.playing = playing && m !== null
    this.hooks.minute?.(this.minute, this.playing)
    this.invalidate()
  }
  get time(): number | null { return this.minute }
  get isPlaying(): boolean { return this.playing }

  /** Free space for the globe: the target moves to the middle of what the panels leave open. */
  setInsets(insets: { left: number; right: number; top: number; bottom: number }): void { this.insets = insets; this.invalidate() }

  /** Share of the screen that the panels leave free, with a margin: for `distanceToFit`. */
  freeShare(): [number, number] {
    const { left, right, top, bottom } = this.insets
    return [Math.max(0.3, 1 - (left + right) / this.lens.width) * 0.92, Math.max(0.3, 1 - (top + bottom) / this.lens.height) * 0.92]
  }

  flyTo(to: Partial<Pose>, ms?: number, done?: () => void): void {
    this.controls.halt()
    this.placed = true
    const target = clampPose({ ...this.pose, bearing: 0, pitch: 0, ...to }), f = flight(this.pose, target)
    if (this.calm || f.length < 1e-3) { this.pose = target; this.trip = null; done?.() }
    else this.trip = { at: f.at, from: 0, ms: ms ?? clamp(900 + f.length * 650, 900, 4200), done }
    this.invalidate()
  }
  get flying(): boolean { return this.trip !== null }
  get viewHeight(): number { return this.lens.height }

  visit(to: Pose, ms?: number): void {
    this.placed = true
    const from = this.trip?.at(1) ?? this.pose, still = Math.abs(from.lon - to.lon) + Math.abs(from.lat - to.lat) < 2e-3 && Math.abs(from.dist / to.dist - 1) < 1e-3 && Math.abs(from.bearing - to.bearing) + Math.abs(from.pitch - to.pitch) < 0.2
    if (still) return
    if (ms === 0) { this.trip = null; this.pose = clampPose(to); this.invalidate() } else this.flyTo(to, ms)
  }

  /** Flies to where a box fits between the panels. */
  showBox([w, s, e, n]: readonly number[], ms?: number): void {
    this.flyTo({ lon: (w + e) / 2, lat: (s + n) / 2, dist: distanceToFit([w, s, e, n], this.lens, this.freeShare()) }, ms)
  }

  // ---- control host

  moved(): void { this.trip = null; this.placed = true; this.hooks.moved?.(); this.invalidate() }
  click(x: number, y: number): void {
    const v = this.view(), hit = this.pick(x, y)
    this.hooks.click?.(hit, groundAt(v, x, y))
  }
  hover(x: number, y: number | null): void {
    this.pointer = y === null ? null : { x, y }
    if (y === null) this.hooks.hover?.(null, 0, 0, null)
    this.invalidate()
  }
  private pick(x: number, y: number): FireHit | null {
    if (!this.data || !this.firesOn || this.shot) return null
    return pickFire(this.data.d, this.data.grid, this.view(), this.pose, x, y, this.minute)
  }

  // ---- drawing

  resize(width: number, height: number, dpr: number): void {
    if (width < 2 || height < 2) return
    this.lens = { ...this.lens, width, height }
    this.dpr = Math.min(dpr, this.small ? 1.75 : 2)
    this.overlay.width = Math.round(width * this.dpr)
    this.overlay.height = Math.round(height * this.dpr)
    this.applyQuality()
    this.moveLens(1)
    this.invalidate()
  }
  private applyQuality() {
    const k = this.dpr * this.quality, w = Math.max(2, Math.round(this.lens.width * k)), h = Math.max(2, Math.round(this.lens.height * k))
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    this.post.setSize(w, h)
  }

  invalidate = (): void => { if (!this.raf && !this.dead && document.visibilityState !== 'hidden') this.raf = requestAnimationFrame(this.frame) }

  private frame = (now: number): void => {
    this.raf = 0
    if (this.dead) return
    const gap = now - this.last, dt = this.last && gap < 250 ? gap : 16
    this.last = now
    const travelling = [this.travel(now), this.controls.advance(dt), this.moveLens(1 - Math.exp(-dt / 140))].some(Boolean)
    const busy = [travelling, this.tick(dt), this.relight(dt), this.fadeBase(dt)].some(Boolean)
    const view = this.view(), loading = this.pictures.update(view, [this.pose.lon, this.pose.lat], this.dpr * this.quality, now, dt)
    this.draw(view)
    if (!this.whole && this.lit && this.base.now && this.data) { this.whole = true; this.hooks.whole?.() }
    this.hooks.imagery?.(this.pictures.status)
    if (this.pointer && !travelling) { const { x, y } = this.pointer; this.pointer = null; this.hooks.hover?.(this.pick(x, y), x, y, groundAt(view, x, y)) }
    if (travelling) this.resting = false
    else if (!this.resting) { this.resting = true; if (this.placed) this.hooks.settled?.(this.pose) }
    this.adapt(gap, busy)
    if (busy || loading) this.invalidate()
  }

  /** Lowers the resolution while a slow graphics chip has to keep up with motion, and restores it when the picture rests. */
  private adapt(gap: number, busy: boolean) {
    if (!busy) {
      this.pace.frames = 0
      if (this.quality < 1) { this.quality = 1; this.applyQuality(); this.invalidate() }
      return
    }
    if (gap > 250) return
    this.pace = { ...this.pace, ms: this.pace.ms * 0.88 + gap * 0.12, frames: this.pace.frames + 1 }
    if (this.pace.frames > 14 && this.pace.ms > 25 && this.quality > 0.45) {
      this.quality = Math.max(0.45, this.quality * 0.78)
      this.pace = { ms: 16, frames: 0, since: 0 }
      this.applyQuality()
    }
  }

  private travel(now: number): boolean {
    if (!this.trip) return false
    if (!this.trip.from) this.trip.from = now
    const t = clamp((now - this.trip.from) / this.trip.ms, 0, 1), done = this.trip.done
    this.pose = this.trip.at(t)
    if (t >= 1) { this.trip = null; done?.() }
    return true
  }

  private moveLens(k: number): boolean {
    const { left, right, top, bottom } = this.insets, to = [(left - right) / this.lens.width, (bottom - top) / this.lens.height], [x, y] = this.lens.offset
    if (Math.abs(to[0] - x) + Math.abs(to[1] - y) < 5e-4) return false
    const s = this.calm ? 1 : k
    this.lens = { ...this.lens, offset: [x + (to[0] - x) * s, y + (to[1] - y) * s] }
    return true
  }

  /** Playback: slow while a satellite can see the archipelago, fast in between. */
  private tick(dt: number): boolean {
    if (!this.playing || this.minute === null) return false
    const m = this.minute, near = PLATFORMS.some((p) => this.shown.has(p) && (this.passes[p] ?? []).some((q) => m > q.t - 6 && m < q.t + 6))
    const next = m + ((near ? PLAY.slow : PLAY.fast) * dt) / 1000
    this.minute = Math.min(1440, next)
    if (next >= 1440) this.playing = false
    this.hooks.minute?.(this.minute, this.playing)
    return this.playing
  }

  private relight(dt: number): boolean {
    const to = LIGHTS[this.light], k = this.calm ? 1 : 1 - Math.exp(-dt / 160), minute = this.minute ?? NOON
    const near = Math.abs(to.flat - this.shade.flat) + Math.abs(to.bright - this.shade.bright) + Math.abs(to.saturation - this.shade.saturation) < 4e-3
    this.shade = near ? { ...to } : { flat: this.shade.flat + (to.flat - this.shade.flat) * k, bright: this.shade.bright + (to.bright - this.shade.bright) * k, saturation: this.shade.saturation + (to.saturation - this.shade.saturation) * k }
    const gap = minute - this.lightMinute, jump = this.minute === null && Math.abs(gap) > 1 && !this.calm
    this.lightMinute = jump ? this.lightMinute + gap * k : minute
    const u = this.earth.uniforms, patch = this.patchReady ? this.patchWanted : 0
    const step = patch - u.uPatchMix.value
    u.uPatchMix.value = Math.abs(step) < 0.01 ? patch : u.uPatchMix.value + step * k
    return !near || jump || Math.abs(step) >= 0.01
  }

  private fadeBase(dt: number): boolean {
    const u = this.earth.uniforms
    if (!this.base.next) { u.uBaseMix.value = 0; return false }
    this.base.mix = this.calm ? 1 : this.base.mix + dt / 420
    if (this.base.mix >= 1) this.finishFade()
    u.uBaseNext.value = this.base.next ?? this.base.now
    u.uBaseMix.value = this.base.next ? this.base.mix : 0
    return this.base.next !== null
  }

  private craftNow(p: Platform, m = this.minute ?? this.lightMinute): { f: CraftFrame; at: Vec3 } | null {
    const f = craftAt(this.passes[p] ?? [], ORBITS[p], m)
    return f && { f, at: craftPosition(p, f) }
  }
  private trail(p: Platform): Vec3[] {
    const now = this.minute ?? this.lightMinute
    return Array.from({ length: TRAIL.steps + 1 }, (_, i) => this.craftNow(p, now - TRAIL.minutes * (1 - i / TRAIL.steps))?.at).filter((v) => v !== undefined)
  }

  view(): View {
    const s = this.shot, c = s && this.craftNow(s.platform)
    return s && c ? shotView(s, c, this.lens) : viewOf(this.pose, this.lens)
  }

  private get utc(): number { return Date.parse(`${this.day}T00:00:00Z`) + this.lightMinute * 60000 }

  private draw(v: View): void {
    const alt = length(v.eye) - 1, near = this.shot ? 0.004 : clamp(alt * 0.25, 2e-4, 0.02), far = length(v.eye) + 1.4
    const k = this.dpr * this.quality, w = Math.round(this.lens.width * k), h = Math.round(this.lens.height * k)
    const real = toVec(...subsolarPoint(this.utc)), flat = this.shade.flat, sun = flat > 0 ? normalize(add(scale(real, 1 - flat), scale(normalize(v.eye), flat * 1.5))) : real
    this.cam.write(v, w, h, near, far)
    const day = clamp((dot(normalize(v.eye), sun) + 0.15) / 0.5, 0, 1), u = this.earth.uniforms
    u.uEye.value.set(...v.eye); u.uRight.value.set(...v.right); u.uUp.value.set(...v.up); u.uBack.value.set(...v.back)
    u.uLens.value.set(v.focal[0], v.focal[1], v.lens.offset[0], v.lens.offset[1])
    u.uSun.value.set(...sun)
    u.uFlat.value = flat; u.uBright.value = this.shade.bright; u.uSaturation.value = this.shade.saturation
    u.uHaze.value = this.look.haze * (0.35 + 0.65 * this.shade.bright)
    u.uSunDisk.value = 1 - flat
    this.pictures.writeUniforms(u.uWin.value)
    const [t0, t1, t2] = this.pictures.textures
    u.uWin0.value = t0; u.uWin1.value = t1; u.uWin2.value = t2; u.uMask.value = this.pictures.mask
    u.uWinSize.value.set(...this.pictures.size)
    this.post.exposure = (1.5 - 0.32 * day) * this.look.exposure
    this.post.bloom = this.look.bloom * (0.42 - 0.27 * day * this.shade.bright)
    this.stars.update(this.utc, k, this.look.stars * (1 - 0.72 * day * this.shade.bright))
    this.drawFires(k)
    const tags = this.drawCraft(v, real)
    this.renderer.setRenderTarget(this.post.scene)
    this.renderer.clear(false, true, false)
    this.renderer.render(this.scene, this.dummy)
    this.post.render(this.renderer)
    this.annotate(v, tags)
  }

  private drawFires(k: number) {
    const f = this.fires.uniforms, zoom = clamp(0.75 + 0.35 / Math.sqrt(Math.max(0.05, this.pose.dist)), 0.9, 2)
    this.fires.show(this.firesOn && !!this.data && this.data.d.n > 0 && this.look.fires > 0)
    this.columns.object.visible = !this.firesOn
    f.uNow.value = this.minute === null ? 1e6 : this.minute * 30
    f.uFresh.value = this.minute === null ? 0 : 1
    f.uSize.value = k * zoom * this.look.fireSize * clamp(this.lens.width / 900, 0.62, 1)
    f.uGain.value = this.look.fires * (0.8 + 0.5 * this.shade.bright)
    const { all, nation, shape, spot } = this.lines, part = shape.size > 0 // a part of the country is chosen: the national border steps back
    for (const l of [all, nation, shape, spot]) l.object.visible = l.size > 0 && this.look.lines > 0.01
    nation.uniforms.uColor.value.w = (part ? 0.34 : 0.7) * this.look.lines
    shape.uniforms.uColor.value.w = 0.95 * this.look.lines
    spot.uniforms.uColor.value.w = this.look.lines
    for (const [l, px] of [[all, 0.9], [nation, part ? 0.9 : 1.15], [shape, 1.9], [spot, 2.4]] as const) l.uniforms.uWidth.value = Math.max(1, px * k)
    all.uniforms.uColor.value.w = 0.42 * this.look.lines * clamp((this.pose.dist - 0.05) / 0.15, 0, 1) * clamp(2.4 - this.pose.dist, 0.4, 1)
  }

  private drawCraft(v: View, sun: Vec3): CraftTag[] {
    const tags: CraftTag[] = []
    for (const p of PLATFORMS) {
      const on = this.shot ? this.shot.platform === p : this.minute !== null && this.shown.has(p) && this.look.craftPx > 0, c = on ? this.craftNow(p) : null
      this.swaths[p].update(p, this.passes[p] ?? [], this.minute ?? this.lightMinute, c && !this.shot ? this.look.swath : 0)
      if (!c) { this.crafts[p].hide(); continue }
      const d = length([c.at[0] - v.eye[0], c.at[1] - v.eye[1], c.at[2] - v.eye[2]])
      const size = this.shot ? this.shot.size : ((this.look.craftPx * 2) / (v.focal[1] * this.lens.height)) * d
      this.crafts[p].place(c.f, c.at, size, sun, this.shot ? 0 : 0.16)
      if (!this.shot) tags.push({ name: SENSOR_NAME[p], at: c.at, colour: SENSOR_DARK[p], trail: this.trail(p) })
    }
    return tags
  }

  private annotate(view: View, craft: CraftTag[]) {
    const m = this.marker, pixel = degreesPerPixel(this.pose, this.lens)
    drawLabels(this.pen, { view, dist: this.shot ? 9 : this.pose.dist, dpr: this.dpr, covers: this.covers(), places: this.look.places && !this.shot, bright: this.shade.bright > 0.6, craft,
      marker: m && { lon: m.lon, lat: m.lat, radius: ((m.scanKm / 2 / 6371) * DEG) / pixel + 5 } })
  }

  dispose(): void {
    this.dead = true
    cancelAnimationFrame(this.raf)
    this.stop.abort()
    this.base.abort?.abort()
    this.controls.dispose()
    this.pictures.dispose()
    for (const l of [this.stars, this.fires, this.columns, ...Object.values(this.lines), ...Object.values(this.swaths), ...Object.values(this.crafts)]) l.dispose()
    for (const t of [this.base.now, this.base.next, this.empty, this.earth.uniforms.uLights.value, this.earth.uniforms.uLightsPatch.value, this.earth.uniforms.uPatch.value, this.earth.uniforms.uTransmittance.value]) (t as Texture | null)?.dispose()
    this.earth.dispose()
    this.post.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss() // browsers allow only a few live contexts per page
  }
}

/** Camera that circles a spacecraft: yaw 0 looks along the flight from behind, pitch above zero looks down on the Earth. */
function shotView(s: CraftShot, c: { f: CraftFrame; at: Vec3 }, lens: Lens): View {
  const up = c.f.down, a = (s.yaw * Math.PI) / 180, e = (s.pitch * Math.PI) / 180
  const out = add(scale(add(scale(c.f.ahead, -Math.cos(a)), scale(c.f.side, Math.sin(a))), Math.cos(e)), scale(up, Math.sin(e)))
  const right = normalize(cross(up, out)), fy = 1 / Math.tan((lens.fov * Math.PI) / 360)
  return { eye: add(c.at, scale(out, s.dist * s.size)), back: out, right, up: cross(out, right), focal: [(fy * lens.height) / lens.width, fy], lens }
}
