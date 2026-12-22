// What all layers above the ground share: the projection from the camera and blending into the scene target, whose
// alpha channel says how much of a pixel's light is emitted (see post.ts).
import { AddEquation, CustomBlending, GLSL3, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, Sphere, Vector2, Vector3, Vector4, ZeroFactor, type IUniform, type ShaderMaterialParameters } from 'three'
import type { View } from './camera'

export const PROJECT_GLSL = /* glsl */ `
precision highp float;
precision highp int;
uniform vec3 uEye, uRight, uUp, uBack;
uniform vec4 uLens; // focal x, focal y, offset x, offset y
uniform vec4 uScreen; // width and height in device pixels, depth terms
vec4 toClip(vec3 p) {
  vec3 d = p - uEye;
  float z = -dot(d, uBack);
  return vec4(dot(d, uRight) * uLens.x + uLens.z * z, dot(d, uUp) * uLens.y + uLens.w * z, uScreen.z * z + uScreen.w, z);
}
vec3 onSphere(vec2 lonLat) {
  vec2 a = radians(lonLat);
  float c = cos(a.y);
  return vec3(c * cos(a.x), c * sin(a.x), sin(a.y));
}
/** Above zero while the surface point p faces the eye; grows away from the horizon. */
float facing(vec3 p) { return dot(p, uEye) - 1.0; }
/** Cosine of the angle under which the eye sees the ground at p: 1 straight below, 0 at the horizon, at any height. */
float slant(vec3 p) { return dot(p, normalize(uEye - p)); }
const vec4 NOWHERE = vec4(2.0, 2.0, 2.0, 1.0);
`

/** Bounds for geometry whose real positions are only known to the shader. */
export const EVERYWHERE = new Sphere(new Vector3(), 4)

/** One set of camera uniforms for every layer: written once per frame. */
export class CameraUniforms {
  readonly u = { uEye: { value: new Vector3() }, uRight: { value: new Vector3() }, uUp: { value: new Vector3() }, uBack: { value: new Vector3() }, uLens: { value: new Vector4() }, uScreen: { value: new Vector4() } }
  readonly depth = new Vector2()
  write(v: View, width: number, height: number, near: number, far: number): void {
    this.u.uEye.value.set(...v.eye)
    this.u.uRight.value.set(...v.right)
    this.u.uUp.value.set(...v.up)
    this.u.uBack.value.set(...v.back)
    this.u.uLens.value.set(v.focal[0], v.focal[1], v.lens.offset[0], v.lens.offset[1])
    this.u.uScreen.value.set(width, height, (far + near) / (far - near), (-2 * far * near) / (far - near))
  }
}

type Extra = Partial<ShaderMaterialParameters> & { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform>; emits: boolean }

/** Colours are premultiplied. `emits`: the layer glows (adds to the emission channel) instead of covering what glows behind it. */
export function layerMaterial(camera: CameraUniforms, { emits, uniforms, ...rest }: Extra): RawShaderMaterial {
  return new RawShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, depthTest: false, blending: CustomBlending, blendEquation: AddEquation,
    blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: emits ? OneFactor : ZeroFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    ...rest, uniforms: { ...camera.u, ...uniforms },
  })
}
