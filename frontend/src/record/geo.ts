// Small vector and spherical helpers. Earth-fixed frame: x towards 0°E, y towards 90°E, z towards the north pole. Unit sphere.
export type Vec3 = [number, number, number]
export const RAD = Math.PI / 180
export const DEG = 180 / Math.PI
export const EARTH_KM = 6371.0088
export const KM_AROUND = 2 * Math.PI * EARTH_KM
/** Size of a pixel on a Web Mercator map whose whole world is `scale` pixels wide. */
export const kmPerPixel = (scale: number, lat: number) => (KM_AROUND * Math.cos(lat * RAD)) / scale

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1))
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180

export function toVec(lon: number, lat: number): Vec3 {
  const lo = lon * RAD, la = lat * RAD, c = Math.cos(la)
  return [c * Math.cos(lo), c * Math.sin(lo), Math.sin(la)]
}

export function toLonLat(v: Vec3): [number, number] {
  return [Math.atan2(v[1], v[0]) * DEG, Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG]
}

/** Great-circle distance in km. */
export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const a = toVec(lon1, lat1), b = toVec(lon2, lat2)
  return Math.atan2(length(cross(a, b)), dot(a, b)) * EARTH_KM
}

/** Point where the sun is overhead (degrees), from the low-precision solar formulas of the Astronomical Almanac (about 0.01°). */
export function subsolarPoint(utcMs: number): [number, number] {
  const n = utcMs / 86400000 + 2440587.5 - 2451545
  const g = (357.528 + 0.9856003 * n) * RAD
  const l = 280.46 + 0.9856474 * n
  const lambda = (l + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const eps = (23.439 - 0.0000004 * n) * RAD
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) * DEG
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) * DEG
  const gmst = 280.46061837 + 360.98564736629 * n
  return [wrapLon(ra - gmst), dec]
}

/** Circle of `km` around a point, as one ring. */
export function circleRing(lon: number, lat: number, km: number, steps = 96): number[] {
  const c = toVec(lon, lat), a = normalize(Math.abs(c[2]) > 0.9 ? cross(c, [1, 0, 0]) : cross(c, [0, 0, 1])), b = cross(c, a), r = km / EARTH_KM
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI
    return toLonLat(add(scale(c, Math.cos(r)), scale(add(scale(a, Math.cos(t)), scale(b, Math.sin(t))), Math.sin(r))))
  }).flat()
}
