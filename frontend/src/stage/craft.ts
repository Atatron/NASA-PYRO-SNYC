// The spacecraft: NASA's 3D models of Terra, Aqua and Suomi NPP, lit by the real sun and by the Earth below them.
// NASA has published no model of NOAA-20 and NOAA-21; both are close relatives of Suomi NPP, whose model stands in.
import { Matrix4, Mesh, Group, NoBlending, RawShaderMaterial, Vector3, GLSL3, DoubleSide, type BufferGeometry } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { download } from '../net'
import { dot, type Vec3 } from '../record/geo'
import type { CraftFrame, Platform } from '../record/orbit'
import { PROJECT_GLSL, type CameraUniforms } from './space'

export const MODEL: Record<Platform, 'terra' | 'aqua' | 'snpp'> = { Terra: 'terra', Aqua: 'aqua', SNPP: 'snpp', N20: 'snpp', N21: 'snpp' }

/** Model axes that point along the flight and to the ground (read off the models: antennas up, instruments down, array to the sun side). */
const AXES: Record<'terra' | 'aqua' | 'snpp', { ahead: Vec3; down: Vec3 }> = {
  terra: { ahead: [1, 0, 0], down: [0, -1, 0] },
  aqua: { ahead: [-1, 0, 0], down: [0, 0, 1] },
  snpp: { ahead: [0, -1, 0], down: [-1, 0, 0] },
}

interface Surface { colour: Vec3; metal: number; rough: number; kind: number } // kind 1: crinkled foil, 2: solar cells
const SURFACES: Record<string, Surface> = {
  foil: { colour: [0.93, 0.6, 0.24], metal: 1, rough: 0.3, kind: 1 },
  cells: { colour: [0.012, 0.018, 0.06], metal: 0.25, rough: 0.2, kind: 2 },
  metal: { colour: [0.6, 0.61, 0.63], metal: 0.85, rough: 0.42, kind: 0 },
  white: { colour: [0.76, 0.76, 0.74], metal: 0, rough: 0.6, kind: 0 },
  black: { colour: [0.02, 0.02, 0.022], metal: 0, rough: 0.5, kind: 0 },
}

const VERTEX = /* glsl */ `${PROJECT_GLSL}
in vec3 position, normal;
uniform mat4 modelMatrix, uLocal;
out vec3 vWorld, vNormal, vLocal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = (uLocal * vec4(position, 1.0)).xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = toClip(w.xyz);
}`
const FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vWorld, vNormal, vLocal;
uniform vec3 uEye, uSun, uColour;
uniform float uMetal, uRough, uKind, uLit, uFill; // uFill: extra light that keeps small satellites visible in the Earth's shadow
layout(location = 0) out vec4 outColor;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

/** What a ray leaving the spacecraft sees: the sunlit or dark Earth with patches of cloud, or black space. */
vec3 surroundings(vec3 dir, float blur) {
  float b = dot(vWorld, dir), h = b * b - dot(vWorld, vWorld) + 1.0;
  float hit = smoothstep(-0.02 - 0.25 * blur, 0.02 + 0.25 * blur, h) * smoothstep(0.1, -0.1, b);
  vec3 p = normalize(vWorld + dir * (-b - sqrt(max(h, 0.0))));
  float cloud = smoothstep(0.42, 0.72, noise(p * 14.0) * 0.6 + noise(p * 41.0) * 0.4);
  vec3 day = mix(vec3(0.05, 0.105, 0.2), vec3(0.72, 0.76, 0.8), mix(cloud, 0.4, blur));
  float rim = smoothstep(0.12 + 0.3 * blur, 0.0, abs(h));
  return hit * (day + vec3(0.1, 0.2, 0.42) * rim) * smoothstep(-0.12, 0.6, dot(p, uSun));
}

