// Lines on the ground with a constant width on screen: region outlines and circles.
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector4 } from 'three'
import { EARTH_KM, add, cross, normalize, scale, toVec, toLonLat } from '../record/geo'
import { EVERYWHERE, PROJECT_GLSL, layerMaterial, type CameraUniforms } from './space'

const VERTEX = /* glsl */ `${PROJECT_GLSL}
in vec2 corner; // x: 0 start, 1 end; y: side
in vec4 ends; // longitude and latitude of both ends
uniform float uWidth;
out float vSide, vFade;
void main() {
  vec3 a = onSphere(ends.xy), b = onSphere(ends.zw);
  gl_Position = NOWHERE; vSide = 0.0; vFade = 0.0;
  if (min(facing(a), facing(b)) <= 0.0) return;
  vec4 ca = toClip(a), cb = toClip(b);
  if (ca.w < 1e-5 || cb.w < 1e-5) return;
  vec2 pa = ca.xy / ca.w * uScreen.xy * 0.5, pb = cb.xy / cb.w * uScreen.xy * 0.5, d = pb - pa;
  float len = max(length(d), 1e-4);
  d /= len;
  float w = uWidth * 0.5 + 1.75; // room for the dark rim that keeps the line readable on cloud
  vec4 c = corner.x < 0.5 ? ca : cb;
  vec2 shift = vec2(-d.y, d.x) * corner.y * w + d * (corner.x * 2.0 - 1.0) * uWidth * 0.35;
  gl_Position = c + vec4(shift * 2.0 / uScreen.xy * c.w, 0.0, 0.0);
  vSide = corner.y * w;
  vFade = smoothstep(0.0, 0.15, min(slant(a), slant(b)));
}`
const FRAGMENT = /* glsl */ `
precision highp float;
in float vSide, vFade;
uniform vec4 uColor;
uniform float uWidth;
layout(location = 0) out vec4 outColor;
void main() {
  float line = clamp(uWidth * 0.5 + 0.5 - abs(vSide), 0.0, 1.0), rim = clamp(uWidth * 0.5 + 1.5 - abs(vSide), 0.0, 1.0) * 0.32;
  float a = uColor.a * vFade;
  outColor = vec4(uColor.rgb * line * a, max(line, rim) * a);
}`

/** Rings as flat [lon, lat, lon, lat, ...] lists. */
export type Rings = readonly (readonly number[])[]

export function segmentsOf(rings: Rings): Float32Array {
  const n = rings.reduce((s, r) => s + Math.max(0, r.length / 2 - 1), 0), out = new Float32Array(n * 4)
  let k = 0
  for (const r of rings) for (let i = 0; i + 3 < r.length; i += 2) { out.set([r[i], r[i + 1], r[i + 2], r[i + 3]], k); k += 4 }
  return out
}

/** Circle of `km` around a point, as one ring. */
export function circleRing(lon: number, lat: number, km: number, steps = 96): number[] {
  const c = toVec(lon, lat), a = normalize(Math.abs(c[2]) > 0.9 ? cross(c, [1, 0, 0]) : cross(c, [0, 0, 1])), b = cross(c, a), r = km / EARTH_KM
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI
    return toLonLat(add(scale(c, Math.cos(r)), scale(add(scale(a, Math.cos(t)), scale(b, Math.sin(t))), Math.sin(r))))
  }).flat()
}

export function createLines(camera: CameraUniforms, colour: [number, number, number, number], width: number) {
  const uniforms = { uColor: { value: new Vector4(...colour) }, uWidth: { value: width } }
  const material = layerMaterial(camera, { vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, emits: false })
  const mesh = new Mesh(new InstancedBufferGeometry(), material)
  mesh.frustumCulled = false
  mesh.visible = false
  return {
    object: mesh,
    uniforms,
    set(rings: Rings) {
      mesh.geometry.dispose()
      const seg = segmentsOf(rings), g = new InstancedBufferGeometry()
      g.setAttribute('corner', new BufferAttribute(new Float32Array([0, -1, 1, -1, 1, 1, 0, 1]), 2))
      g.setIndex([0, 1, 2, 0, 2, 3])
      g.setAttribute('ends', new InstancedBufferAttribute(seg, 4))
      g.instanceCount = seg.length / 4
      g.boundingSphere = EVERYWHERE
      mesh.geometry = g
      mesh.visible = seg.length > 0
    },
    dispose() { mesh.geometry.dispose(); material.dispose() },
  }
}
