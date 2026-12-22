// Mouse, touch and keyboard for the globe. Changes the pose through a small host interface and knows nothing about drawing.
import { clamp } from '../record/geo'
import { clampPose, degreesPerPixel, dragGround, groundAt, viewOf, zoomAt, type Lens, type Pose } from './camera'

export interface ControlHost {
  pose: Pose
  readonly lens: Lens
  readonly calm: boolean // reduced motion: no gliding
  moved(): void // the visitor changed the view
  click(x: number, y: number): void
  hover(x: number, y: number | null): void
}

const GLIDE_MS = 320
const KEY_STEP = 90 // pixels per key press

export class Controls {
  enabled = true
  private readonly el: HTMLElement
  private readonly host: ControlHost
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private grab: [number, number] | null = null
  private down = { x: 0, y: 0, t: 0, moved: false, turn: false }
  private speed = { lon: 0, lat: 0, t: 0 }
  private zoom = { left: 0, x: 0, y: 0 } // logarithmic zoom still to be applied
  private readonly stop = new AbortController()

  constructor(el: HTMLElement, host: ControlHost) {
    this.el = el
    this.host = host
    const o = { signal: this.stop.signal }
    el.addEventListener('pointerdown', this.onDown, o)
    el.addEventListener('pointermove', this.onMove, o)
    el.addEventListener('pointerup', this.onUp, o)
    el.addEventListener('pointercancel', this.onUp, o)
    el.addEventListener('pointerleave', () => { if (!this.pointers.size) host.hover(0, null) }, o)
    el.addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault() }, o)
    el.addEventListener('wheel', this.onWheel, { ...o, passive: false })
    el.addEventListener('dblclick', (e) => { if (this.enabled) this.zoomBy(e.shiftKey ? 0.8 : -0.8, ...this.at(e)) }, o)
    el.addEventListener('keydown', this.onKey, o)
  }

  private at(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.el.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  private set(p: Pose) { this.host.pose = clampPose(p); this.host.moved() }
  private ground(x: number, y: number) { return groundAt(viewOf(this.host.pose, this.host.lens), x, y) }

  zoomBy(amount: number, x: number, y: number) {
    this.zoom = { left: clamp(this.zoom.left + amount, -3, 3), x, y }
    this.host.moved()
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return
    const [x, y] = this.at(e)
    this.el.setPointerCapture(e.pointerId)
    this.pointers.set(e.pointerId, { x, y })
    this.speed = { lon: 0, lat: 0, t: 0 }
    this.grab = this.ground(x, y)
    if (this.pointers.size === 1) this.down = { x, y, t: performance.now(), moved: false, turn: e.button === 2 || e.ctrlKey || e.metaKey || e.button === 1 }
    else this.down.moved = true
  }

  private onMove = (e: PointerEvent) => {
    if (!this.enabled) return
    const [x, y] = this.at(e), old = this.pointers.get(e.pointerId)
    if (!old) { if (e.pointerType === 'mouse') this.host.hover(x, y); return }
    if (this.pointers.size === 2) this.pinch(e.pointerId, old, { x, y })
    else {
      if (!this.down.moved && Math.hypot(x - this.down.x, y - this.down.y) < 5) return
      if (!this.down.moved) { this.down.moved = true; this.host.hover(0, null) }
      if (this.down.turn) this.turn((x - old.x) * 0.28, (old.y - y) * 0.22)
      else this.pan(old, { x, y })
    }
    this.pointers.set(e.pointerId, { x, y })
  }

  private turn(bearing: number, pitch: number) {
    const p = this.host.pose
    this.set({ ...p, bearing: p.bearing + bearing, pitch: p.pitch + pitch })
  }

  private pan(from: { x: number; y: number }, to: { x: number; y: number }) {
    const p = this.host.pose, now = this.ground(to.x, to.y)
    let q: Pose
    if (this.grab && now) q = dragGround(p, this.grab, now)
    else { // beside the Earth: turn it like a ball
      const k = degreesPerPixel({ ...p, dist: Math.min(p.dist, 1.6) }, this.host.lens), b = (p.bearing * Math.PI) / 180, dx = from.x - to.x, dy = to.y - from.y
      q = clampPose({ ...p, lon: p.lon + k * (dx * Math.cos(b) + dy * Math.sin(b)), lat: p.lat + k * (dy * Math.cos(b) - dx * Math.sin(b)) })
      this.grab = null
    }
    const t = performance.now(), dt = Math.max(1, t - (this.speed.t || t - 16))
    const lon = ((q.lon - p.lon + 540) % 360) - 180
    this.speed = { lon: this.speed.lon * 0.6 + (lon / dt) * 0.4, lat: this.speed.lat * 0.6 + ((q.lat - p.lat) / dt) * 0.4, t }
    this.set(q)
  }

  private pinch(id: number, old: { x: number; y: number }, now: { x: number; y: number }) {
    const other = [...this.pointers].find(([k]) => k !== id)![1], p = this.host.pose
    const before = Math.hypot(old.x - other.x, old.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y)
    const mx = (now.x + other.x) / 2, my = (now.y + other.y) / 2
    const angle = Math.atan2(now.y - other.y, now.x - other.x) - Math.atan2(old.y - other.y, old.x - other.x)
    const dy = now.y - old.y, level = Math.abs(old.y - other.y) < 0.6 * Math.abs(old.x - other.x) && Math.abs(after / before - 1) < 0.02 // both fingers side by side, moving up or down: tilt
    let q = before > 10 ? zoomAt(p, this.host.lens, before / after, mx, my) : p
    q = { ...q, bearing: q.bearing - (((angle * 180) / Math.PI + 540) % 360 - 180), pitch: q.pitch - (level ? dy * 0.12 : 0) }
    if (!level) {
      const v = viewOf(q, this.host.lens), a = groundAt(v, (old.x + other.x) / 2, (old.y + other.y) / 2), b = groundAt(v, mx, my)
      if (a && b) q = dragGround(q, a, b)
    }
    this.set(q)
  }

  private onUp = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return
    if (this.pointers.size === 1) { // one finger stays: carry on panning from there
      const p = [...this.pointers.values()][0]
      this.grab = this.ground(p.x, p.y)
      return
    }
    if (!this.down.moved && e.type === 'pointerup' && performance.now() - this.down.t < 600) this.host.click(...this.at(e))
    if (this.host.calm || performance.now() - this.speed.t > 60) this.speed = { lon: 0, lat: 0, t: 0 }
    if (this.speed.lon || this.speed.lat) this.host.moved()
  }

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return
    e.preventDefault()
    const lines = e.deltaMode === 1 ? 32 : 1
    if (e.shiftKey) { this.turn((e.deltaX || e.deltaY) * 0.06, 0); return }
    this.zoomBy(clamp(e.deltaY * lines, -240, 240) * (e.ctrlKey ? 0.009 : 0.0022), ...this.at(e))
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.enabled || e.altKey || e.metaKey) return
    const { lens, pose } = this.host, k = degreesPerPixel(pose, lens) * KEY_STEP, b = (pose.bearing * Math.PI) / 180
    const pan = (right: number, up: number) => this.set({ ...pose, lon: pose.lon + (k * (right * Math.cos(b) + up * Math.sin(b))) / Math.max(0.2, Math.cos((pose.lat * Math.PI) / 180)), lat: pose.lat + k * (up * Math.cos(b) - right * Math.sin(b)) })
    const cx = ((1 + lens.offset[0]) / 2) * lens.width, cy = ((1 - lens.offset[1]) / 2) * lens.height
    const act: Record<string, () => void> = {
      ArrowLeft: () => (e.shiftKey ? this.turn(-10, 0) : pan(-1, 0)), ArrowRight: () => (e.shiftKey ? this.turn(10, 0) : pan(1, 0)),
      ArrowUp: () => (e.shiftKey ? this.turn(0, 6) : pan(0, 1)), ArrowDown: () => (e.shiftKey ? this.turn(0, -6) : pan(0, -1)),
      '+': () => this.zoomBy(-0.5, cx, cy), '=': () => this.zoomBy(-0.5, cx, cy), '-': () => this.zoomBy(0.5, cx, cy),
      n: () => this.set({ ...pose, bearing: 0, pitch: 0 }),
      Enter: () => this.host.click(cx, cy),
    }
    if (!act[e.key]) return
    e.preventDefault()
    act[e.key]()
  }

  /** Continues zooming and gliding; returns true while there is something left. */
  advance(dt: number): boolean {
    let busy = false
    if (Math.abs(this.zoom.left) > 0.002) {
      const step = this.host.calm ? this.zoom.left : this.zoom.left * (1 - Math.exp(-dt / 70))
      this.host.pose = zoomAt(this.host.pose, this.host.lens, Math.exp(step), this.zoom.x, this.zoom.y)
      this.zoom.left -= step
      busy = true
    } else this.zoom.left = 0
    if (!this.pointers.size && (this.speed.lon || this.speed.lat)) {
      const k = Math.exp(-dt / GLIDE_MS), p = this.host.pose
      this.host.pose = clampPose({ ...p, lon: p.lon + this.speed.lon * dt, lat: p.lat + this.speed.lat * dt })
      this.speed = { lon: this.speed.lon * k, lat: this.speed.lat * k, t: this.speed.t }
      if (Math.hypot(this.speed.lon, this.speed.lat) * 1000 < degreesPerPixel(p, this.host.lens) * 4) this.speed = { lon: 0, lat: 0, t: 0 }
      busy = true
    }
    return busy
  }

  cursor(shape: string) { if (this.el.style.cursor !== shape) this.el.style.cursor = shape }
  halt() { this.zoom.left = 0; this.speed = { lon: 0, lat: 0, t: 0 } }
  dispose() { this.stop.abort() }
}
