// Drawing a full-screen triangle into a target with a given material.
import { BufferAttribute, BufferGeometry, Mesh, OrthographicCamera, Sphere, Vector3, type RawShaderMaterial, type WebGLRenderTarget, type WebGLRenderer } from 'three'

const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)

export function fullScreenMesh(material: RawShaderMaterial): Mesh {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2))
  g.boundingSphere = new Sphere(new Vector3(), 2)
  const m = new Mesh(g, material)
  m.frustumCulled = false
  return m
}

const mesh = { current: null as Mesh | null }
export function drawPass(renderer: WebGLRenderer, material: RawShaderMaterial, target: WebGLRenderTarget | null) {
  mesh.current ??= fullScreenMesh(material)
  mesh.current.material = material
  renderer.setRenderTarget(target)
  renderer.render(mesh.current, camera)
}
