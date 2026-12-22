// The Earth itself: one full-screen pass that intersects every view ray with the sphere, reads the imagery there,
// lights it with the real sun and adds the air in front of it. No mesh, so the limb is round at every zoom.
import { GLSL3, NoBlending, RawShaderMaterial, Vector2, Vector3, Vector4, type Texture } from 'three'
import { ATMOSPHERE_GLSL } from './atmosphere'

export const WINDOW_LEVELS = 3

export const VIEW_GLSL = /* glsl */ `
uniform vec3 uEye, uRight, uUp, uBack;
uniform vec4 uLens; // focal x, focal y, offset x, offset y
`

export const QUAD_VERTEX = /* glsl */ `
in vec2 position;
out vec2 vNdc;
void main() { vNdc = position; gl_Position = vec4(position, 0.0, 1.0); }
`

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vNdc;
layout(location = 0) out vec4 outColor;
${VIEW_GLSL}
uniform vec3 uSun;
uniform sampler2D uBase, uBaseNext, uLights, uLightsPatch, uPatch, uWin0, uWin1, uWin2, uMask;
uniform float uBaseMix;
uniform vec4 uPatchBox; // west, south, east, north; shared by the detailed picture and the detailed city lights
uniform float uPatchMix;
uniform vec4 uWin[${WINDOW_LEVELS}]; // tile span in degrees, first column, first row, texture number (0: unused)
uniform vec2 uWinSize; // columns and rows of a window
uniform float uFlat, uBright, uSaturation, uCity, uMoon, uHaze, uSunDisk;
${ATMOSPHERE_GLSL}

vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }

vec4 windowAt(vec4 w, vec2 ll, vec2 gx, vec2 gy) {
  if (w.w < 0.5) return vec4(0.0);
  float around = 360.0 / w.x;
  vec2 t = vec2(ll.x + 180.0, 90.0 - ll.y) / w.x;
  t.x += around * floor((w.y + 0.5 * uWinSize.x - t.x) / around + 0.5); // copy of the globe nearest to the window
  vec2 a = t - w.yz, b = uWinSize - a;
  if (min(min(a.x, a.y), min(b.x, b.y)) < 0.0) return vec4(0.0);
  float fade = clamp(4.0 * min(a.x, b.x), 0.0, 1.0);
  if (w.z > 0.0) fade = min(fade, clamp(4.0 * a.y, 0.0, 1.0));
  if ((w.z + uWinSize.y) * w.x < 180.0) fade = min(fade, clamp(4.0 * b.y, 0.0, 1.0));
  vec2 cell = mod(floor(t), uWinSize);
  fade *= texelFetch(uMask, ivec2(cell) + ivec2(0, int(w.w - 0.5) * int(uWinSize.y)), 0).r;
  if (fade <= 0.0) return vec4(0.0);
  vec2 k = vec2(1.0, -1.0) / (w.x * uWinSize), uv = t / uWinSize;
  gx *= k; gy *= k;
  vec4 c = w.w < 1.5 ? textureGrad(uWin0, uv, gx, gy) : w.w < 2.5 ? textureGrad(uWin1, uv, gx, gy) : textureGrad(uWin2, uv, gx, gy);
  return c * fade;
}

/** Colour of the ground as photographed (display values), from coarse to fine. */
vec3 imagery(vec2 ll, vec2 gx, vec2 gy) {
  vec2 k = vec2(1.0 / 360.0, -1.0 / 180.0), uv = vec2((ll.x + 180.0) / 360.0, (90.0 - ll.y) / 180.0);
  vec3 c = textureGrad(uBase, uv, gx * k, gy * k).rgb;
  if (uBaseMix > 0.0) c = mix(c, textureGrad(uBaseNext, uv, gx * k, gy * k).rgb, uBaseMix);
  if (uPatchMix > 0.0) {
    vec2 size = uPatchBox.zw - uPatchBox.xy, q = vec2(ll.x - uPatchBox.x, uPatchBox.w - ll.y) / size;
    vec2 e = min(q, 1.0 - q);
    float m = clamp(min(e.x * size.x, e.y * size.y) / 2.5, 0.0, 1.0) * uPatchMix;
    if (m > 0.0) c = mix(c, textureGrad(uPatch, q, gx / size * vec2(1.0, -1.0), gy / size * vec2(1.0, -1.0)).rgb, m);
  }
  for (int i = 2; i >= 0; i--) {
    vec4 w = windowAt(uWin[i], ll, gx, gy);
    c = c * (1.0 - w.a) + w.rgb;
  }
  return c;
}

float cityLights(vec2 ll, vec2 gx, vec2 gy) {
  vec2 k = vec2(1.0 / 360.0, -1.0 / 180.0), size = uPatchBox.zw - uPatchBox.xy, q = vec2(ll.x - uPatchBox.x, uPatchBox.w - ll.y) / size;
  bool near = min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y)) > 0.0;
  return near ? textureGrad(uLightsPatch, q, gx / size * vec2(1.0, -1.0), gy / size * vec2(1.0, -1.0)).r : textureGrad(uLights, vec2((ll.x + 180.0) / 360.0, (90.0 - ll.y) / 180.0), gx * k, gy * k).r;
}

