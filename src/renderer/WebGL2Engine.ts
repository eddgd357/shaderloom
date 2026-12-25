import type {
  CompileDiagnostic,
  CompileResult,
  EnvironmentPreset,
  PbrChannel,
  PreviewMode,
  RenderPassSpec,
  TelemetryStats,
  UniformSpec,
} from '../core/types';
import { getMeshGeometry } from './MeshGeometry';

export interface WebGL2EngineCallbacks {
  onDiagnostics?: (diagnostics: CompileDiagnostic[]) => void;
  onTelemetry?: (stats: TelemetryStats) => void;
  onContextLost?: (lost: boolean) => void;
}

export type ImageTextureSource =
  | HTMLImageElement
  | ImageBitmap
  | HTMLCanvasElement;

interface FramebufferTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
  wrapMode: 'repeat' | 'clamp';
}

interface CompiledPass {
  spec: RenderPassSpec;
  program: WebGLProgram;
  uTime: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uMouse: WebGLUniformLocation | null;
  uFrame: WebGLUniformLocation | null;
  uAudioBass: WebGLUniformLocation | null;
  uAudioMid: WebGLUniformLocation | null;
  uAudioTreble: WebGLUniformLocation | null;
  uAudioLevel: WebGLUniformLocation | null;
  passSamplers: Array<{
    name: string;
    upstreamIndex: number;
    location: WebGLUniformLocation | null;
  }>;
  uniforms: Array<{
    spec: UniformSpec;
    location: WebGLUniformLocation | null;
  }>;
}

interface GpuMesh {
  vao: WebGLVertexArrayObject;
  vboPos: WebGLBuffer;
  vboNorm: WebGLBuffer;
  vboTan: WebGLBuffer;
  vboUv: WebGLBuffer;
  ibo: WebGLBuffer;
  indexCount: number;
}

interface PbrUniformLocations {
  uViewProj: WebGLUniformLocation | null;
  uCameraPos: WebGLUniformLocation | null;
  uDispScale: WebGLUniformLocation | null;
  uEnvMode: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uHasPbr: WebGLUniformLocation | null;
  uHasAlbedo: WebGLUniformLocation | null;
  uHasNormal: WebGLUniformLocation | null;
  uHasRoughness: WebGLUniformLocation | null;
  uHasHeight: WebGLUniformLocation | null;
  uFinalTex: WebGLUniformLocation | null;
  uAlbedoTex: WebGLUniformLocation | null;
  uNormalTex: WebGLUniformLocation | null;
  uRoughnessTex: WebGLUniformLocation | null;
  uHeightTex: WebGLUniformLocation | null;
}

const FULLSCREEN_VERTEX_SHADER = `#version 300 es
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const BLIT_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uBlitTex;
void main() { fragColor = texture(uBlitTex, vUv); }`;

const BACKDROP_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform int uEnvMode;
uniform vec2 uResolution;

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float dist = length(p * vec2(0.88, 1.05));
  float vignette = 1.0 - smoothstep(0.18, 1.15, dist);
  float hDiff = (vUv.y - 0.36) * 3.1;
  float horizon = exp(-(hDiff * hDiff));

  vec3 baseDark = vec3(0.0275, 0.0392, 0.0667); // #070a11
  vec3 centerCol = vec3(0.095, 0.125, 0.195);
  vec3 horizonTint = vec3(0.10, 0.14, 0.22);

  if (uEnvMode == 1) {
    baseDark = vec3(0.038, 0.022, 0.038);
    centerCol = vec3(0.165, 0.088, 0.125);
    horizonTint = vec3(0.26, 0.115, 0.075);
  } else if (uEnvMode == 2) {
    baseDark = vec3(0.020, 0.028, 0.058);
    centerCol = vec3(0.055, 0.132, 0.225);
    horizonTint = vec3(0.145, 0.052, 0.195);
  } else if (uEnvMode == 3) {
    baseDark = vec3(0.018, 0.022, 0.029);
    centerCol = vec3(0.082, 0.092, 0.112);
    horizonTint = vec3(0.11, 0.12, 0.145);
  }

  vec3 col = mix(baseDark, centerCol, vignette * 0.72);
  col += horizonTint * horizon * 0.24 * (0.55 + 0.45 * vignette);
  // Subtle micro-dither to prevent 8-bit gradient banding.
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += grain * (1.0 / 255.0);
  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}`;

const PBR_VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aTangent;
layout(location = 3) in vec2 aUv;

uniform mat4 uViewProj;
uniform float uDispScale;
uniform int uHasHeight;
uniform sampler2D uHeightTex;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vTangent;
out vec2 vUv;

void main() {
  vec3 n = normalize(aNormal);
  float disp = 0.0;
  if (uHasHeight == 1) {
    float h = texture(uHeightTex, aUv).r;
    disp = clamp((h - 0.5) * 2.0 * uDispScale, -0.22, 0.22);
  }
  vec3 worldPos = aPosition + n * disp;
  vWorldPos = worldPos;
  vNormal = n;
  vTangent = normalize(aTangent);
  vUv = aUv;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}`;

const PBR_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vTangent;
in vec2 vUv;

out vec4 fragColor;

uniform vec3 uCameraPos;
uniform float uDispScale;
uniform int uEnvMode;
uniform float uTime;
uniform int uHasPbr;
uniform int uHasAlbedo;
uniform int uHasNormal;
uniform int uHasRoughness;
uniform int uHasHeight;

uniform sampler2D uFinalTex;
uniform sampler2D uAlbedoTex;
uniform sampler2D uNormalTex;
uniform sampler2D uRoughnessTex;
uniform sampler2D uHeightTex;

const float PI = 3.14159265359;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float distributionGGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-5);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
}