void main() {
  vec3 n = normalize(vNormal), v = normalize(uEye - vWorld), base = uColour;
  if (!gl_FrontFacing) n = -n;
  float rough = uRough, metal = uMetal, mirror = uRough;
  vec3 broad = n; // foil: the picture it reflects follows the blanket, the sun glints follow the wrinkles
  if (uKind > 0.5 && uKind < 1.5) { // foil blankets: quilted and crinkled
    vec3 q = vLocal * 95.0;
    vec3 wrinkle = vec3(noise(q), noise(q + 31.7), noise(q + 77.1)) + 0.6 * vec3(noise(q * 2.9), noise(q * 2.9 + 11.0), noise(q * 2.9 + 53.0)) - 0.8;
    broad = normalize(n + wrinkle * 0.09);
    n = normalize(n + wrinkle * 0.3);
    mirror = 0.95;
    base *= 0.8 + 0.3 * noise(q * 0.4);
  } else if (uKind > 1.5) { // cells with silver connectors, on the lit side only
    vec3 g = abs(fract(vLocal * 46.0) - 0.5);
    vec3 a = abs(normalize(cross(dFdx(vLocal), dFdy(vLocal))));
    float line = a.x > max(a.y, a.z) ? max(g.y, g.z) : a.y > a.z ? max(g.x, g.z) : max(g.x, g.y), width = fwidth(vLocal.x + vLocal.y + vLocal.z) * 46.0;
    base = mix(base, vec3(0.32, 0.33, 0.36), smoothstep(0.47 - width, 0.49, line) * (1.0 - smoothstep(0.1, 0.5, width)));
  }
  float nv = max(dot(n, v), 1e-3), nl = max(dot(n, uSun), 0.0);
  vec3 f0 = mix(vec3(0.045), base, metal), h = normalize(uSun + v), r = reflect(-v, uKind > 0.5 && uKind < 1.5 ? broad : n);
  float a2 = pow(rough, 4.0), nh = max(dot(n, h), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
  float k = (rough + 1.0) * (rough + 1.0) / 8.0, geo = 1.0 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) * 4.0);
  vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  vec3 grazing = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 sun = vec3(1.0, 0.97, 0.92) * 3.1 * uLit * nl;
  vec3 c = sun * (fresnel * a2 / (3.14159 * d * d) * geo + base * (1.0 - metal) / 3.14159);
  vec3 up = normalize(vWorld);
  float below = 0.5 - 0.5 * dot(n, up);
  c += base * (1.0 - metal) * surroundings(-up, 1.0) * below * 0.75; // light from the Earth below
  c += grazing * surroundings(r, mirror) * 1.05;
  c += (base + 0.04) * (0.006 + uFill * (0.35 + 0.65 * nv));
  outColor = vec4(min(c, vec3(9.0)), 0.0);
}`

const cache = new Map<string, Promise<{ geometry: BufferGeometry; local: Matrix4; surface: string }[]>>()
function loadModel(name: string) {
  let p = cache.get(name)
  if (!p) {
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    p = download(`/craft/${name}.glb`, { heavy: true }).then((r) => r.body.arrayBuffer()).then((b) => loader.parseAsync(b, '')).then((g) => {
      const parts: { geometry: BufferGeometry; local: Matrix4; surface: string }[] = []
      g.scene.updateMatrixWorld(true)
      g.scene.traverse((o) => { if (o instanceof Mesh) parts.push({ geometry: toCreasedNormals(o.geometry, 0.6), // the files carry positions only
           local: o.matrixWorld.clone(), surface: (o.material as { name: string }).name }) })
      return parts
    })
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return p
}

/** Share of sunlight that reaches a point above the Earth: 0 in the shadow, 1 outside, soft in between. */
export function sunlitShare(p: Vec3, sun: Vec3): number {
  const along = dot(p, sun)
  if (along >= 0) return 1
  const off = Math.sqrt(Math.max(0, dot(p, p) - along * along)), x = (off - 0.998) / 0.016
  return Math.min(1, Math.max(0, x))
}

export function createCraft(camera: CameraUniforms, platform: Platform) {
  const group = new Group(), shared = { uSun: { value: new Vector3(1, 0, 0) }, uLit: { value: 1 }, uFill: { value: 0 } }
  const materials: RawShaderMaterial[] = [], axes = AXES[MODEL[platform]]
  const model = new Matrix4().makeBasis(new Vector3(...axes.ahead), new Vector3(...axes.down), new Vector3(...axes.ahead).cross(new Vector3(...axes.down))).transpose()
  group.visible = false
  group.matrixAutoUpdate = false
  let ready = false, dead = false
  return {
    object: group,
    get ready() { return ready },
    async load() {
      const parts = await loadModel(MODEL[platform])
      if (dead || ready) return
      for (const p of parts) {
        const s = SURFACES[p.surface] ?? SURFACES.metal
        const material = new RawShaderMaterial({
          glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide, blending: NoBlending, transparent: true,
          uniforms: { ...camera.u, ...shared, uLocal: { value: p.local }, uColour: { value: new Vector3(...s.colour) }, uMetal: { value: s.metal }, uRough: { value: s.rough }, uKind: { value: s.kind } },
        })
        const mesh = new Mesh(p.geometry, material)
        mesh.matrixAutoUpdate = false
        mesh.matrix.copy(p.local)
        mesh.frustumCulled = false
        mesh.renderOrder = 60
        materials.push(material)
        group.add(mesh)
      }
      ready = true
    },
    /** `size`: length of the longest side in Earth radii (the real spacecraft would be invisible at any useful scale). */
    place(f: CraftFrame, position: Vec3, size: number, sun: Vec3, fill: number) {
      group.visible = ready && size > 0
      if (!group.visible) return
      const ahead = new Vector3(...f.ahead), nadir = new Vector3(...f.down).negate(), world = new Matrix4().makeBasis(ahead, nadir, ahead.clone().cross(nadir))
      group.matrix.copy(world).multiply(model).scale(new Vector3(size, size, size)).setPosition(...position)
      group.matrixWorldNeedsUpdate = true
      shared.uSun.value.set(...sun)
      shared.uLit.value = sunlitShare(position, sun)
      shared.uFill.value = fill
    },
    hide() { group.visible = false },
    dispose() { dead = true; for (const m of materials) m.dispose() },
  }
}
