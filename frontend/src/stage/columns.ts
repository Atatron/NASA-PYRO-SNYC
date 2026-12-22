// Counts per grid cell as columns that stand on the ground. Height grows with the square root of the count.
import { BoxGeometry, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, Vector2 } from 'three'
import { HEAT_GLSL } from './fires'
import { EVERYWHERE, PROJECT_GLSL, layerMaterial, type CameraUniforms } from './space'

export interface ColumnCell { lon: number; lat: number; value: number } // south-west corner of the cell

const VERTEX = /* glsl */ `${PROJECT_GLSL}${HEAT_GLSL}
in vec3 position, normal;
in vec3 cell; // west, south, value
uniform vec2 uScale; // largest value, height of the largest column in Earth radii
uniform float uCell, uPicked;
out vec3 vColor;
out float vFade;
void main() {
  vec2 mid = cell.xy + uCell * 0.5;
  vec3 up = onSphere(mid), east = normalize(vec3(-up.y, up.x, 0.0)), north = cross(up, east);
  float e = sqrt(clamp(cell.z / uScale.x, 0.0, 1.0)), h = max(0.02, e) * uScale.y, half_ = radians(uCell) * 0.39;
  vec3 p = up * (1.0 + h * (position.z + 0.5)) + east * position.x * 2.0 * half_ * cos(radians(mid.y)) + north * position.y * 2.0 * half_;
  vec3 n = east * normal.x + north * normal.y + up * normal.z;
  float light = 0.42 + 0.34 * max(0.0, dot(n, normalize(up + east * 0.9 + north * 0.5))) + 0.5 * max(0.0, normal.z);
  vec3 c = heat(0.12 + 0.88 * e) / mix(1.0, 3.2, e * e);
  vColor = c * light * mix(0.55, 1.15, position.z + 0.5) + vec3(0.35) * step(0.5, uPicked) * step(abs(float(gl_InstanceID) - uPicked + 1.0), 0.5);
  vFade = smoothstep(-0.05, 0.12, slant(up));
  gl_Position = vFade <= 0.0 ? NOWHERE : toClip(p);
}`
const FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vColor;
in float vFade;
layout(location = 0) out vec4 outColor;
void main() {
  if (vFade < 0.5) discard; // behind the horizon
  outColor = vec4(vColor, 0.3); // solid; a third of its light glows
}`

export function createColumns(camera: CameraUniforms) {
  const uniforms = { uScale: { value: new Vector2(1, 0.03) }, uCell: { value: 0.25 }, uPicked: { value: 0 } }
  const material = layerMaterial(camera, { vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, emits: true, depthTest: true, depthWrite: true, blending: NoBlending })
  const mesh = new Mesh(new InstancedBufferGeometry(), material), box = new BoxGeometry(1, 1, 1)
  mesh.frustumCulled = false
  mesh.visible = false
  return {
    object: mesh,
    uniforms,
    set(cells: ColumnCell[], size: number, max: number, height: number) {
      mesh.geometry.dispose()
      const g = new InstancedBufferGeometry(), a = new Float32Array(cells.length * 3)
      cells.forEach((c, i) => a.set([c.lon, c.lat, c.value], i * 3))
      g.setAttribute('position', box.getAttribute('position') as BufferAttribute)
      g.setAttribute('normal', box.getAttribute('normal') as BufferAttribute)
      g.setIndex(box.index)
      g.setAttribute('cell', new InstancedBufferAttribute(a, 3))
      g.instanceCount = cells.length
      g.boundingSphere = EVERYWHERE
      mesh.geometry = g
      mesh.visible = cells.length > 0
      uniforms.uScale.value.set(Math.max(1e-6, max), height)
      uniforms.uCell.value = size
    },
    dispose() { mesh.geometry.dispose(); box.dispose(); material.dispose() },
  }
}