float geometrySmith(float NdotV, float NdotL, float roughness) {
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 fresnelSchlickRoughness(float cosTheta, vec3 F0, float roughness) {
  return F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 sampleEnv(vec3 dir, float roughness, int envMode) {
  vec3 d = normalize(dir);
  float soft = mix(0.015, 0.45, roughness * roughness);
  float atten = mix(1.0, 0.42, roughness);
  float up = d.y * 0.5 + 0.5;

  if (envMode == 1) {
    // Sunset: glowing amber low sun, magenta horizon, twilight indigo zenith.
    vec3 sky = mix(vec3(0.11, 0.04, 0.08), vec3(0.14, 0.16, 0.42), smoothstep(0.35, 1.0, up));
    float bDiff = (d.y - 0.06) * mix(5.5, 2.2, roughness);
    float band = exp(-(bDiff * bDiff));
    sky += vec3(1.35, 0.42, 0.24) * band * 0.65;
    vec3 sunDir = normalize(vec3(0.62, 0.28, 0.72));
    float sun = smoothstep(0.955 - soft * 0.6, 0.996, dot(d, sunDir));
    float sunGlow = pow(max(dot(d, sunDir), 0.0), mix(18.0, 4.0, roughness));
    vec3 rimDir = normalize(vec3(-0.8, 0.45, -0.35));
    float rim = smoothstep(0.76 - soft, 0.96, dot(d, rimDir));
    return sky + vec3(3.4, 1.75, 0.78) * sun * atten + vec3(1.1, 0.42, 0.18) * sunGlow * 0.55 + vec3(0.95, 0.35, 0.85) * rim * 0.45 * atten;
  }

  if (envMode == 2) {
    // Cyber: electric cyan top strip, magenta flank ribbon, deep indigo abyss.
    vec3 sky = mix(vec3(0.02, 0.02, 0.07), vec3(0.05, 0.09, 0.22), up);
    vec3 cyanDir = normalize(vec3(-0.55, 0.74, 0.38));
    float cyanPanel = smoothstep(0.74 - soft, 0.94, dot(d, cyanDir));
    vec3 magDir = normalize(vec3(0.82, 0.12, 0.55));
    float magPanel = smoothstep(0.72 - soft, 0.93, dot(d, magDir));
    vec3 rimDir = normalize(vec3(0.15, -0.15, -0.98));
    float rim = smoothstep(0.80 - soft, 0.95, dot(d, rimDir));
    return sky
      + vec3(0.28, 2.35, 2.85) * cyanPanel * atten
      + vec3(2.45, 0.28, 1.95) * magPanel * atten
      + vec3(0.55, 0.85, 2.1) * rim * 0.48 * atten;
  }

  if (envMode == 3) {
    // Obsidian: high-contrast silver studio softboxes against deep charcoal.
    vec3 sky = mix(vec3(0.015, 0.017, 0.022), vec3(0.09, 0.10, 0.12), up);
    vec3 keyBox = normalize(vec3(0.45, 0.78, 0.42));
    float keySoft = smoothstep(0.84 - soft * 0.9, 0.97, dot(d, keyBox));
    vec3 edgeStrip = normalize(vec3(-0.88, 0.24, 0.40));
    float edge = smoothstep(0.85 - soft * 0.8, 0.97, dot(d, edgeStrip));
    float hDiff = d.y * mix(11.0, 3.0, roughness);
    float horizon = exp(-(hDiff * hDiff));
    return sky
      + vec3(2.9, 2.95, 3.05) * keySoft * atten
      + vec3(1.5, 1.65, 1.9) * edge * 0.75 * atten
      + vec3(0.24, 0.27, 0.32) * horizon * 0.45;
  }

  // Studio (default): clean overhead softbox, warm bounce panel, cool rim strip.
  vec3 sky = mix(vec3(0.055, 0.065, 0.09), vec3(0.26, 0.31, 0.40), smoothstep(0.0, 1.0, up));
  vec3 topBox = normalize(vec3(0.32, 0.84, 0.44));
  float keyPanel = smoothstep(0.70 - soft, 0.93, dot(d, topBox));
  vec3 fillBox = normalize(vec3(-0.78, 0.30, 0.54));
  float fillPanel = smoothstep(0.68 - soft, 0.92, dot(d, fillBox));
  vec3 rimBox = normalize(vec3(0.22, 0.46, -0.86));
  float rimPanel = smoothstep(0.76 - soft, 0.95, dot(d, rimBox));
  return sky
    + vec3(2.45, 2.40, 2.30) * keyPanel * atten
    + vec3(0.85, 1.08, 1.45) * fillPanel * 0.72 * atten
    + vec3(1.25, 1.42, 1.75) * rimPanel * 0.58 * atten;
}

vec3 sampleIrradiance(vec3 n, int envMode) {
  float up = n.y * 0.5 + 0.5;
  if (envMode == 1) {
    return mix(vec3(0.11, 0.05, 0.06), vec3(0.38, 0.26, 0.32), up);
  }
  if (envMode == 2) {
    return mix(vec3(0.05, 0.04, 0.11), vec3(0.16, 0.28, 0.42), up);
  }
  if (envMode == 3) {
    return mix(vec3(0.03, 0.035, 0.045), vec3(0.18, 0.19, 0.22), up);
  }
  return mix(vec3(0.11, 0.12, 0.15), vec3(0.34, 0.37, 0.44), up);
}

void main() {
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 nBase = normalize(vNormal);
  if (!gl_FrontFacing) {
    nBase = -nBase;
  }
  vec3 tOrtho = vTangent - nBase * dot(nBase, vTangent);
  vec3 tBase = length(tOrtho) > 1e-5 ? normalize(tOrtho) : vec3(1.0, 0.0, 0.0);
  vec3 bBase = normalize(cross(nBase, tBase));
  mat3 TBN = mat3(tBase, bBase, nBase);

  vec3 N = nBase;
  if (uHasNormal == 1) {
    vec3 mapN = texture(uNormalTex, vUv).xyz * 2.0 - 1.0;
    N = normalize(TBN * normalize(vec3(mapN.xy * 1.15, max(mapN.z, 0.05))));
  } else if (uHasHeight == 1) {
    vec2 e = vec2(1.0 / 512.0, 0.0);
    float hL = texture(uHeightTex, vUv - e.xy).r;
    float hR = texture(uHeightTex, vUv + e.xy).r;
    float hD = texture(uHeightTex, vUv - e.yx).r;
    float hU = texture(uHeightTex, vUv + e.yx).r;
    float bumpStrength = clamp(uDispScale * 26.0, 0.85, 3.8);
    N = normalize(TBN * normalize(vec3((hL - hR) * bumpStrength, (hD - hU) * bumpStrength, 1.0)));
  }

  float NdotV = max(dot(N, V), 1e-4);
  vec3 R = reflect(-V, N);

  vec3 keyDir = normalize(vec3(0.55, 0.68, 0.48));
  vec3 fillDir = normalize(vec3(-0.72, 0.24, 0.64));
  vec3 keyCol = vec3(2.35, 2.28, 2.15);
  vec3 fillCol = vec3(0.65, 0.82, 1.18);
  vec3 rimTint = vec3(0.65, 0.82, 1.10);

  if (uEnvMode == 1) {
    keyDir = normalize(vec3(0.64, 0.34, 0.68));
    keyCol = vec3(2.75, 1.55, 0.92);
    fillCol = vec3(0.72, 0.38, 0.78);
    rimTint = vec3(1.15, 0.56, 0.38);
  } else if (uEnvMode == 2) {
    keyDir = normalize(vec3(-0.48, 0.66, 0.58));
    keyCol = vec3(0.68, 2.25, 2.55);
    fillCol = vec3(1.95, 0.42, 1.65);
    rimTint = vec3(0.32, 1.15, 1.45);
  } else if (uEnvMode == 3) {
    keyDir = normalize(vec3(0.46, 0.74, 0.48));
    keyCol = vec3(2.65, 2.68, 2.75);
    fillCol = vec3(0.48, 0.52, 0.62);
    rimTint = vec3(0.88, 0.92, 1.05);
  }

  float fresnelRim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.4);

  if (uHasPbr == 1) {
    vec3 albedoSample = (uHasAlbedo == 1)
      ? texture(uAlbedoTex, vUv).rgb
      : texture(uFinalTex, vUv).rgb;
    vec3 albedo = pow(clamp(albedoSample, 0.0, 1.0), vec3(2.2));
    float roughness = (uHasRoughness == 1)
      ? clamp(texture(uRoughnessTex, vUv).r, 0.06, 0.98)
      : 0.34;
    float metallic = (uEnvMode == 3) ? 0.24 : 0.14;
    float ao = (uHasHeight == 1)
      ? mix(0.58, 1.0, smoothstep(0.0, 0.72, texture(uHeightTex, vUv).r))
      : 1.0;

    vec3 F0 = mix(vec3(0.045), albedo, metallic);
    vec3 Lo = vec3(0.0);

    // Key light (Cook-Torrance GGX).
    {
      vec3 L = keyDir;
      vec3 H = normalize(V + L);
      float NdotL = max(dot(N, L), 0.0);
      float NdotH = max(dot(N, H), 0.0);
      float HdotV = max(dot(H, V), 0.0);
      float D = distributionGGX(NdotH, roughness);
      float G = geometrySmith(NdotV, NdotL, roughness);
      vec3 F = fresnelSchlick(HdotV, F0);
      vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
      vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
      Lo += (kD * albedo / PI + spec) * keyCol * NdotL;
    }

    // Fill light.
    {
      vec3 L = fillDir;
      vec3 H = normalize(V + L);
      float NdotL = max(dot(N, L), 0.0);
      float NdotH = max(dot(N, H), 0.0);
      float HdotV = max(dot(H, V), 0.0);
      float D = distributionGGX(NdotH, roughness);
      float G = geometrySmith(NdotV, NdotL, roughness);
      vec3 F = fresnelSchlick(HdotV, F0);
      vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
      vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
      Lo += (kD * albedo / PI + spec) * fillCol * NdotL;
    }

    vec3 Fenv = fresnelSchlickRoughness(NdotV, F0, roughness);
    vec3 kDenv = (vec3(1.0) - Fenv) * (1.0 - metallic);
    vec3 irradiance = sampleIrradiance(N, uEnvMode);
    vec3 envSpec = sampleEnv(R, roughness, uEnvMode);
    vec3 ambient = (kDenv * albedo * irradiance + envSpec * Fenv * 0.72) * ao;
    vec3 rim = rimTint * fresnelRim * mix(0.28, 0.08, roughness);

    vec3 color = ambient + Lo + rim;
    // Subtle breathing glint so studio highlights feel alive when inspecting materials.
    float shimmer = 0.015 * sin(uTime * 0.6) * fresnelRim;
    color += rimTint * shimmer;
    color = acesToneMap(color);
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
    fragColor = vec4(color, 1.0);
    return;
  }

  // Non-PBR mode: wrap procedural artwork richly onto the 3D mesh with studio Fresnel & specular.
  vec3 finalTex = clamp(texture(uFinalTex, vUv).rgb, 0.0, 1.0);
  vec3 artLin = pow(finalTex, vec3(2.2));
  float wrapDiff = smoothstep(-0.38, 1.0, dot(N, keyDir));
  float shade = mix(0.74, 1.18, wrapDiff);

  float roughness = 0.22;
  vec3 F0 = vec3(0.055);
  vec3 Hkey = normalize(V + keyDir);
  float NdotL = max(dot(N, keyDir), 0.0);
  float NdotH = max(dot(N, Hkey), 0.0);
  float HdotV = max(dot(Hkey, V), 0.0);
  float D = distributionGGX(NdotH, roughness);
  float G = geometrySmith(NdotV, NdotL, roughness);
  vec3 F = fresnelSchlick(HdotV, F0);
  vec3 spec = ((D * G * F) / max(4.0 * NdotV * NdotL, 1e-4)) * keyCol * NdotL * 0.42;

  vec3 Fenv = fresnelSchlickRoughness(NdotV, F0, roughness);
  vec3 envRefl = sampleEnv(R, 0.18, uEnvMode) * Fenv * 0.48;
  vec3 rim = rimTint * fresnelRim * 0.28;

  vec3 color = artLin * shade + spec + envRefl + rim;
  color = acesToneMap(color * 1.15);
  color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(color, 1.0);
}`;

const ENV_MODE_MAP: Record<EnvironmentPreset, number> = {
  studio: 0,
  sunset: 1,
  cyber: 2,
  obsidian: 3,
};

const DEFAULT_CAMERA_YAW = 0.45;
const DEFAULT_CAMERA_PITCH = 0.30;
const DEFAULT_CAMERA_DISTANCE = 2.85;
const MIN_CAMERA_DISTANCE = 1.5;
const MAX_CAMERA_DISTANCE = 5.5;
const MAX_CAMERA_PITCH = 1.42;
const AUTO_ROTATE_SPEED = 0.24;

const TELEMETRY_INTERVAL_MS = 500;
const MAX_DELTA_SECONDS = 0.25;
const ERROR_LINE_REGEX = /ERROR:\s*\d+:(\d+):/gi;
const WARNING_LINE_REGEX = /WARNING:\s*\d+:(\d+):/gi;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function createPerspectiveMatrix(
  fovYRad: number,
  aspect: number,
  near: number,
  far: number
): Float32Array {
  const f = 1.0 / Math.tan(fovYRad * 0.5);
  const nf = 1.0 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(aspect, 1e-4);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function createLookAtMatrix(
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  centerX: number,
  centerY: number,
  centerZ: number
): Float32Array {
  let zx = eyeX - centerX;
  let zy = eyeY - centerY;
  let zz = eyeZ - centerZ;
  let len = Math.hypot(zx, zy, zz);
  if (len <= 1e-6) {
    zx = 0;
    zy = 0;
    zz = 1;
  } else {
    zx /= len;
    zy /= len;
    zz /= len;
  }

  // Up = (0, 1, 0), right = cross(up, z)
  let xx = zz;
  let xy = 0;
  let xz = -zx;
  len = Math.hypot(xx, xy, xz);
  if (len <= 1e-6) {
    xx = 1;
    xy = 0;
    xz = 0;
  } else {
    xx /= len;
    xy /= len;
    xz /= len;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eyeX + xy * eyeY + xz * eyeZ);
  out[13] = -(yx * eyeX + yy * eyeY + yz * eyeZ);
  out[14] = -(zx * eyeX + zy * eyeY + zz * eyeZ);
  out[15] = 1;
  return out;
}

function multiplyMat4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function isSourceReady(source: ImageTextureSource): boolean {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return source.complete && source.naturalWidth > 0 && source.naturalHeight > 0;
  }
  return source.width > 0 && source.height > 0;
}

function parseShaderInfoLog(
  infoLog: string,
  pass: RenderPassSpec,
  stageLabel: string
): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  const trimmedLog = infoLog.trim();
  if (!trimmedLog) {
    diagnostics.push({
      severity: 'error',
      message: `[${pass.label}] ${stageLabel} shader compilation failed.`,
      nodeId: pass.nodeId,
    });
    return diagnostics;
  }

  const lines = trimmedLog.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === '\0') {
      continue;
    }

    ERROR_LINE_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null = ERROR_LINE_REGEX.exec(line);
    if (match) {
      while (match) {
        const lineNum = Number.parseInt(match[1], 10);
        const messageBody = line.slice(match.index + match[0].length).trim() || line;
        const mappedNodeId = Number.isFinite(lineNum)
          ? (pass.lineToNode[lineNum] ?? pass.nodeId)
          : pass.nodeId;
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Line ${lineNum}: ${messageBody}`,
          nodeId: mappedNodeId,
          line: Number.isFinite(lineNum) ? lineNum : undefined,
        });
        match = ERROR_LINE_REGEX.exec(line);
      }
      continue;
    }

    WARNING_LINE_REGEX.lastIndex = 0;
    match = WARNING_LINE_REGEX.exec(line);
    if (match) {
      const lineNum = Number.parseInt(match[1], 10);
      const messageBody = line.slice(match.index + match[0].length).trim() || line;
      const mappedNodeId = Number.isFinite(lineNum)
        ? (pass.lineToNode[lineNum] ?? pass.nodeId)
        : pass.nodeId;
      diagnostics.push({
        severity: 'warning',
        message: `[${pass.label}] Line ${lineNum}: ${messageBody}`,
        nodeId: mappedNodeId,
        line: Number.isFinite(lineNum) ? lineNum : undefined,
      });
      continue;
    }

    diagnostics.push({
      severity: /\bwarning\b/i.test(line) ? 'warning' : 'error',
      message: `[${pass.label}] ${line}`,
      nodeId: pass.nodeId,
    });
  }

  return diagnostics;
}

