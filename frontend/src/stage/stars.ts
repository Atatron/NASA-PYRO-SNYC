// 9,096 stars of the Yale Bright Star Catalogue at their true positions, brightness and colour.
import { BufferAttribute, BufferGeometry, Points } from 'three'
import { RAD } from '../record/geo'
import { gunzip } from '../record/format'
import { download } from '../net'
import { EVERYWHERE, PROJECT_GLSL, layerMaterial, type CameraUniforms } from './space'

export interface StarTable { n: number; dir: Float32Array; mag: Float32Array; colour: Float32Array }

/** Columns: right ascension (u16), declination (i16), magnitude (u8), B-V colour index (u8); equinox J2000. */
export function decodeStars(raw: Uint8Array): StarTable {
  const n = raw.byteLength / 6, v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const dir = new Float32Array(n * 3), mag = new Float32Array(n), colour = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const ra = (v.getUint16(i * 2, true) / 65536) * 2 * Math.PI, dec = (v.getInt16(n * 2 + i * 2, true) / 32767) * (Math.PI / 2)
    dir.set([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)], i * 3)
    mag[i] = raw[n * 4 + i] / 25 - 2
    colour[i] = raw[n * 5 + i] / 100 - 0.5
  }
  return { n, dir, mag, colour }
}

/** Greenwich sidereal angle in degrees: how far the Earth has turned under the stars. */
export const siderealAngle = (utcMs: number) => (((280.46061837 + 360.98564736629 * (utcMs / 86400000 + 2440587.5 - 2451545)) % 360) + 360) % 360

const VERTEX = /* glsl */ `${PROJECT_GLSL}
in vec3 position;
in float mag, colour;
uniform float uTurn, uSize, uGain;
out vec3 vColor;
void main() {
  float c = cos(uTurn), s = sin(uTurn);
  vec3 d = vec3(c * position.x + s * position.y, c * position.y - s * position.x, position.z);
  float z = -dot(d, uBack), b = dot(uEye, d), h = b * b - dot(uEye, uEye) + 1.012;
  vColor = vec3(0.0);
  gl_PointSize = 1.0;
  gl_Position = NOWHERE;
  if (z <= 0.0 || (h > 0.0 && b < 0.0)) return; // behind the camera or behind the Earth
  gl_Position = vec4(dot(d, uRight) * uLens.x + uLens.z * z, dot(d, uUp) * uLens.y + uLens.w * z, 0.0, z);
  float light = pow(10.0, -0.4 * (mag - 2.0)); // relative to a star of magnitude 2
  float size = clamp(1.15 + 0.75 * pow(light, 0.3), 1.2, 4.0) * uSize;
  gl_PointSize = size + 1.0;
  vec3 warm = mix(vec3(0.72, 0.83, 1.0), vec3(1.0, 0.98, 0.95), smoothstep(-0.2, 0.6, colour));
  warm = mix(warm, vec3(1.0, 0.76, 0.5), smoothstep(0.6, 1.7, colour));
  vColor = warm * min(2.4, 0.62 * pow(light, 0.62)) * uGain;
}`
const FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vColor;
layout(location = 0) out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float a = smoothstep(1.0, 0.1, length(p));
  outColor = vec4(vColor * a, 0.0);
}`

export function createStars(camera: CameraUniforms) {
  const uniforms = { uTurn: { value: 0 }, uSize: { value: 1 }, uGain: { value: 1 } }
  const geometry = new BufferGeometry(), points = new Points(geometry, layerMaterial(camera, { vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, emits: true }))
  geometry.boundingSphere = EVERYWHERE
  points.frustumCulled = false
  points.visible = false
  return {
    object: points,
    async load(url: string) {
      const t = decodeStars(await gunzip(new Uint8Array(await (await download(url, { heavy: true })).body.arrayBuffer())))
      geometry.setAttribute('position', new BufferAttribute(t.dir, 3))
      geometry.setAttribute('mag', new BufferAttribute(t.mag, 1))
      geometry.setAttribute('colour', new BufferAttribute(t.colour, 1))
      points.visible = true
    },
    update(utcMs: number, dpr: number, gain: number) {
      uniforms.uTurn.value = siderealAngle(utcMs) * RAD
      uniforms.uSize.value = dpr
      uniforms.uGain.value = gain
    },
    dispose() { geometry.dispose(); points.material.dispose() },
  }
}
