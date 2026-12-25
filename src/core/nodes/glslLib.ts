/**
 * Reusable pure GLSL ES 3.00 helper chunks keyed by logical dependency name.
 * All public symbols use the `sl_` / `SL_` prefix to avoid collisions with
 * GLSL built-ins, reserved keywords, or generated node variables.
 */

export const GLSL_LIB_DEPS: Record<string, string[]> = {
  constants: [],
  safeMath: [],
  hash: [],
  simplex2d: [],
  perlin2d: ['hash'],
  voronoi: ['hash'],
  fbm: ['simplex2d', 'perlin2d', 'safeMath'],
  domainWarp: ['fbm'],
  sdfShapes: ['constants'],
  sdfOps: [],
  hsv: [],
  cosinePalette: ['constants'],
  blendModes: [],
  pbrHelpers: ['constants', 'safeMath'],
  raymarch3d: ['constants', 'safeMath'],
};

export const GLSL_LIB: Record<string, string> = {
  constants: `const float SL_PI = 3.14159265359;
const float SL_TAU = 6.28318530718;`,

  safeMath: `vec2 sl_safeNormalize2(vec2 v) {
  float len = length(v);
  return len > 0.00001 ? v / len : vec2(0.0, 1.0);
}

vec3 sl_safeNormalize3(vec3 v) {
  float len = length(v);
  return len > 0.00001 ? v / len : vec3(0.0, 0.0, 1.0);
}

mat2 sl_rot2(float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return mat2(c, -s, s, c);
}`,

  hash: `float sl_hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float sl_hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 sl_hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec3 sl_hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}`,

  simplex2d: `vec3 sl_smod289_3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 sl_smod289_2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 sl_spermute3(vec3 x) { return sl_smod289_3(((x * 34.0) + 1.0) * x); }

float sl_snoise2(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = sl_smod289_2(i);
  vec3 p = sl_spermute3(sl_spermute3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}`,

  perlin2d: `vec2 sl_pgrad2(vec2 cell) {
  vec2 h = sl_hash22(cell) * 2.0 - 1.0;
  float len = length(h);
  return len > 0.00001 ? h / len : vec2(1.0, 0.0);
}

float sl_pnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(sl_pgrad2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(sl_pgrad2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(sl_pgrad2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(sl_pgrad2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.41421356;
}`,

  voronoi: `vec3 sl_voronoi(vec2 p, float jitter, float phase) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 rnd = sl_hash22(n + g);
      vec2 o = 0.5 + 0.5 * jitter * sin(phase + 6.28318530718 * rnd);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }

  float edgeDist = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 rnd = sl_hash22(n + g);
      vec2 o = 0.5 + 0.5 * jitter * sin(phase + 6.28318530718 * rnd);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.00001) {
        edgeDist = min(edgeDist, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }

  float f1 = sqrt(max(md, 0.0));
  float cellId = sl_hash21(n + mg);
  return vec3(f1, max(edgeDist, 0.0), cellId);
}`,

  fbm: `float sl_fbmSimplex(vec2 p, int octaves, float lacunarity, float gain) {
  float value = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  float norm = 0.0;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    value += amp * (sl_snoise2(p * freq) * 0.5 + 0.5);
    norm += amp;
    p = rot * p;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0.0 ? value / norm : 0.0;
}

float sl_fbmPerlin(vec2 p, int octaves, float lacunarity, float gain) {
  float value = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  float norm = 0.0;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    value += amp * (sl_pnoise2(p * freq) * 0.5 + 0.5);
    norm += amp;
    p = rot * p;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0.0 ? value / norm : 0.0;
}

float sl_fbmRidged(vec2 p, int octaves, float lacunarity, float gain) {
  float value = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  float norm = 0.0;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    float n = 1.0 - abs(sl_snoise2(p * freq));
    value += amp * (n * n);
    norm += amp;
    p = rot * p;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0.0 ? value / norm : 0.0;
}`,

  domainWarp: `vec2 sl_domainWarp(vec2 p, float strength, float scale, float speed, float t, int octaves) {
  vec2 sp = p * scale;
  float drift = t * speed;
  vec2 q = vec2(
    sl_fbmSimplex(sp + vec2(0.0, 0.0) + vec2(drift * 0.25, -drift * 0.15), octaves, 2.0, 0.5),
    sl_fbmSimplex(sp + vec2(5.2, 1.3) + vec2(-drift * 0.18, drift * 0.22), octaves, 2.0, 0.5)
  );
  return p + (q - 0.5) * strength;
}`,

  sdfShapes: `float sl_sdCircle(vec2 p, float r) {
  return length(p) - r;
}

float sl_sdBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

float sl_sdPolygon(vec2 p, float r, float sides) {
  float n = max(floor(sides + 0.5), 3.0);
  float an = SL_PI / n;
  float ang = (abs(p.x) + abs(p.y) > 0.00001) ? atan(p.x, p.y) : 0.0;
  float bn = mod(ang + SL_PI, 2.0 * an) - an;
  vec2 rp = length(p) * vec2(cos(bn), abs(sin(bn)));
  vec2 acs = vec2(cos(an), sin(an));
  vec2 ecs = vec2(0.0, 1.0);
  rp -= r * acs;
  rp += ecs * clamp(-dot(rp, ecs), 0.0, r * acs.y);
  return length(rp) * sign(rp.x);
}

float sl_sdStar(vec2 p, float r, float points, float innerRatio) {
  float n = max(floor(points + 0.5), 3.0);
  float m = mix(2.0, n, clamp(1.0 - innerRatio, 0.05, 0.95));
  float an = SL_PI / n;
  float en = SL_PI / m;
  vec2 acs = vec2(cos(an), sin(an));
  vec2 ecs = vec2(cos(en), sin(en));
  float ang = (abs(p.x) + abs(p.y) > 0.00001) ? atan(p.x, p.y) : 0.0;
  float bn = mod(ang + SL_PI, 2.0 * an) - an;
  vec2 q = length(p) * vec2(cos(bn), abs(sin(bn)));
  q -= r * acs;
  q += ecs * clamp(-dot(q, ecs), 0.0, r * acs.y / max(ecs.y, 0.0001));
  return length(q) * sign(q.x);
}`,

  sdfOps: `float sl_sdSmoothUnion(float d1, float d2, float k) {
  float kk = max(k, 0.0001);
  float h = clamp(0.5 + 0.5 * (d2 - d1) / kk, 0.0, 1.0);
  return mix(d2, d1, h) - kk * h * (1.0 - h);
}

float sl_sdSmoothSubtract(float d1, float d2, float k) {
  float kk = max(k, 0.0001);
  float h = clamp(0.5 - 0.5 * (d2 + d1) / kk, 0.0, 1.0);
  return mix(d1, -d2, h) + kk * h * (1.0 - h);
}`,

  hsv: `vec3 sl_rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 sl_hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}`,

  cosinePalette: `vec3 sl_cosinePalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return clamp(a + b * cos(SL_TAU * (c * t + d)), 0.0, 1.0);
}`,

  blendModes: `vec3 sl_blendMode(vec3 base, vec3 top, float opacity, int mode) {
  vec3 res = top;
  if (mode == 1) {
    res = base + top;
  } else if (mode == 2) {
    res = base * top;
  } else if (mode == 3) {
    res = 1.0 - (1.0 - base) * (1.0 - top);
  } else if (mode == 4) {
    vec3 lo = 2.0 * base * top;
    vec3 hi = 1.0 - 2.0 * (1.0 - base) * (1.0 - top);
    res = mix(lo, hi, step(vec3(0.5), base));
  } else if (mode == 5) {
    vec3 lo = 2.0 * base * top + base * base * (1.0 - 2.0 * top);
    vec3 hi = sqrt(max(base, vec3(0.0))) * (2.0 * top - 1.0) + 2.0 * base * (1.0 - top);
    res = mix(lo, hi, step(vec3(0.5), top));
  } else if (mode == 6) {
    res = abs(base - top);
  }
  return mix(base, res, clamp(opacity, 0.0, 1.0));
}`,

  pbrHelpers: `float sl_ggxDistribution(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(SL_PI * denom * denom, 0.0001);
}

float sl_smithGeometry(float NdotV, float NdotL, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  float gv = NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
  float gl = NdotL / max(NdotL * (1.0 - k) + k, 0.0001);
  return gv * gl;
}

vec3 sl_fresnelSchlick(float cosTheta, vec3 f0) {
  return f0 + (1.0 - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 sl_toneMapAces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / max(x * (c * x + d) + e, vec3(0.0001)), 0.0, 1.0);
}

vec3 sl_toneMapReinhard(vec3 x) {
  return x / (x + vec3(1.0));
}`,

  // Note: `sl_rot2` is provided via the `safeMath` dependency to avoid duplicate declarations.
  raymarch3d: `float sl_sdSphere3(vec3 p, float r) {
  return length(p) - r;
}

float sl_sdBox3(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, vec3(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float sl_sdTorus3(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float sl_smin3(float a, float b, float k) {
  float kk = max(k, 0.0001);
  float h = clamp(0.5 + 0.5 * (b - a) / kk, 0.0, 1.0);
  return mix(b, a, h) - kk * h * (1.0 - h);
}

vec3 sl_envSky(vec3 rd) {
  vec3 d = sl_safeNormalize3(rd);
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 nadir = vec3(0.04, 0.05, 0.11);
  vec3 horizon = vec3(0.24, 0.36, 0.58);
  vec3 zenith = vec3(0.07, 0.14, 0.32);
  vec3 sky = mix(nadir, horizon, smoothstep(0.18, 0.52, h));
  sky = mix(sky, zenith, smoothstep(0.5, 0.96, h));
  float horizonBand = exp(-abs(d.y) * 9.0);
  sky += vec3(0.32, 0.42, 0.68) * horizonBand * 0.45;
  vec3 sunDir = sl_safeNormalize3(vec3(0.55, 0.48, 0.68));
  float sunDot = max(dot(d, sunDir), 0.0);
  sky += vec3(1.0, 0.86, 0.68) * pow(sunDot, 48.0) * 1.15;
  sky += vec3(0.45, 0.62, 1.0) * pow(sunDot, 6.0) * 0.25;
  vec3 rimDir = sl_safeNormalize3(vec3(-0.72, 0.22, -0.65));
  sky += vec3(0.95, 0.28, 0.72) * pow(max(dot(d, rimDir), 0.0), 12.0) * 0.35;
  return sky;
}`,
};

/**
 * Resolves a set of helper chunk keys along with their transitive dependencies,
 * returning deduplicated keys in topological emission order and merged GLSL code.
 */
export function resolveGlslHelpers(requestedKeys: Iterable<string>): {
  keys: string[];
  code: string;
} {
  const visited = new Set<string>();
  const ordered: string[] = [];

  const visit = (key: string): void => {
    if (visited.has(key)) {
      return;
    }
    if (!(key in GLSL_LIB)) {
      return;
    }
    visited.add(key);
    const deps = GLSL_LIB_DEPS[key] ?? [];
    for (const dep of deps) {
      visit(dep);
    }
    ordered.push(key);
  };

  for (const key of requestedKeys) {
    visit(key);
  }

  return {
    keys: ordered,
    code: ordered.map((k) => GLSL_LIB[k]).join('\n\n'),
  };
}
