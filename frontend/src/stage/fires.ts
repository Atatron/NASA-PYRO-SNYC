// Every satellite detection as a glowing pixel. Far away it is a small round light; close up it takes the true outline
// of the instrument's pixel on the ground (size and direction from the overpass geometry, see record/orbit.ts).
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3, Vector4 } from 'three'
import type { Instances } from '../record/frame'
import type { Manifest } from '../record/format'
import { EVERYWHERE, PROJECT_GLSL, layerMaterial, type CameraUniforms } from './space'

/** Colour of a fire by its radiative power; linear light, brighter than white at the top so that it blooms. */
export const HEAT_GLSL = /* glsl */ `
vec3 heat(float e) { // e: 0 at 1 MW, 1 at about 600 MW
  e = clamp(e, 0.0, 1.0);
  vec3 c = mix(vec3(0.62, 0.05, 0.012), vec3(1.0, 0.155, 0.022), smoothstep(0.0, 0.34, e));
  c = mix(c, vec3(1.0, 0.42, 0.075), smoothstep(0.3, 0.62, e));
  c = mix(c, vec3(1.0, 0.78, 0.42), smoothstep(0.58, 1.0, e));
  return c * mix(0.95, 5.0, e * e);
}
`

const VERTEX = /* glsl */ `${PROJECT_GLSL}${HEAT_GLSL}
in vec2 corner;
in vec4 aGeo, aObs, aFoot;
uniform vec4 uGrid; // west, south, steps per degree of longitude and latitude
uniform float uNow; // time of day in 2 s steps; fires seen later are hidden
uniform float uFresh; // 1: fires flash when the scan line passes
uniform float uSize, uGain, uOutside, uBySensor, uLastDay, uNight;
uniform vec3 uSensor[5];
out vec2 vAt;
out vec4 vColor; // premultiplied core colour, coverage
flat out float vSquare;
void main() {
  gl_Position = NOWHERE;
  vAt = corner; vColor = vec4(0.0); vSquare = 0.0;
  float seen = aFoot.w, age = uNow - aGeo.z;
  if (seen < 0.5 || (aObs.w >= uLastDay && age < 0.0)) return;
  vec3 p = onSphere(vec2(uGrid.x + (aGeo.x + 0.5) / uGrid.z, uGrid.y + (aGeo.y + 0.5) / uGrid.w));
  if (facing(p) <= 0.0) return;

  float e = aObs.x < 0.5 ? 0.0 : clamp(((aObs.x - 1.0) / 254.0 - 0.2) / 0.555, 0.0, 1.0);
  float flash = uFresh * step(uLastDay, aObs.w) * exp(-max(age, 0.0) / 45.0);
  int sensor = int(mod(aObs.z, 8.0) + 0.5);
  vec3 c = mix(heat(e), uSensor[sensor] / uGain, uBySensor);
  c = mix(c, vec3(1.0, 0.8, 0.5) * 4.0, flash * 0.6);
  float inside = step(1.5, seen), strength = mix(uOutside, 1.0, inside);

  // the real pixel: a rectangle on the ground
  vec3 east = normalize(vec3(-p.y, p.x, 0.0)), north = cross(p, east);
  float turn = radians(aFoot.z / 255.0 * 180.0);
  vec3 scan = north * cos(turn) + east * sin(turn), track = cross(p, scan);
  vec2 half_ = aFoot.xy / 40.0 * 0.5 / 6371.0;
  vec4 centre = toClip(p);
  float perPixel = 2.0 / (uLens.y * uScreen.y) * centre.w; // ground distance covered by one device pixel
  float shown = sqrt(half_.x * half_.y) / perPixel; // half size on screen, in pixels
  float square = smoothstep(1.1, 2.6, shown / uSize);

  float radius = mix(0.55, 2.7, pow(e, 0.8)) * uSize * (1.0 + 0.9 * flash) + 0.5;
  vec4 round_ = centre + vec4(corner * radius * 2.0 / uScreen.xy * centre.w, 0.0, 0.0);
  vec4 real = toClip(p + scan * half_.x * corner.x + track * half_.y * corner.y);
  gl_Position = mix(round_, real, square);
  vSquare = square;
  float cover = strength * smoothstep(0.0, 0.12, slant(p)) * mix(mix(0.62, 1.0, smoothstep(0.0, 0.5, e)), 0.94, square);
  vColor = vec4(c * uGain * cover * mix(1.0, 0.72, square) * mix(0.45, 1.0, inside), cover); // fires around the chosen area keep their colour but not their glow
}`

const FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vAt;
in vec4 vColor;
flat in float vSquare;
uniform float uPass, uBySensor; // pass 0: covers the ground below the points, 1: adds their light
layout(location = 0) out vec4 outColor;
void main() {
  float r = length(vAt), rim = smoothstep(1.0, 0.7, r), glow = exp(-2.6 * r * r) * rim;
  if (uPass < 0.5) { outColor = vec4(0.0, 0.0, 0.0, vColor.a * rim * (1.0 - vSquare)); return; }
  if (uBySensor > 0.5) { float disc = smoothstep(1.0, 0.72, r) * (1.0 - vSquare); if (disc > 0.0) { outColor = vColor * disc; return; } } // flat, so that a satellite keeps its colour where many overlap
  vec2 q = abs(vAt);
  float edge = max(q.x, q.y), box = smoothstep(1.0, 0.95, edge) * mix(0.6, 1.0, smoothstep(0.78, 0.86, edge));
  // a point hides a quarter of the light below it: dense areas level off at four times one fire instead of burning out to white
  outColor = vec4(vColor.rgb * mix(glow, box, vSquare), vColor.a * mix(0.27 * glow, box, vSquare));
}`

export type SensorColours = [number, number, number][]

export function createFires(camera: CameraUniforms) {
  const uniforms = {
    uGrid: { value: new Vector4() }, uNow: { value: 0 }, uFresh: { value: 0 }, uSize: { value: 1 }, uGain: { value: 1 }, uOutside: { value: 0.25 }, uBySensor: { value: 0 }, uLastDay: { value: 0 }, uNight: { value: 0 },
    uSensor: { value: Array.from({ length: 5 }, () => new Vector3(1, 1, 1)) },
  }
  // Light from many fires adds up, whatever order they are drawn in. The pass before it only darkens the ground, so that fires stay orange over white clouds.
  const layers = [0, 1].map((pass) => {
    const m = new Mesh(new InstancedBufferGeometry(), layerMaterial(camera, { vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...uniforms, uPass: { value: pass } }, emits: true }))
    m.frustumCulled = false
    m.visible = false
    return m
  })
  let foot: InstancedBufferAttribute | null = null
  return {
    layers,
    show(on: boolean) { for (const m of layers) m.visible = on },
    uniforms,
    set(d: Instances | null, grid: Pick<Manifest, 'box' | 'steps_per_degree'>) {
      layers[0].geometry.dispose()
      for (const m of layers) m.visible = !!d && d.n > 0
      foot = null
      if (!d || !d.n) return
      const g = new InstancedBufferGeometry()
      g.setAttribute('corner', new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2))
      g.setIndex([0, 1, 2, 0, 2, 3])
      g.setAttribute('aGeo', new InstancedBufferAttribute(d.geo, 4))
      g.setAttribute('aObs', new InstancedBufferAttribute(d.obs, 4))
      foot = new InstancedBufferAttribute(d.foot, 4)
      g.setAttribute('aFoot', foot)
      g.instanceCount = d.n
      g.boundingSphere = EVERYWHERE
      for (const m of layers) m.geometry = g
      uniforms.uGrid.value.set(grid.box[0], grid.box[1], grid.steps_per_degree[0], grid.steps_per_degree[1])
      uniforms.uLastDay.value = d.last
    },
    /** After the visibility bytes changed in place. */
    refresh() { if (foot) foot.needsUpdate = true },
    dispose() { layers[0].geometry.dispose(); for (const m of layers) m.material.dispose() },
  }
}
