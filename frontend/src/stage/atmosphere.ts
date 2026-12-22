// Earth's atmosphere for the globe: air molecules, haze and ozone with measured coefficients (Hillaire 2020, table 1).
// The transmittance towards the sun is tabulated once; the shader then integrates scattering along every view ray.
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three'

const EARTH_M = 6.371 // Earth radius in 1000 km: turns coefficients per 10^6 m into coefficients per Earth radius
export const TOP = 1 + 80 / 6371 // upper edge of the modelled atmosphere, in Earth radii
const RAYLEIGH = [5.802, 13.558, 33.1].map((v) => v * EARTH_M)
const MIE_SCATTER = 3.996 * EARTH_M * 0.55 // clear air: the imagery already contains the real haze and smoke
const MIE_EXTINCT = 8.396 * EARTH_M * 0.55
const OZONE = [0.65, 1.881, 0.085].map((v) => v * EARTH_M)
const H_RAYLEIGH = 8 / 6371
const H_MIE = 1.2 / 6371
const LUT_WIDTH = 256
const LUT_HEIGHT = 64
const LUT_STEPS = 48

/** Optical depth from radius `r` upwards along a ray with cosine `mu` to the zenith, over `distance`. */
function opticalDepth(r: number, mu: number, distance: number): [number, number, number] {
  let ray = 0, mie = 0, ozone = 0
  for (let i = 0; i < LUT_STEPS; i++) {
    const t = ((i + 0.5) / LUT_STEPS) * distance, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - 1
    ray += Math.exp(-h / H_RAYLEIGH)
    mie += Math.exp(-h / H_MIE)
    ozone += Math.max(0, 1 - Math.abs(h * 6371 - 25) / 15)
  }
  const dt = distance / LUT_STEPS
  return [ray * dt, mie * dt, ozone * dt]
}

/** Table of the light that survives the way through the air; axes follow Bruneton & Neyret (2008). */
export function transmittanceTexture(): DataTexture {
  const data = new Uint16Array(LUT_WIDTH * LUT_HEIGHT * 4), H = Math.sqrt(TOP * TOP - 1), one = DataUtils.toHalfFloat(1)
  for (let j = 0; j < LUT_HEIGHT; j++) {
    const rho = (j / (LUT_HEIGHT - 1)) * H, r = Math.sqrt(rho * rho + 1), dMin = TOP - r, dMax = rho + H
    for (let i = 0; i < LUT_WIDTH; i++) {
      const d = dMin + (i / (LUT_WIDTH - 1)) * (dMax - dMin), mu = d === 0 ? 1 : Math.min(1, Math.max(-1, (H * H - rho * rho - d * d) / (2 * r * d)))
      const [ray, mie, ozone] = opticalDepth(r, mu, d), k = (j * LUT_WIDTH + i) * 4
      for (let c = 0; c < 3; c++) data[k + c] = DataUtils.toHalfFloat(Math.exp(-(RAYLEIGH[c] * ray + MIE_EXTINCT * mie + OZONE[c] * ozone)))
      data[k + 3] = one
    }
  }
  const t = new DataTexture(data, LUT_WIDTH, LUT_HEIGHT, RGBAFormat, HalfFloatType)
  t.minFilter = t.magFilter = LinearFilter
  t.wrapS = t.wrapT = ClampToEdgeWrapping
  t.needsUpdate = true
  return t
}

const v3 = (a: number[]) => `vec3(${a.map((x) => x.toFixed(5)).join(', ')})`

/** GLSL: `air(eye, dir, t0, t1, ground, sun, transmittance)` returns the light scattered towards the eye for a sun of strength 1. */
export const ATMOSPHERE_GLSL = /* glsl */ `
uniform sampler2D uTransmittance;
const float TOP = ${TOP.toFixed(8)};
const vec3 B_RAY = ${v3(RAYLEIGH)};
const float B_MIE = ${MIE_SCATTER.toFixed(5)};
const float E_MIE = ${MIE_EXTINCT.toFixed(5)};
const vec3 B_OZONE = ${v3(OZONE)};
const float H_RAY = ${H_RAYLEIGH.toFixed(10)};
const float H_MIE = ${H_MIE.toFixed(10)};

vec3 transmittance(float r, float mu) {
  float H = sqrt(TOP * TOP - 1.0), rho = sqrt(max(0.0, (r - 1.0) * (r + 1.0)));
  float d = max(0.0, -r * mu + sqrt(max(0.0, r * r * (mu * mu - 1.0) + TOP * TOP)));
  float dMin = TOP - r, dMax = rho + H;
  vec2 size = vec2(${LUT_WIDTH}.0, ${LUT_HEIGHT}.0), uv = clamp(vec2((d - dMin) / (dMax - dMin), rho / H), 0.0, 1.0);
  return textureLod(uTransmittance, uv * (size - 1.0) / size + 0.5 / size, 0.0).rgb;
}

/** Sunlight arriving at radius r where the sun stands at cosine mu; the edge is as soft as the sun is wide. */
vec3 sunlight(float r, float mu) {
  float horizon = -sqrt(max(0.0, 1.0 - 1.0 / (r * r)));
  return transmittance(r, mu) * smoothstep(-0.0075, 0.0075, mu - horizon);
}

vec3 density(float h) {
  return vec3(exp(-h / H_RAY), exp(-h / H_MIE), max(0.0, 1.0 - abs(h * 6371.0 - 25.0) / 15.0));
}

/** Position along the ray for 0..1: samples gather where the air is dense. */
float along(float s, float t0, float t1, float tLow, bool ground) {
  if (ground) return t1 - (t1 - t0) * (1.0 - s) * (1.0 - s);
  if (tLow <= t0) return t0 + (t1 - t0) * s * s;
  float u = 2.0 * s - 1.0;
  return u < 0.0 ? tLow - (tLow - t0) * u * u : tLow + (t1 - tLow) * u * u;
}

vec3 air(vec3 eye, vec3 dir, float t0, float t1, bool ground, vec3 sun, out vec3 through) {
  int n = ground ? 12 : 22;
  float cosView = dot(dir, sun), tLow = -dot(eye, dir);
  float phaseRay = 0.0596831 * (1.0 + cosView * cosView);
  const float g = 0.78;
  float phaseMie = 0.1193662 * ((1.0 - g * g) * (1.0 + cosView * cosView)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * cosView, 1.5));
  vec3 depth = vec3(0.0), light = vec3(0.0);
  float a = along(0.0, t0, t1, tLow, ground);
  for (int i = 0; i < n; i++) {
    float b = along(float(i + 1) / float(n), t0, t1, tLow, ground), t = 0.5 * (a + b), dt = b - a;
    a = b;
    vec3 p = eye + dir * t;
    float r = length(p), mu = dot(p, sun) / r;
    vec3 d = density(max(0.0, r - 1.0)) * dt;
    vec3 half_ = B_RAY * (depth.x + 0.5 * d.x) + E_MIE * (depth.y + 0.5 * d.y) + B_OZONE * (depth.z + 0.5 * d.z);
    vec3 s = B_RAY * d.x * phaseRay + B_MIE * d.y * phaseMie;
    // light scattered more than once: soft, without direction, and it reaches a little past the terminator
    vec3 again = (B_RAY * d.x + B_MIE * d.y) * vec3(0.0085, 0.0098, 0.0115) * smoothstep(-0.18, 0.35, mu);
    light += exp(-half_) * (s * sunlight(r, mu) + again);
    depth += d;
  }
  through = exp(-(B_RAY * depth.x + E_MIE * depth.y + B_OZONE * depth.z));
  return light * 3.14159265;
}
`
