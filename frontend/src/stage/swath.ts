// What a satellite is scanning: the strip of ground it covered in the last minutes, the current scan line, and the
// fan of view between the spacecraft and that line. All positions come from the overpass table.
import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three'
import { EARTH_KM, add, scale, type Vec3 } from '../record/geo'
import { ORBITS, craftAt, swathHalfAngle, type CraftFrame, type Pass, type Platform } from '../record/orbit'
import { EVERYWHERE, PROJECT_GLSL, layerMaterial, type CameraUniforms } from './space'

const ACROSS = 24 // facets across the swath
const BACK = 48 // scan lines kept behind the current one
export const TRAIL_MINUTES = 7

/** Spacecraft position in Earth radii. */
export const craftPosition = (platform: Platform, f: CraftFrame): Vec3 => scale(f.down, 1 + ORBITS[platform].altitude / EARTH_KM)

/** Point on the ground at `side` (-1..1) of the current scan line. */
export function scanPoint(platform: Platform, f: CraftFrame, side: number): Vec3 {
  const a = swathHalfAngle(ORBITS[platform]) * side
  return add(scale(f.down, Math.cos(a)), scale(f.side, Math.sin(a)))
}

const VERTEX = /* glsl */ `${PROJECT_GLSL}
in vec3 position;
in vec2 place; // across -1..1; along 0 now, 1 at the end of the trail; 2 at the spacecraft
out vec2 vPlace;
out float vFront;
void main() {
  vPlace = place;
  vFront = place.y > 1.5 ? 1.0 : smoothstep(0.0, 0.12, slant(position));
  gl_Position = toClip(position);
}`
const FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vPlace;
in float vFront;
uniform vec3 uColor;
uniform float uGain;
layout(location = 0) out vec4 outColor;
void main() {
  float edge = abs(vPlace.x), side = max(fwidth(vPlace.x), 1e-4);
  float a;
  if (vPlace.y > 1.0) { // the fan of view
    a = 0.10 * pow(vPlace.y - 1.0, 1.6) + 0.035;
    a += 0.18 * smoothstep(1.0 - 2.0 * side, 1.0, edge);
  } else {
    float age = vPlace.y, line = smoothstep(0.022, 0.0, age);
    a = 0.042 * pow(1.0 - age, 1.4) + 0.7 * line;
    a += 0.32 * (1.0 - age) * smoothstep(1.0 - 2.2 * side, 1.0 - 0.6 * side, edge);
  }
  a *= vFront * uGain;
  outColor = vec4(uColor * a, a * 0.12);
}`

export function createSwath(camera: CameraUniforms, colour: [number, number, number]) {
  const cols = ACROSS + 1, rows = BACK + 1, n = cols * rows + cols * 2
  const position = new BufferAttribute(new Float32Array(n * 3), 3), place = new Float32Array(n * 2), index: number[] = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      place.set([(i / ACROSS) * 2 - 1, j / BACK], k * 2)
      if (i < ACROSS && j < BACK) index.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols)
    }
  }
  for (let i = 0; i < cols; i++) { // fan: spacecraft row, then ground row
    const top = rows * cols + i, ground = top + cols
    place.set([(i / ACROSS) * 2 - 1, 2], top * 2)
    place.set([(i / ACROSS) * 2 - 1, 1.0001], ground * 2)
    if (i < ACROSS) index.push(top, ground, ground + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('place', new BufferAttribute(place, 2))
  geometry.setIndex(index)
  geometry.boundingSphere = EVERYWHERE
  const uniforms = { uColor: { value: new Vector3(...colour) }, uGain: { value: 1 } }
  const material = layerMaterial(camera, { vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, emits: false, side: 2 })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  return {
    object: mesh,
    uniforms,
    /** Places the strip for minute `t`; `gain` 0 hides it. */
    update(platform: Platform, passes: readonly Pass[], t: number, gain: number) {
      const orbit = ORBITS[platform], now = gain > 0 ? craftAt(passes, orbit, t) : null
      mesh.visible = !!now
      if (!now) return
      uniforms.uGain.value = gain
      const a = position.array as Float32Array, half = swathHalfAngle(orbit)
      const row = (f: CraftFrame, at: number) => {
        for (let i = 0; i < cols; i++) {
          const s = half * ((i / ACROSS) * 2 - 1), c = Math.cos(s) * 1.0002, d = Math.sin(s) * 1.0002, k = (at + i) * 3
          a[k] = f.down[0] * c + f.side[0] * d; a[k + 1] = f.down[1] * c + f.side[1] * d; a[k + 2] = f.down[2] * c + f.side[2] * d
        }
      }
      for (let j = 0; j < rows; j++) row(j ? craftAt(passes, orbit, t - (j / BACK) * TRAIL_MINUTES)! : now, j * cols)
      const craft = craftPosition(platform, now)
      for (let i = 0; i < cols; i++) a.set(craft, (rows * cols + i) * 3)
      row(now, rows * cols + cols)
      position.needsUpdate = true
    },
    dispose() { geometry.dispose(); material.dispose() },
  }
}