vec2 geographic(vec3 p) { return degrees(vec2(atan(p.y, p.x), atan(p.z, length(p.xy)))); }
vec2 unwrap(vec2 d) { d.x -= 360.0 * floor(d.x / 360.0 + 0.5); return d; }

void main() {
  vec3 dir = normalize(uRight * (vNdc.x - uLens.z) / uLens.x + uUp * (vNdc.y - uLens.w) / uLens.y - uBack);
  float b = dot(uEye, dir), c = (length(uEye) - 1.0) * (length(uEye) + 1.0), h = b * b - c;
  bool ground = h > 0.0 && b < 0.0;
  float tGround = ground ? c / (-b + sqrt(h)) : -b; // beside the Earth: the point where the ray comes closest
  vec3 p = normalize(uEye + dir * tGround);
  vec2 ll = geographic(p), gx = unwrap(dFdx(ll)), gy = unwrap(dFdy(ll));
  float limit = 6.0; // degrees per pixel: keeps the last pixels at the limb from reading the smallest mip level
  gx = clamp(gx, -limit, limit); gy = clamp(gy, -limit, limit);

  float hTop = h + (TOP - 1.0) * (TOP + 1.0);
  vec3 light = vec3(0.0), through = vec3(1.0);
  if (hTop > 0.0) {
    float s = sqrt(hTop), t0 = max(0.0, -b - s), t1 = ground ? tGround : -b + s;
    if (t1 > t0) light = air(uEye, dir, t0, t1, ground, uSun, through);
  }
  float glow = 0.0;
  vec3 color;
  if (ground) {
    vec3 shown = imagery(ll, gx, gy);
    float grey = dot(shown, vec3(0.2126, 0.7152, 0.0722));
    vec3 albedo = linear(max(vec3(0.0), mix(vec3(grey), shown, uSaturation)));
    float mu = dot(p, uSun), dusk = smoothstep(-0.18, 0.12, mu);
    vec3 sky = vec3(0.035, 0.052, 0.082) * smoothstep(-0.16, 0.5, mu);
    vec3 lit = albedo * (sunlight(1.0, mu) / transmittance(1.0, 1.0) * max(mu, 0.0) + sky); // white at noon, red towards the terminator
    lit = mix(lit, albedo * 0.92, uFlat) * uBright;
    float city = cityLights(ll, gx, gy);
    vec3 lamps = vec3(1.0, 0.66, 0.33) * city * city * uCity * (1.0 - smoothstep(-0.14, 0.02, mu)) * (1.0 - uFlat);
    vec3 moon = albedo * vec3(0.55, 0.74, 1.0) * uMoon * (1.0 - dusk) * (1.0 - uFlat);
    color = (lit + moon + lamps) * mix(vec3(1.0), through, 0.6 * uHaze) + light * uHaze;
    glow = min(1.0, dot(lamps, vec3(0.8)));
  } else {
    float low = length(uEye + dir * -b) - 1.0; // altitude where the ray passes closest to the ground
    float night = 1.0 - smoothstep(-0.32, 0.05, dot(p, uSun));
    float green = exp(-pow((low - 0.0143) / 0.0011, 2.0)) + 0.12 * smoothstep(0.0143, 0.004, low) * step(0.0, low);
    color = light + vec3(0.16, 0.42, 0.24) * green * 0.018 * night * step(b, 0.0);
    float away = acos(clamp(dot(dir, uSun), -1.0, 1.0));
    float disk = smoothstep(0.00545, 0.00445, away) * 60.0 + 0.8 * exp(-away * 60.0) + 0.06 * exp(-away * 16.0);
    vec3 sunColor = vec3(1.0, 0.95, 0.88) * disk * through * uSunDisk;
    color += sunColor;
    glow = min(1.0, sunColor.g);
  }
  outColor = vec4(color, glow);
}
`

export interface EarthTextures { transmittance: Texture; base: Texture; lights: Texture; empty: Texture }

export function earthMaterial(t: EarthTextures): RawShaderMaterial {
  return new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader: QUAD_VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: {
      uEye: { value: new Vector3() }, uRight: { value: new Vector3() }, uUp: { value: new Vector3() }, uBack: { value: new Vector3() }, uLens: { value: new Vector4() },
      uSun: { value: new Vector3(1, 0, 0) }, uTransmittance: { value: t.transmittance }, uBase: { value: t.base }, uBaseNext: { value: t.base }, uBaseMix: { value: 0 },
      uLights: { value: t.lights }, uLightsPatch: { value: t.lights }, uMask: { value: t.empty }, uPatch: { value: t.empty }, uPatchBox: { value: new Vector4(0, 0, 1, 1) }, uPatchMix: { value: 0 },
      uWin0: { value: t.empty }, uWin1: { value: t.empty }, uWin2: { value: t.empty },
      uWin: { value: Array.from({ length: WINDOW_LEVELS }, () => new Vector4(1, 0, 0, 0)) }, uWinSize: { value: new Vector2(8, 4) },
      uFlat: { value: 0 }, uBright: { value: 1 }, uSaturation: { value: 1 }, uCity: { value: 2.2 }, uMoon: { value: 0.012 }, uHaze: { value: 0.5 }, uSunDisk: { value: 1 },
    },
  })
}
