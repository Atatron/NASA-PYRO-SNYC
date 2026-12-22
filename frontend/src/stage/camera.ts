// The camera of the globe: a target on the ground, a distance to it, a compass bearing and a tilt. Pure maths, no WebGL.
// Lengths are in Earth radii, angles in degrees unless a name says otherwise.
import { DEG, RAD, add, clamp, cross, dot, length, normalize, scale, toLonLat, toVec, wrapLon, type Vec3 } from '../record/geo'

export interface Pose { lon: number; lat: number; dist: number; bearing: number; pitch: number }
export interface Lens {
  width: number // CSS pixels
  height: number
  fov: number // vertical field of view
  offset: [number, number] // where the target sits on screen, in normalized device coordinates
}

export const MIN_DIST = 0.0012 // about 8 km
export const MAX_DIST = 6
export const MAX_PITCH = 78

export interface View {
  eye: Vec3
  right: Vec3
  up: Vec3
  back: Vec3 // away from the viewing direction
  focal: [number, number] // x and y scale of the projection
  lens: Lens
}

export function clampPose(p: Pose): Pose {
  return { lon: wrapLon(p.lon), lat: clamp(p.lat, -85, 85), dist: clamp(p.dist, MIN_DIST, MAX_DIST), bearing: wrapLon(p.bearing), pitch: clamp(p.pitch, 0, MAX_PITCH) }
}

export function viewOf(p: Pose, lens: Lens): View {
  const up = toVec(p.lon, p.lat)
  const east: Vec3 = [-Math.sin(p.lon * RAD), Math.cos(p.lon * RAD), 0], north = cross(up, east)
  const b = p.bearing * RAD, t = p.pitch * RAD
  const ahead = add(scale(north, Math.cos(b)), scale(east, Math.sin(b)))
  const back = add(scale(up, Math.cos(t)), scale(ahead, -Math.sin(t)))
  const fy = 1 / Math.tan((lens.fov * RAD) / 2)
  return {
    eye: add(up, scale(back, p.dist)), back, right: cross(ahead, up), up: add(scale(ahead, Math.cos(t)), scale(up, Math.sin(t))),
    focal: [(fy * lens.height) / lens.width, fy], lens,
  }
}

/** Screen position in CSS pixels and the distance in front of the camera; null behind it. */
export function project(v: View, p: Vec3): [number, number, number] | null {
  const d: Vec3 = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]]
  const z = -dot(d, v.back)
  if (z <= 1e-9) return null
  const x = (dot(d, v.right) * v.focal[0]) / z + v.lens.offset[0], y = (dot(d, v.up) * v.focal[1]) / z + v.lens.offset[1]
  return [((x + 1) / 2) * v.lens.width, ((1 - y) / 2) * v.lens.height, z]
}

export function rayAt(v: View, x: number, y: number): Vec3 {
  const nx = ((x / v.lens.width) * 2 - 1 - v.lens.offset[0]) / v.focal[0], ny = (1 - (y / v.lens.height) * 2 - v.lens.offset[1]) / v.focal[1]
  return normalize(add(add(scale(v.right, nx), scale(v.up, ny)), scale(v.back, -1)))
}

/** First point of the unit sphere on the ray, or null when it misses the Earth. */
export function hitSphere(eye: Vec3, dir: Vec3): Vec3 | null {
  const b = dot(eye, dir), c = dot(eye, eye) - 1, h = b * b - c
  if (h < 0 || b >= 0) return null
  return add(eye, scale(dir, c / (-b + Math.sqrt(h)))) // this form keeps its precision close to the ground
}

/** Longitude and latitude under a screen position, or null when it is beside the Earth. */
export function groundAt(v: View, x: number, y: number): [number, number] | null {
  const p = hitSphere(v.eye, rayAt(v, x, y))
  return p && toLonLat(p)
}

/** Whether a point on or above the ground is in front of the horizon. */
export function isVisible(v: View, p: Vec3): boolean {
  const d: Vec3 = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]], len = length(d)
  const hit = hitSphere(v.eye, scale(d, 1 / len))
  return !hit || length([hit[0] - v.eye[0], hit[1] - v.eye[1], hit[2] - v.eye[2]]) > len - 1e-4
}