export class WebGL2Engine {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: WebGL2EngineCallbacks;

  private gl: WebGL2RenderingContext | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vertexShader: WebGLShader | null = null;
  private blitProgram: WebGLProgram | null = null;
  private uBlitTex: WebGLUniformLocation | null = null;
  private backdropProgram: WebGLProgram | null = null;
  private uBackdropEnvMode: WebGLUniformLocation | null = null;
  private uBackdropResolution: WebGLUniformLocation | null = null;
  private pbrProgram: WebGLProgram | null = null;
  private pbrUniforms: PbrUniformLocations | null = null;
  private fallbackTexture: WebGLTexture | null = null;
  private meshGpus = new Map<Exclude<PreviewMode, '2d'>, GpuMesh>();

  private compileResult: CompileResult | null = null;
  private initDiagnostics: CompileDiagnostic[] = [];
  private compiledPasses: CompiledPass[] = [];
  private passByIndex = new Map<number, CompiledPass>();
  private referencedPassIndices = new Set<number>();
  private displayTargets = new Map<number, FramebufferTarget>();

  private imageTextures = new Map<string, WebGLTexture>();
  private imageSources = new Map<string, ImageTextureSource>();

  private playing = true;
  private activeChannel: PbrChannel = 'final';
  private previewMode: PreviewMode = '2d';
  private envPreset: EnvironmentPreset = 'studio';
  private autoRotate = true;
  private displacementScale = 0.08;

  private cameraYaw = DEFAULT_CAMERA_YAW;
  private cameraPitch = DEFAULT_CAMERA_PITCH;
  private cameraDistance = DEFAULT_CAMERA_DISTANCE;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private audioBass = 0;
  private audioMid = 0;
  private audioTreble = 0;
  private audioLevel = 0;

  private elapsedTime = 0;
  private frameCount = 0;
  private mouseX = 0.5;
  private mouseY = 0.5;
  private maxBoundTextureUnits = 0;

  private rafId: number | null = null;
  private lastTimestamp: number | null = null;
  private telemetryElapsedMs = 0;
  private telemetryFrameTimeSumMs = 0;
  private telemetryFrames = 0;

  private contextLost = false;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  private readonly handlePointerDown: (event: PointerEvent) => void;
  private readonly handlePointerMove: (event: PointerEvent) => void;
  private readonly handlePointerUp: (event: PointerEvent) => void;
  private readonly handleWheel: (event: WheelEvent) => void;
  private readonly handleContextLost: (event: Event) => void;
  private readonly handleContextRestored: () => void;
  private readonly tick: (timestamp: number) => void;

