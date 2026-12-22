// From scene light to screen: high-dynamic-range target, bloom for things that glow, tone curve and dithering.
// The alpha channel of the scene target says how much of a pixel's light is emitted (fires, city lights, the sun).
// Only that part blooms, so bright clouds stay crisp.
import { GLSL3, HalfFloatType, LinearFilter, NoBlending, AdditiveBlending, RGBAFormat, RawShaderMaterial, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { QUAD_VERTEX } from './earth'
import { drawPass } from './pass'

const LEVELS = 6
const HEAD = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vNdc;
layout(location = 0) out vec4 outColor;
uniform sampler2D uSource;
uniform vec2 uTexel;
`
const EXTRACT = `${HEAD}
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 sum = vec3(0.0); float weight = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 c = texture(uSource, uv + uTexel * (vec2(float(i & 1), float(i >> 1)) - 0.5) * 2.0);
    vec3 e = min(c.rgb, vec3(24.0)) * clamp(c.a, 0.0, 1.0);
    float w = 1.0 / (1.0 + max(e.r, max(e.g, e.b))); // keeps single bright pixels from flickering
    sum += e * w; weight += w;
  }
  outColor = vec4(sum / weight, 1.0);
}`
const DOWN = `${HEAD}
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = texture(uSource, uv).rgb * 4.0;
  for (int i = 0; i < 4; i++) c += texture(uSource, uv + uTexel * (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0)).rgb;
  outColor = vec4(c / 8.0, 1.0);
}`
const UP = `${HEAD}
uniform float uGain;
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = texture(uSource, uv).rgb * 4.0;
  for (int i = 0; i < 4; i++) {
    float a = 1.5707963 * float(i);
    vec2 d = vec2(cos(a), sin(a));
    c += texture(uSource, uv + uTexel * d).rgb * 2.0 + texture(uSource, uv + uTexel * vec2(d.x - d.y, d.x + d.y)).rgb;
  }
  outColor = vec4(c / 16.0 * uGain, 1.0);
}`
const COMPOSITE = `${HEAD}
uniform sampler2D uBloom;
uniform float uBloomGain, uExposure, uFade, uSeed;
vec3 curve(vec3 x) { // straight up to 0.62, then a soft shoulder
  const float k = 0.62;
  return mix(x, k + (1.0 - k) * (1.0 - exp(-(x - k) / (1.0 - k))), step(k, x));
}
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = (texture(uSource, uv).rgb + texture(uBloom, uv).rgb * uBloomGain) * uExposure;
  float peak = max(c.r, max(c.g, c.b));
  vec3 kept = c * (curve(vec3(peak)).x / max(peak, 1e-5)); // keeps the hue of glowing fire
  c = mix(kept, curve(c), 0.55);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (noise(gl_FragCoord.xy + uSeed) - 0.5) / 255.0; // hides banding in the dark gradients
  outColor = vec4(c * uFade, 1.0);
}`

const material = (fragmentShader: string, extra: object = {}, additive = false) => new RawShaderMaterial({
  glslVersion: GLSL3, vertexShader: QUAD_VERTEX, fragmentShader, depthTest: false, depthWrite: false, blending: additive ? AdditiveBlending : NoBlending, transparent: additive,
  uniforms: { uSource: { value: null }, uTexel: { value: new Vector2() }, ...extra },
})

const target = (w: number, h: number, samples = 0, depthBuffer = false) =>
  new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, samples, depthBuffer })

export class Post {
  readonly scene: WebGLRenderTarget
  private readonly chain: WebGLRenderTarget[]
  private readonly extract = material(EXTRACT)
  private readonly down = material(DOWN)
  private readonly up = material(UP, { uGain: { value: 1 } }, true)
  private readonly composite = material(COMPOSITE, { uBloom: { value: null }, uBloomGain: { value: 0.9 }, uExposure: { value: 1 }, uFade: { value: 1 }, uSeed: { value: 0 } })

  constructor(samples: number) {
    this.scene = target(4, 4, samples, true)
    this.chain = Array.from({ length: LEVELS }, () => target(4, 4))
  }

  setSize(w: number, h: number) {
    this.scene.setSize(w, h)
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))
  }

  set exposure(v: number) { this.composite.uniforms.uExposure.value = v }
  set bloom(v: number) { this.composite.uniforms.uBloomGain.value = v }
  set fade(v: number) { this.composite.uniforms.uFade.value = v }

  private run(renderer: WebGLRenderer, m: RawShaderMaterial, from: WebGLRenderTarget, to: WebGLRenderTarget | null) {
    m.uniforms.uSource.value = from.texture
    m.uniforms.uTexel.value.set(1 / from.width, 1 / from.height)
    drawPass(renderer, m, to)
  }

  render(renderer: WebGLRenderer) {
    renderer.autoClear = false
    this.run(renderer, this.extract, this.scene, this.chain[0])
    for (let i = 1; i < LEVELS; i++) this.run(renderer, this.down, this.chain[i - 1], this.chain[i])
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.uniforms.uGain.value = i > 3 ? 0.55 : 0.75
      this.run(renderer, this.up, this.chain[i], this.chain[i - 1])
    }
    this.composite.uniforms.uBloom.value = this.chain[0].texture
    this.run(renderer, this.composite, this.scene, null)
  }

  dispose() {
    this.scene.dispose()
    for (const t of this.chain) t.dispose()
    for (const m of [this.extract, this.down, this.up, this.composite]) m.dispose()
  }
}