/** Degrees of arc covered by one CSS pixel at the target. */
export function degreesPerPixel(p: Pose, lens: Lens): number {
  return ((2 * Math.tan((lens.fov * RAD) / 2) * p.dist) / lens.height) * DEG
}

/** Moves the target so that ground point `from` ends up under the screen position where `to` was seen. */
export function dragGround(p: Pose, from: [number, number], to: [number, number]): Pose {
  return clampPose({ ...p, lon: p.lon + wrapLon(from[0] - to[0]), lat: p.lat + from[1] - to[1] })
}

/** Zooms by `factor` and keeps the ground point under (x, y) in place. */
export function zoomAt(p: Pose, lens: Lens, factor: number, x: number, y: number): Pose {
  const next = clampPose({ ...p, dist: p.dist * factor })
  const before = groundAt(viewOf(p, lens), x, y)
  if (!before) return next
  let q = next
  for (let i = 0; i < 3; i++) { // the ground shifts with latitude, so the correction is repeated
    const now = groundAt(viewOf(q, lens), x, y)
    if (!now) return next
    q = dragGround(q, before, now)
  }
  return q
}

/** Distance at which a box of `width` x `height` degrees fits into the free part of the screen. */
export function distanceToFit(bbox: readonly number[], lens: Lens, free: [number, number] = [0.8, 0.8]): number {
  const [w, s, e, n] = bbox, lat = clamp((s + n) / 2, -80, 80)
  const halfX = Math.sin(Math.min(80, ((e - w) / 2) * Math.cos(lat * RAD)) * RAD), halfY = Math.sin(Math.min(80, (n - s) / 2) * RAD)
  const tan = Math.tan((lens.fov * RAD) / 2), aspect = lens.width / lens.height
  const sag = 1 - Math.sqrt(1 - Math.min(0.9, Math.max(halfX, halfY)) ** 2) // the edges of the box curve away
  return clamp(Math.max(halfX / (tan * aspect * free[0]), halfY / (tan * free[1])) - sag, MIN_DIST * 4, MAX_DIST)
}

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const w = Math.acos(clamp(dot(a, b), -1, 1))
  if (w < 1e-6) return b
  return add(scale(a, Math.sin((1 - t) * w) / Math.sin(w)), scale(b, Math.sin(t * w) / Math.sin(w)))
}

/**
 * Flight between two poses. Follows van Wijk & Nuij (2003): the path rises just enough that the ground passes at an even
 * speed. Returns the pose at 0..1 and the length of the path, from which a duration follows.
 */
export function flight(a: Pose, b: Pose, rho = 1.35): { at: (t: number) => Pose; length: number } {
  const va = toVec(a.lon, a.lat), vb = toVec(b.lon, b.lat), u = Math.acos(clamp(dot(va, vb), -1, 1))
  const w0 = a.dist, w1 = b.dist
  const turn = wrapLon(b.bearing - a.bearing)
  const rest = (k: number) => ({ bearing: wrapLon(a.bearing + turn * smooth(k)), pitch: lerp(a.pitch, b.pitch, smooth(k)) })
  if (u < 1e-4) {
    const len = Math.abs(Math.log(w1 / w0)) / rho
    return { length: len, at: (t) => { const k = smooth(clamp(t, 0, 1)); const [lon, lat] = toLonLat(slerp(va, vb, k)); return { lon, lat, dist: w0 * Math.exp(Math.log(w1 / w0) * k), ...rest(t) } } }
  }
  const b0 = (w1 * w1 - w0 * w0 + rho ** 4 * u * u) / (2 * w0 * rho * rho * u), b1 = (w1 * w1 - w0 * w0 - rho ** 4 * u * u) / (2 * w1 * rho * rho * u)
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (r1 - r0) / rho
  return {
    length: Math.abs(S),
    at: (t) => {
      const k = smooth(clamp(t, 0, 1)), s = k * S
      const along = (w0 / (rho * rho * u)) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0))
      const [lon, lat] = toLonLat(slerp(va, vb, clamp(along, 0, 1)))
      return { lon, lat, dist: Math.min(MAX_DIST, (w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0)), ...rest(clamp(t, 0, 1)) }
    },
  }
}