  constructor(canvas: HTMLCanvasElement, callbacks: WebGL2EngineCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.handlePointerDown = (event: PointerEvent) => {
      if (this.previewMode === '2d' || event.button !== 0) {
        return;
      }
      this.activePointerId = event.pointerId;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic pointer events.
      }
    };

    this.handlePointerMove = (event: PointerEvent) => {
      if (this.previewMode !== '2d') {
        if (this.activePointerId === event.pointerId) {
          const dx = event.clientX - this.lastPointerX;
          const dy = event.clientY - this.lastPointerY;
          this.lastPointerX = event.clientX;
          this.lastPointerY = event.clientY;
          this.orbitCamera(-dx * 0.0085, dy * 0.0085);
        }
        return;
      }

      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      this.mouseX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      this.mouseY = clamp(1 - (event.clientY - rect.top) / rect.height, 0, 1);
      if (!this.playing) {
        this.renderFrame();
      }
    };

    this.handlePointerUp = (event: PointerEvent) => {
      if (this.activePointerId !== event.pointerId) {
        return;
      }
      this.activePointerId = null;
      try {
        this.canvas.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore release errors when pointer was already released.
      }
    };

    this.handleWheel = (event: WheelEvent) => {
      if (this.previewMode === '2d') {
        return;
      }
      event.preventDefault();
      const delta = Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 120) * 0.004;
      this.zoomCamera(delta);
    };

    this.handleContextLost = (event: Event) => {
      event.preventDefault();
      this.contextLost = true;
      this.stopLoop();
      this.clearGlReferences();
      this.callbacks.onContextLost?.(true);
    };

    this.handleContextRestored = () => {
      if (this.disposed) {
        return;
      }
      this.contextLost = false;
      this.initGlResources();
      this.reuploadAllImageTextures();
      if (this.compileResult) {
        this.compilePasses(this.compileResult);
      }
      this.callbacks.onContextLost?.(false);
      this.renderFrame();
      if (this.playing) {
        this.startLoop();
      }
    };

    this.tick = (timestamp: number) => {
      if (this.disposed || !this.playing || this.contextLost) {
        this.rafId = null;
        return;
      }

      if (this.lastTimestamp === null) {
        this.lastTimestamp = timestamp;
      }
      const rawDtMs = Math.max(0, timestamp - this.lastTimestamp);
      this.lastTimestamp = timestamp;

      const dtSeconds = Math.min(rawDtMs / 1000, MAX_DELTA_SECONDS);
      this.elapsedTime += dtSeconds;
      this.frameCount += 1;

      if (
        this.previewMode !== '2d' &&
        this.activeChannel === 'final' &&
        this.autoRotate &&
        this.activePointerId === null
      ) {
        this.cameraYaw += dtSeconds * AUTO_ROTATE_SPEED;
      }

      this.renderFrame();

      this.telemetryElapsedMs += rawDtMs;
      this.telemetryFrameTimeSumMs += rawDtMs;
      this.telemetryFrames += 1;

      if (this.telemetryElapsedMs >= TELEMETRY_INTERVAL_MS && this.telemetryFrames > 0) {
        const fps = (this.telemetryFrames * 1000) / this.telemetryElapsedMs;
        const frameMs = this.telemetryFrameTimeSumMs / this.telemetryFrames;
        this.callbacks.onTelemetry?.({
          fps: Math.round(fps * 10) / 10,
          frameMs: Math.round(frameMs * 100) / 100,
          width: this.canvas.width,
          height: this.canvas.height,
        });
        this.telemetryElapsedMs = 0;
        this.telemetryFrameTimeSumMs = 0;
        this.telemetryFrames = 0;
      }

      this.rafId = window.requestAnimationFrame(this.tick);
    };

    const gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      antialias: true,
      alpha: false,
      premultipliedAlpha: false,
    });

    if (!gl) {
      this.callbacks.onDiagnostics?.([
        {
          severity: 'error',
          message:
            'WebGL2 is unavailable in this browser or environment. Please enable hardware acceleration or use a WebGL2-capable browser.',
        },
      ]);
      return;
    }

    this.gl = gl;
    this.initGlResources();
    this.attachEvents();
    this.updateCanvasSize();
    this.startLoop();
  }

  public isWebGL2Supported(): boolean {
    return this.gl !== null;
  }

  public setCompileResult(result: CompileResult): void {
    this.compileResult = result;
    if (!this.gl || this.contextLost || this.disposed) {
      return;
    }
    this.compilePasses(result);
    this.renderFrame();
  }

  public setPlaying(playing: boolean): void {
    if (this.playing === playing) {
      return;
    }
    this.playing = playing;
    if (playing) {
      this.lastTimestamp = null;
      this.startLoop();
    } else {
      this.stopLoop();
      this.lastTimestamp = null;
    }
  }

  public resetTime(): void {
    this.elapsedTime = 0;
    this.frameCount = 0;
    this.lastTimestamp = null;
    this.renderFrame();
  }

  public setChannel(channel: PbrChannel): void {
    this.activeChannel = channel;
    this.renderFrame();
  }

  public setPreviewMode(mode: PreviewMode): void {
    if (this.previewMode === mode) {
      return;
    }
    this.previewMode = mode;
    this.activePointerId = null;
    this.renderFrame();
  }

  public setEnvironment(env: EnvironmentPreset): void {
    if (this.envPreset === env) {
      return;
    }
    this.envPreset = env;
    this.renderFrame();
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = Boolean(enabled);
  }

  public setDisplacementScale(scale: number): void {
    this.displacementScale = clamp(scale, 0, 0.35);
    if (!this.playing) {
      this.renderFrame();
    }
  }

  public orbitCamera(deltaYaw: number, deltaPitch: number): void {
    if (Number.isFinite(deltaYaw)) {
      this.cameraYaw += deltaYaw;
    }
    if (Number.isFinite(deltaPitch)) {
      this.cameraPitch = clamp(
        this.cameraPitch + deltaPitch,
        -MAX_CAMERA_PITCH,
        MAX_CAMERA_PITCH
      );
    }
    if (!this.playing) {
      this.renderFrame();
    }
  }

  public zoomCamera(delta: number): void {
    if (!Number.isFinite(delta)) {
      return;
    }
    this.cameraDistance = clamp(
      this.cameraDistance + delta,
      MIN_CAMERA_DISTANCE,
      MAX_CAMERA_DISTANCE
    );
    if (!this.playing) {
      this.renderFrame();
    }
  }

  public resetCamera(): void {
    this.cameraYaw = DEFAULT_CAMERA_YAW;
    this.cameraPitch = DEFAULT_CAMERA_PITCH;
    this.cameraDistance = DEFAULT_CAMERA_DISTANCE;
    this.renderFrame();
  }

  public setAudioBands(bands: {
    bass: number;
    mid: number;
    treble: number;
    level: number;
  }): void {
    this.audioBass = clamp(bands.bass, 0, 1);
    this.audioMid = clamp(bands.mid, 0, 1);
    this.audioTreble = clamp(bands.treble, 0, 1);
    this.audioLevel = clamp(bands.level, 0, 1);
  }

  public uploadImageTexture(nodeId: string, source: ImageTextureSource): void {
    this.imageSources.set(nodeId, source);
    if (!this.gl || this.contextLost || this.disposed) {
      return;
    }
    if (!isSourceReady(source)) {
      return;
    }
    this.uploadSourceToGlTexture(nodeId, source);
    this.renderFrame();
  }

  public renderFrame(): void {
    const gl = this.gl;
    if (!gl || this.contextLost || this.disposed) {
      return;
    }

    const width = this.canvas.width;
    const height = this.canvas.height;
    if (width <= 0 || height <= 0) {
      return;
    }

    if (this.compiledPasses.length === 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.0275, 0.0392, 0.0667, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      return;
    }

    this.ensureDisplayTargets(width, height);

    if (this.previewMode !== '2d' && this.activeChannel === 'final') {
      this.render3DPreview(this.previewMode, width, height);
      return;
    }

    const displayIndex = this.resolveTargetPassIndex(this.activeChannel);
    if (displayIndex < 0) {
      return;
    }

    const executionPasses = this.collectReachablePasses([displayIndex]);
    this.renderPassSet(
      executionPasses,
      displayIndex,
      this.displayTargets,
      width,
      height,
      true
    );
  }

  public renderToDataUrl(width: number, height: number, channel: PbrChannel = 'final'): string {
    const canvas2d = this.renderToCanvas2D(width, height, channel);
    return canvas2d.toDataURL('image/png');
  }

  public renderToBlob(
    width: number,
    height: number,
    channel: PbrChannel = 'final'
  ): Promise<Blob> {
    const canvas2d = this.renderToCanvas2D(width, height, channel);
    return new Promise<Blob>((resolve, reject) => {
      canvas2d.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode rendered image as PNG blob.'));
        }
      }, 'image/png');
    });
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopLoop();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    const gl = this.gl;
    if (gl && !this.contextLost) {
      this.deleteCompiledPasses();
      this.deleteFramebufferMap(this.displayTargets);
      this.deleteMeshGpus();

      for (const texture of this.imageTextures.values()) {
        gl.deleteTexture(texture);
      }
      if (this.fallbackTexture) {
        gl.deleteTexture(this.fallbackTexture);
      }
      if (this.vertexShader) {
        gl.deleteShader(this.vertexShader);
      }
      if (this.blitProgram) {
        gl.deleteProgram(this.blitProgram);
      }
      if (this.backdropProgram) {
        gl.deleteProgram(this.backdropProgram);
      }
      if (this.pbrProgram) {
        gl.deleteProgram(this.pbrProgram);
      }
      if (this.vao) {
        gl.deleteVertexArray(this.vao);
      }
    }

    this.imageTextures.clear();
    this.imageSources.clear();
    this.meshGpus.clear();
    this.compiledPasses = [];
    this.passByIndex.clear();
    this.referencedPassIndices.clear();
    this.displayTargets.clear();
    this.fallbackTexture = null;
    this.blitProgram = null;
    this.uBlitTex = null;
    this.backdropProgram = null;
    this.uBackdropEnvMode = null;
    this.uBackdropResolution = null;
    this.pbrProgram = null;
    this.pbrUniforms = null;
    this.vertexShader = null;
    this.vao = null;
    this.gl = null;
  }

  private compileLinkedProgram(
    vertSource: string | WebGLShader,
    fragSource: string,
    label: string
  ): WebGLProgram | null {
    const gl = this.gl;
    if (!gl) {
      return null;
    }

    let vertShader: WebGLShader | null = null;
    let ownsVert = false;
    if (typeof vertSource === 'string') {
      vertShader = gl.createShader(gl.VERTEX_SHADER);
      if (!vertShader) {
        return null;
      }
      gl.shaderSource(vertShader, vertSource);
      gl.compileShader(vertShader);
      if (!gl.getShaderParameter(vertShader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(vertShader) ?? 'Vertex shader compilation failed.';
        gl.deleteShader(vertShader);
        const msg = `${label} vertex shader error: ${log}`;
        this.initDiagnostics.push({ severity: 'error', message: msg });
        this.callbacks.onDiagnostics?.([...this.initDiagnostics]);
        return null;
      }
      ownsVert = true;
    } else {
      vertShader = vertSource;
    }

    const fragShader = gl.createShader(gl.FRAGMENT_SHADER);
    if (!fragShader) {
      if (ownsVert) {
        gl.deleteShader(vertShader);
      }
      return null;
    }
    gl.shaderSource(fragShader, fragSource);
    gl.compileShader(fragShader);
    if (!gl.getShaderParameter(fragShader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fragShader) ?? 'Fragment shader compilation failed.';
      gl.deleteShader(fragShader);
      if (ownsVert) {
        gl.deleteShader(vertShader);
      }
      const msg = `${label} fragment shader error: ${log}`;
      this.initDiagnostics.push({ severity: 'error', message: msg });
      this.callbacks.onDiagnostics?.([...this.initDiagnostics]);
      return null;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(fragShader);
      if (ownsVert) {
        gl.deleteShader(vertShader);
      }
      return null;
    }

    gl.attachShader(program, vertShader);
    gl.attachShader(program, fragShader);
    gl.linkProgram(program);
    gl.deleteShader(fragShader);
    if (ownsVert) {
      gl.deleteShader(vertShader);
    }

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? 'Program link failed.';
      gl.deleteProgram(program);
      const msg = `${label} link error: ${log}`;
      this.initDiagnostics.push({ severity: 'error', message: msg });
      this.callbacks.onDiagnostics?.([...this.initDiagnostics]);
      return null;
    }

    return program;
  }

  private initGlResources(): void {
    const gl = this.gl;
    if (!gl) {
      return;
    }

    this.initDiagnostics = [];
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    const vert = gl.createShader(gl.VERTEX_SHADER);
    if (vert) {
      gl.shaderSource(vert, FULLSCREEN_VERTEX_SHADER);
      gl.compileShader(vert);
      if (gl.getShaderParameter(vert, gl.COMPILE_STATUS)) {
        this.vertexShader = vert;
      } else {
        const log = gl.getShaderInfoLog(vert) ?? 'Vertex shader compilation failed.';
        gl.deleteShader(vert);
        this.callbacks.onDiagnostics?.([
          { severity: 'error', message: `Fullscreen vertex shader error: ${log}` },
        ]);
      }
    }

    if (this.vertexShader) {
      const blitProg = this.compileLinkedProgram(
        this.vertexShader,
        BLIT_FRAGMENT_SHADER,
        'Blit'
      );
      if (blitProg) {
        this.blitProgram = blitProg;
        this.uBlitTex = gl.getUniformLocation(blitProg, 'uBlitTex');
      }

      const backdropProg = this.compileLinkedProgram(
        this.vertexShader,
        BACKDROP_FRAGMENT_SHADER,
        'Studio backdrop'
      );
      if (backdropProg) {
        this.backdropProgram = backdropProg;
        this.uBackdropEnvMode = gl.getUniformLocation(backdropProg, 'uEnvMode');
        this.uBackdropResolution = gl.getUniformLocation(backdropProg, 'uResolution');
      }
    }

    const pbrProg = this.compileLinkedProgram(
      PBR_VERTEX_SHADER,
      PBR_FRAGMENT_SHADER,
      '3D PBR preview'
    );
    if (pbrProg) {
      this.pbrProgram = pbrProg;
      this.pbrUniforms = {
        uViewProj: gl.getUniformLocation(pbrProg, 'uViewProj'),
        uCameraPos: gl.getUniformLocation(pbrProg, 'uCameraPos'),
        uDispScale: gl.getUniformLocation(pbrProg, 'uDispScale'),
        uEnvMode: gl.getUniformLocation(pbrProg, 'uEnvMode'),
        uTime: gl.getUniformLocation(pbrProg, 'uTime'),
        uHasPbr: gl.getUniformLocation(pbrProg, 'uHasPbr'),
        uHasAlbedo: gl.getUniformLocation(pbrProg, 'uHasAlbedo'),
        uHasNormal: gl.getUniformLocation(pbrProg, 'uHasNormal'),
        uHasRoughness: gl.getUniformLocation(pbrProg, 'uHasRoughness'),
        uHasHeight: gl.getUniformLocation(pbrProg, 'uHasHeight'),
        uFinalTex: gl.getUniformLocation(pbrProg, 'uFinalTex'),
        uAlbedoTex: gl.getUniformLocation(pbrProg, 'uAlbedoTex'),
        uNormalTex: gl.getUniformLocation(pbrProg, 'uNormalTex'),
        uRoughnessTex: gl.getUniformLocation(pbrProg, 'uRoughnessTex'),
        uHeightTex: gl.getUniformLocation(pbrProg, 'uHeightTex'),
      };
    }

    const fallback = gl.createTexture();
    if (fallback) {
      gl.bindTexture(gl.TEXTURE_2D, fallback);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255])
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.fallbackTexture = fallback;
    }

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
  }

  private getOrCreateMeshGpu(mode: Exclude<PreviewMode, '2d'>): GpuMesh | null {
    const existing = this.meshGpus.get(mode);
    if (existing) {
      return existing;
    }

    const gl = this.gl;
    if (!gl || this.contextLost) {
      return null;
    }

    const data = getMeshGeometry(mode);
    const vao = gl.createVertexArray();
    const vboPos = gl.createBuffer();
    const vboNorm = gl.createBuffer();
    const vboTan = gl.createBuffer();
    const vboUv = gl.createBuffer();
    const ibo = gl.createBuffer();

    if (!vao || !vboPos || !vboNorm || !vboTan || !vboUv || !ibo) {
      if (vao) gl.deleteVertexArray(vao);
      if (vboPos) gl.deleteBuffer(vboPos);
      if (vboNorm) gl.deleteBuffer(vboNorm);
      if (vboTan) gl.deleteBuffer(vboTan);
      if (vboUv) gl.deleteBuffer(vboUv);
      if (ibo) gl.deleteBuffer(ibo);
      return null;
    }

    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
    gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, vboTan);
    gl.bufferData(gl.ARRAY_BUFFER, data.tangents, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, vboUv);
    gl.bufferData(gl.ARRAY_BUFFER, data.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const gpuMesh: GpuMesh = {
      vao,
      vboPos,
      vboNorm,
      vboTan,
      vboUv,
      ibo,
      indexCount: data.indices.length,
    };
    this.meshGpus.set(mode, gpuMesh);
    return gpuMesh;
  }

  private deleteMeshGpus(): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      this.meshGpus.clear();
      return;
    }
    for (const mesh of this.meshGpus.values()) {
      gl.deleteVertexArray(mesh.vao);
      gl.deleteBuffer(mesh.vboPos);
      gl.deleteBuffer(mesh.vboNorm);
      gl.deleteBuffer(mesh.vboTan);
      gl.deleteBuffer(mesh.vboUv);
      gl.deleteBuffer(mesh.ibo);
    }
    this.meshGpus.clear();
  }

  private clearGlReferences(): void {
    this.compiledPasses = [];
    this.passByIndex.clear();
    this.referencedPassIndices.clear();
    this.displayTargets.clear();
    this.meshGpus.clear();
    this.imageTextures.clear();
    this.vao = null;
    this.vertexShader = null;
    this.blitProgram = null;
    this.uBlitTex = null;
    this.backdropProgram = null;
    this.uBackdropEnvMode = null;
    this.uBackdropResolution = null;
    this.pbrProgram = null;
    this.pbrUniforms = null;
    this.fallbackTexture = null;
    this.maxBoundTextureUnits = 0;
  }

  private attachEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.updateCanvasSize()) {
          this.renderFrame();
        }
      });
      this.resizeObserver.observe(this.canvas);
    }
  }

  private updateCanvasSize(): boolean {
    const gl = this.gl;
    if (!gl || this.contextLost || this.disposed) {
      return false;
    }

    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const rawW = rect.width > 0 ? Math.round(rect.width * dpr) : this.canvas.width || 1;
    const rawH = rect.height > 0 ? Math.round(rect.height * dpr) : this.canvas.height || 1;
    const nextWidth = Math.max(1, Math.min(rawW, maxTexSize));
    const nextHeight = Math.max(1, Math.min(rawH, maxTexSize));

    if (this.canvas.width === nextWidth && this.canvas.height === nextHeight) {
      return false;
    }

    this.canvas.width = nextWidth;
    this.canvas.height = nextHeight;
    if (this.compiledPasses.length > 0) {
      this.ensureDisplayTargets(nextWidth, nextHeight);
    }
    return true;
  }

  private startLoop(): void {
    if (this.disposed || this.contextLost || !this.gl || this.rafId !== null) {
      return;
    }
    this.lastTimestamp = null;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private compilePasses(result: CompileResult): void {
    const gl = this.gl;
    if (!gl || !this.vertexShader) {
      return;
    }

    this.deleteCompiledPasses();
    this.deleteFramebufferMap(this.displayTargets);

    const diagnostics: CompileDiagnostic[] = [...this.initDiagnostics];
    const nextCompiled: CompiledPass[] = [];
    const nextByIndex = new Map<number, CompiledPass>();
    const nextReferenced = new Set<number>();

    for (const pass of result.passes) {
      const frag = gl.createShader(gl.FRAGMENT_SHADER);
      if (!frag) {
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Unable to allocate fragment shader object.`,
          nodeId: pass.nodeId,
        });
        continue;
      }

      gl.shaderSource(frag, pass.fragmentSource);
      gl.compileShader(frag);
      const fragOk = gl.getShaderParameter(frag, gl.COMPILE_STATUS) as boolean;
      if (!fragOk) {
        const log = gl.getShaderInfoLog(frag) ?? '';
        diagnostics.push(...parseShaderInfoLog(log, pass, 'Fragment'));
        gl.deleteShader(frag);
        continue;
      }

      const program = gl.createProgram();
      if (!program) {
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Unable to allocate WebGL program object.`,
          nodeId: pass.nodeId,
        });
        gl.deleteShader(frag);
        continue;
      }

      gl.attachShader(program, this.vertexShader);
      gl.attachShader(program, frag);
      gl.linkProgram(program);
      gl.deleteShader(frag);

      const linkOk = gl.getProgramParameter(program, gl.LINK_STATUS) as boolean;
      if (!linkOk) {
        const linkLog = gl.getProgramInfoLog(program) ?? 'Program link failed.';
        diagnostics.push({
          severity: 'error',
          message: `[${pass.label}] Program link error: ${linkLog.trim()}`,
          nodeId: pass.nodeId,
        });
        gl.deleteProgram(program);
        continue;
      }

      const passSamplers: CompiledPass['passSamplers'] = [];
      for (const [name, upstreamIndex] of Object.entries(pass.inputPasses)) {
        passSamplers.push({
          name,
          upstreamIndex,
          location: gl.getUniformLocation(program, name),
        });
        nextReferenced.add(upstreamIndex);
      }

      const uniforms: CompiledPass['uniforms'] = pass.uniforms.map((spec) => ({
        spec,
        location: gl.getUniformLocation(program, spec.name),
      }));

      const compiled: CompiledPass = {
        spec: pass,
        program,
        uTime: gl.getUniformLocation(program, 'uTime'),
        uResolution: gl.getUniformLocation(program, 'uResolution'),
        uMouse: gl.getUniformLocation(program, 'uMouse'),
        uFrame: gl.getUniformLocation(program, 'uFrame'),
        uAudioBass: gl.getUniformLocation(program, 'uAudioBass'),
        uAudioMid: gl.getUniformLocation(program, 'uAudioMid'),
        uAudioTreble: gl.getUniformLocation(program, 'uAudioTreble'),
        uAudioLevel: gl.getUniformLocation(program, 'uAudioLevel'),
        passSamplers,
        uniforms,
      };

      nextCompiled.push(compiled);
      nextByIndex.set(pass.index, compiled);
    }

    this.compiledPasses = nextCompiled;
    this.passByIndex = nextByIndex;
    this.referencedPassIndices = nextReferenced;

    if (this.canvas.width > 0 && this.canvas.height > 0) {
      const fboDiagnostics = this.ensureDisplayTargets(
        this.canvas.width,
        this.canvas.height
      );
      diagnostics.push(...fboDiagnostics);
    }

    this.callbacks.onDiagnostics?.(diagnostics);
  }

  private deleteCompiledPasses(): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      this.compiledPasses = [];
      this.passByIndex.clear();
      this.referencedPassIndices.clear();
      return;
    }

    for (const compiled of this.compiledPasses) {
      gl.deleteProgram(compiled.program);
    }
    this.compiledPasses = [];
    this.passByIndex.clear();
    this.referencedPassIndices.clear();
  }

  private createFramebufferTarget(
    width: number,
    height: number,
    wrapMode: 'repeat' | 'clamp'
  ): FramebufferTarget | null {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return null;
    }

    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) {
      if (texture) {
        gl.deleteTexture(texture);
      }
      if (framebuffer) {
        gl.deleteFramebuffer(framebuffer);
      }
      return null;
    }

    const wrap = wrapMode === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0
    );

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
      return null;
    }

    return { framebuffer, texture, width, height, wrapMode };
  }

  private ensureDisplayTargets(width: number, height: number): CompileDiagnostic[] {
    const diagnostics: CompileDiagnostic[] = [...this.initDiagnostics];
    const activeIndices = new Set<number>();

    for (const compiled of this.compiledPasses) {
      const idx = compiled.spec.index;
      activeIndices.add(idx);
      const existing = this.displayTargets.get(idx);
      if (
        existing &&
        existing.width === width &&
        existing.height === height &&
        existing.wrapMode === compiled.spec.wrapMode
      ) {
        continue;
      }

      if (existing) {
        this.deleteFramebufferTarget(existing);
      }

      const next = this.createFramebufferTarget(width, height, compiled.spec.wrapMode);
      if (next) {
        this.displayTargets.set(idx, next);
      } else {
        this.displayTargets.delete(idx);
        diagnostics.push({
          severity: 'error',
          message: `[${compiled.spec.label}] Failed to allocate ${width}x${height} framebuffer target.`,
          nodeId: compiled.spec.nodeId,
        });
      }
    }

    for (const [idx, target] of this.displayTargets.entries()) {
      if (!activeIndices.has(idx)) {
        this.deleteFramebufferTarget(target);
        this.displayTargets.delete(idx);
      }
    }

    return diagnostics;
  }

  private deleteFramebufferTarget(target: FramebufferTarget): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return;
    }
    gl.deleteFramebuffer(target.framebuffer);
    gl.deleteTexture(target.texture);
  }

  private deleteFramebufferMap(targets: Map<number, FramebufferTarget>): void {
    for (const target of targets.values()) {
      this.deleteFramebufferTarget(target);
    }
    targets.clear();
  }

  private uploadSourceToGlTexture(nodeId: string, source: ImageTextureSource): void {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return;
    }

    let texture = this.imageTextures.get(nodeId) ?? null;
    if (!texture) {
      texture = gl.createTexture();
      if (!texture) {
        return;
      }
      this.imageTextures.set(nodeId, texture);
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private reuploadAllImageTextures(): void {
    for (const [nodeId, source] of this.imageSources.entries()) {
      try {
        if (isSourceReady(source)) {
          this.uploadSourceToGlTexture(nodeId, source);
        }
      } catch {
        // Ignore stale or closed ImageBitmap references on context restoration.
      }
    }
  }

  private resolveTargetPassIndex(channel: PbrChannel): number {
    const result = this.compileResult;
    if (!result || result.passes.length === 0) {
      return -1;
    }

    const passes = result.passes;
    if (channel !== 'final') {
      const mapped = result.pbrOutputs[channel];
      if (mapped !== undefined && this.passByIndex.has(mapped)) {
        return mapped;
      }
      for (let i = passes.length - 1; i >= 0; i--) {
        if (passes[i].channel === channel && this.passByIndex.has(passes[i].index)) {
          return passes[i].index;
        }
      }
    }

    for (let i = passes.length - 1; i >= 0; i--) {
      const ch = passes[i].channel;
      if ((!ch || ch === 'final') && this.passByIndex.has(passes[i].index)) {
        return passes[i].index;
      }
    }

    for (let i = passes.length - 1; i >= 0; i--) {
      if (this.passByIndex.has(passes[i].index)) {
        return passes[i].index;
      }
    }

    return -1;
  }

  private collectReachablePasses(roots: number[]): CompiledPass[] {
    const needed = new Set<number>();
    const stack: number[] = [...roots];

    while (stack.length > 0) {
      const idx = stack.pop();
      if (idx === undefined || needed.has(idx)) {
        continue;
      }
      const pass = this.passByIndex.get(idx);
      if (!pass) {
        continue;
      }
      needed.add(idx);
      for (const sampler of pass.passSamplers) {
        if (!needed.has(sampler.upstreamIndex)) {
          stack.push(sampler.upstreamIndex);
        }
      }
    }

    return this.compiledPasses.filter((pass) => needed.has(pass.spec.index));
  }

  private render3DPreview(
    mode: Exclude<PreviewMode, '2d'>,
    width: number,
    height: number
  ): void {
    const gl = this.gl;
    if (!gl || !this.pbrProgram || !this.pbrUniforms || !this.vao) {
      return;
    }

    const finalPassIndex = this.resolveTargetPassIndex('final');
    if (finalPassIndex < 0) {
      return;
    }

    const pbrOutputs = this.compileResult?.pbrOutputs ?? {};
    const albedoIndex = pbrOutputs.albedo !== undefined && this.passByIndex.has(pbrOutputs.albedo)
      ? pbrOutputs.albedo
      : undefined;
    const normalIndex = pbrOutputs.normal !== undefined && this.passByIndex.has(pbrOutputs.normal)
      ? pbrOutputs.normal
      : undefined;
    const roughnessIndex = pbrOutputs.roughness !== undefined && this.passByIndex.has(pbrOutputs.roughness)
      ? pbrOutputs.roughness
      : undefined;
    const heightIndex = pbrOutputs.height !== undefined && this.passByIndex.has(pbrOutputs.height)
      ? pbrOutputs.height
      : undefined;

    const rootPasses: number[] = [finalPassIndex];
    if (albedoIndex !== undefined) rootPasses.push(albedoIndex);
    if (normalIndex !== undefined) rootPasses.push(normalIndex);
    if (roughnessIndex !== undefined) rootPasses.push(roughnessIndex);
    if (heightIndex !== undefined) rootPasses.push(heightIndex);

    // Render all required 2D shader passes into FBOs first (DEPTH_TEST & CULL_FACE disabled).
    const executionPasses = this.collectReachablePasses(rootPasses);
    this.renderPassSet(executionPasses, -1, this.displayTargets, width, height, false);

    const finalTarget = this.displayTargets.get(finalPassIndex);
    if (!finalTarget) {
      return;
    }

    const gpuMesh = this.getOrCreateMeshGpu(mode);
    if (!gpuMesh) {
      return;
    }

    const envMode = ENV_MODE_MAP[this.envPreset];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.depthMask(true);
    gl.clearColor(0.0275, 0.0392, 0.0667, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Draw studio dark backdrop gradient behind the 3D object.
    if (this.backdropProgram) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.bindVertexArray(this.vao);
      gl.useProgram(this.backdropProgram);
      if (this.uBackdropEnvMode !== null) {
        gl.uniform1i(this.uBackdropEnvMode, envMode);
      }
      if (this.uBackdropResolution !== null) {
        gl.uniform2f(this.uBackdropResolution, width, height);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Compute orbit camera matrices.
    const cosPitch = Math.cos(this.cameraPitch);
    const camX = Math.sin(this.cameraYaw) * cosPitch * this.cameraDistance;
    const camY = Math.sin(this.cameraPitch) * this.cameraDistance;
    const camZ = Math.cos(this.cameraYaw) * cosPitch * this.cameraDistance;
    const aspect = width / Math.max(height, 1);
    const proj = createPerspectiveMatrix((42 * Math.PI) / 180, aspect, 0.1, 25.0);
    const view = createLookAtMatrix(camX, camY, camZ, 0, 0, 0);
    const viewProj = multiplyMat4(proj, view);

    const albedoTarget = albedoIndex !== undefined ? this.displayTargets.get(albedoIndex) : undefined;
    const normalTarget = normalIndex !== undefined ? this.displayTargets.get(normalIndex) : undefined;
    const roughnessTarget =
      roughnessIndex !== undefined ? this.displayTargets.get(roughnessIndex) : undefined;
    const heightTarget = heightIndex !== undefined ? this.displayTargets.get(heightIndex) : undefined;

    const hasAlbedo = albedoTarget !== undefined ? 1 : 0;
    const hasNormal = normalTarget !== undefined ? 1 : 0;
    const hasRoughness = roughnessTarget !== undefined ? 1 : 0;
    const hasHeight = heightTarget !== undefined ? 1 : 0;
    const hasPbr = hasAlbedo || hasNormal || hasRoughness || hasHeight ? 1 : 0;

    // Enable 3D depth testing and back-face culling (keep plane double-sided).
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    if (mode === 'plane') {
      gl.disable(gl.CULL_FACE);
    } else {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
    }

    gl.useProgram(this.pbrProgram);
    const u = this.pbrUniforms;
    if (u.uViewProj !== null) {
      gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    }
    if (u.uCameraPos !== null) {
      gl.uniform3f(u.uCameraPos, camX, camY, camZ);
    }
    if (u.uDispScale !== null) {
      gl.uniform1f(u.uDispScale, this.displacementScale);
    }
    if (u.uEnvMode !== null) {
      gl.uniform1i(u.uEnvMode, envMode);
    }
    if (u.uTime !== null) {
      gl.uniform1f(u.uTime, this.elapsedTime);
    }
    if (u.uHasPbr !== null) {
      gl.uniform1i(u.uHasPbr, hasPbr);
    }
    if (u.uHasAlbedo !== null) {
      gl.uniform1i(u.uHasAlbedo, hasAlbedo);
    }
    if (u.uHasNormal !== null) {
      gl.uniform1i(u.uHasNormal, hasNormal);
    }
    if (u.uHasRoughness !== null) {
      gl.uniform1i(u.uHasRoughness, hasRoughness);
    }
    if (u.uHasHeight !== null) {
      gl.uniform1i(u.uHasHeight, hasHeight);
    }

    const bindSampler = (
      unit: number,
      location: WebGLUniformLocation | null,
      target: FramebufferTarget | undefined
    ): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, target ? target.texture : this.fallbackTexture);
      if (location !== null) {
        gl.uniform1i(location, unit);
      }
    };

    bindSampler(0, u.uFinalTex, finalTarget);
    bindSampler(1, u.uAlbedoTex, albedoTarget);
    bindSampler(2, u.uNormalTex, normalTarget);
    bindSampler(3, u.uRoughnessTex, roughnessTarget);
    bindSampler(4, u.uHeightTex, heightTarget);

    gl.bindVertexArray(gpuMesh.vao);
    gl.drawElements(gl.TRIANGLES, gpuMesh.indexCount, gl.UNSIGNED_INT, 0);

    for (let unit = 0; unit < 5; unit++) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private renderPassSet(
    passes: CompiledPass[],
    targetPassIndex: number,
    targets: Map<number, FramebufferTarget>,
    width: number,
    height: number,
    presentToScreen: boolean
  ): void {
    const gl = this.gl;
    if (!gl || !this.vao) {
      return;
    }

    // Always disable 3D raster state before executing any fullscreen 2D shader pass.
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(false);

    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, width, height);

    const targetIsReferenced =
      targetPassIndex >= 0 && this.referencedPassIndices.has(targetPassIndex);

    for (const compiled of passes) {
      const isDirectScreenPass =
        presentToScreen && compiled.spec.index === targetPassIndex && !targetIsReferenced;

      const currentTarget = isDirectScreenPass
        ? null
        : (targets.get(compiled.spec.index) ?? null);

      if (!isDirectScreenPass && !currentTarget) {
        continue;
      }

      gl.bindFramebuffer(
        gl.FRAMEBUFFER,
        currentTarget ? currentTarget.framebuffer : null
      );
      gl.useProgram(compiled.program);

      if (compiled.uTime !== null) {
        gl.uniform1f(compiled.uTime, this.elapsedTime);
      }
      if (compiled.uResolution !== null) {
        gl.uniform2f(compiled.uResolution, width, height);
      }
      if (compiled.uMouse !== null) {
        gl.uniform2f(compiled.uMouse, this.mouseX, this.mouseY);
      }
      if (compiled.uFrame !== null) {
        gl.uniform1i(compiled.uFrame, this.frameCount);
      }
      if (compiled.uAudioBass !== null) {
        gl.uniform1f(compiled.uAudioBass, this.audioBass);
      }
      if (compiled.uAudioMid !== null) {
        gl.uniform1f(compiled.uAudioMid, this.audioMid);
      }
      if (compiled.uAudioTreble !== null) {
        gl.uniform1f(compiled.uAudioTreble, this.audioTreble);
      }
      if (compiled.uAudioLevel !== null) {
        gl.uniform1f(compiled.uAudioLevel, this.audioLevel);
      }

      let textureUnit = 0;

      for (const sampler of compiled.passSamplers) {
        if (sampler.location === null) {
          continue;
        }
        const upstreamTarget = targets.get(sampler.upstreamIndex);
        const isSelfFeedback =
          sampler.upstreamIndex === compiled.spec.index ||
          (currentTarget !== null &&
            upstreamTarget !== undefined &&
            upstreamTarget.texture === currentTarget.texture);

        gl.activeTexture(gl.TEXTURE0 + textureUnit);
        gl.bindTexture(
          gl.TEXTURE_2D,
          !isSelfFeedback && upstreamTarget
            ? upstreamTarget.texture
            : this.fallbackTexture
        );
        gl.uniform1i(sampler.location, textureUnit);
        textureUnit += 1;
      }

      for (const entry of compiled.uniforms) {
        if (entry.location === null) {
          continue;
        }
        textureUnit = this.uploadUniformValue(entry.spec, entry.location, textureUnit);
      }

      for (let unit = textureUnit; unit < this.maxBoundTextureUnits; unit++) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      this.maxBoundTextureUnits = Math.max(this.maxBoundTextureUnits, textureUnit);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    for (let unit = 0; unit < this.maxBoundTextureUnits; unit++) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    this.maxBoundTextureUnits = 0;

    if (presentToScreen && targetIsReferenced) {
      const finalTarget = targets.get(targetPassIndex);
      if (finalTarget && this.blitProgram) {
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        // Draw via passthrough shader instead of blitFramebuffer so multisampled
        // or format-mismatched default backbuffers never reject the copy.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.blitProgram);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, finalTarget.texture);
        if (this.uBlitTex !== null) {
          gl.uniform1i(this.uBlitTex, 0);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private uploadUniformValue(
    spec: UniformSpec,
    location: WebGLUniformLocation,
    textureUnit: number
  ): number {
    const gl = this.gl;
    if (!gl) {
      return textureUnit;
    }

    const value = spec.value;
    switch (spec.glslType) {
      case 'float': {
        const num =
          typeof value === 'boolean'
            ? value
              ? 1
              : 0
            : typeof value === 'number'
              ? value
              : Number(value);
        gl.uniform1f(location, Number.isFinite(num) ? num : 0);
        return textureUnit;
      }
      case 'int': {
        const num =
          typeof value === 'boolean'
            ? value
              ? 1
              : 0
            : typeof value === 'number'
              ? value
              : Number(value);
        gl.uniform1i(location, Number.isFinite(num) ? Math.trunc(num) : 0);
        return textureUnit;
      }
      case 'vec2': {
        const arr = Array.isArray(value) ? value : [0, 0];
        gl.uniform2f(location, Number(arr[0]) || 0, Number(arr[1]) || 0);
        return textureUnit;
      }
      case 'vec3': {
        const arr = Array.isArray(value) ? value : [0, 0, 0];
        gl.uniform3f(
          location,
          Number(arr[0]) || 0,
          Number(arr[1]) || 0,
          Number(arr[2]) || 0
        );
        return textureUnit;
      }
      case 'vec4': {
        const arr = Array.isArray(value) ? value : [0, 0, 0, 1];
        gl.uniform4f(
          location,
          Number(arr[0]) || 0,
          Number(arr[1]) || 0,
          Number(arr[2]) || 0,
          Number(arr[3]) || 0
        );
        return textureUnit;
      }
      case 'sampler2D': {
        const texture = this.imageTextures.get(spec.nodeId) ?? this.fallbackTexture;
        gl.activeTexture(gl.TEXTURE0 + textureUnit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(location, textureUnit);
        return textureUnit + 1;
      }
    }
  }

  private renderToCanvas2D(
    width: number,
    height: number,
    channel: PbrChannel
  ): HTMLCanvasElement {
    const gl = this.gl;
    if (!gl || this.contextLost || this.disposed) {
      throw new Error('WebGL2 context is unavailable for offscreen rendering.');
    }

    const targetPassIndex = this.resolveTargetPassIndex(channel);
    if (targetPassIndex < 0) {
      throw new Error('No compiled shader pass is available to export.');
    }

    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const w = Math.max(1, Math.min(Math.round(width), maxTexSize));
    const h = Math.max(1, Math.min(Math.round(height), maxTexSize));

    const executionPasses = this.collectReachablePasses([targetPassIndex]);
    const offscreenTargets = new Map<number, FramebufferTarget>();

    try {
      for (const pass of executionPasses) {
        const target = this.createFramebufferTarget(w, h, pass.spec.wrapMode);
        if (!target) {
          throw new Error(
            `Failed to create ${w}x${h} offscreen framebuffer for pass "${pass.spec.label}".`
          );
        }
        offscreenTargets.set(pass.spec.index, target);
      }

      this.renderPassSet(executionPasses, targetPassIndex, offscreenTargets, w, h, false);

      const finalTarget = offscreenTargets.get(targetPassIndex);
      if (!finalTarget) {
        throw new Error('Target offscreen framebuffer was not allocated.');
      }

      const pixels = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, finalTarget.framebuffer);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const ctx2d = outCanvas.getContext('2d');
      if (!ctx2d) {
        throw new Error('Failed to create 2D canvas context for PNG export.');
      }

      const imageData = ctx2d.createImageData(w, h);
      const dst = imageData.data;
      const rowBytes = w * 4;
      for (let y = 0; y < h; y++) {
        const srcOffset = (h - 1 - y) * rowBytes;
        const dstOffset = y * rowBytes;
        dst.set(pixels.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
      }
      ctx2d.putImageData(imageData, 0, 0);

      return outCanvas;
    } finally {
      this.deleteFramebufferMap(offscreenTargets);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
