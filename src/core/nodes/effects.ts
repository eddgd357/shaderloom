import type { NodeDefinition } from '../types';

export const EFFECT_NODES: NodeDefinition[] = [
  {
    type: 'heightToNormal',
    label: 'Height to Normal',
    category: 'effects',
    description: 'Multi-pass 3x3 Sobel filter converting a height field into a tangent-space normal map.',
    requiresPass: true,
    inputs: [{ id: 'height', label: 'Height', type: 'float', defaultValue: 0.5 }],
    outputs: [{ id: 'normal', label: 'Normal', type: 'vec3' }],
    params: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 3.5, min: 0.0, max: 16.0, step: 0.1 },
      { id: 'texelScale', label: 'Sample Step', type: 'float', defaultValue: 1.0, min: 0.5, max: 6.0, step: 0.25 },
    ],
    helperKeys: ['safeMath'],
    emitPassShader: (ctx) => {
      const src = ctx.getPassSampler('height');
      const strength = ctx.uniformName('strength');
      const texelScale = ctx.uniformName('texelScale');
      const body = [
        `vec2 sl_step = (${texelScale}) / max(uResolution, vec2(1.0));`,
        `float sl_tl = texture(${src}, vUv + vec2(-sl_step.x, sl_step.y)).r;`,
        `float sl_tc = texture(${src}, vUv + vec2(0.0, sl_step.y)).r;`,
        `float sl_tr = texture(${src}, vUv + vec2(sl_step.x, sl_step.y)).r;`,
        `float sl_ml = texture(${src}, vUv + vec2(-sl_step.x, 0.0)).r;`,
        `float sl_mr = texture(${src}, vUv + vec2(sl_step.x, 0.0)).r;`,
        `float sl_bl = texture(${src}, vUv + vec2(-sl_step.x, -sl_step.y)).r;`,
        `float sl_bc = texture(${src}, vUv + vec2(0.0, -sl_step.y)).r;`,
        `float sl_br = texture(${src}, vUv + vec2(sl_step.x, -sl_step.y)).r;`,
        `float sl_dx = (sl_tr + 2.0 * sl_mr + sl_br) - (sl_tl + 2.0 * sl_ml + sl_bl);`,
        `float sl_dy = (sl_tl + 2.0 * sl_tc + sl_tr) - (sl_bl + 2.0 * sl_bc + sl_br);`,
        `vec3 sl_n = sl_safeNormalize3(vec3(-sl_dx * ${strength}, -sl_dy * ${strength}, 1.0));`,
        `vec4 slOut = vec4(sl_n * 0.5 + 0.5, 1.0);`,
      ].join('\n');
      return {
        fragmentBody: body,
        wrapMode: 'repeat',
        helperKeys: ['safeMath'],
      };
    },
  },
  {
    type: 'pbrLighting',
    label: 'PBR Lighting',
    category: 'effects',
    description: 'Physically inspired surface shading with GGX specular, Fresnel rim, and height ambient occlusion.',
    inputs: [
      { id: 'albedo', label: 'Albedo', type: 'vec3', defaultValue: [0.65, 0.65, 0.68] },
      { id: 'normal', label: 'Normal', type: 'vec3', defaultValue: [0.5, 0.5, 1.0] },
      { id: 'roughness', label: 'Roughness', type: 'float', defaultValue: 0.45 },
      { id: 'height', label: 'Height (AO)', type: 'float', defaultValue: 1.0 },
      { id: 'uv', label: 'UV', type: 'vec2' },
    ],
    outputs: [{ id: 'color', label: 'Lit Color', type: 'vec3' }],
    params: [
      { id: 'lightAngle', label: 'Light Azimuth', type: 'float', defaultValue: 48.0, min: 0.0, max: 360.0, step: 1.0 },
      { id: 'lightElevation', label: 'Light Elevation', type: 'float', defaultValue: 42.0, min: 5.0, max: 89.0, step: 1.0 },
      { id: 'ambient', label: 'Ambient', type: 'float', defaultValue: 0.16, min: 0.0, max: 1.0, step: 0.01 },
      { id: 'specular', label: 'Specular', type: 'float', defaultValue: 0.9, min: 0.0, max: 3.0, step: 0.05 },
      { id: 'rimStrength', label: 'Rim Light', type: 'float', defaultValue: 0.3, min: 0.0, max: 2.0, step: 0.02 },
      { id: 'bumpScale', label: 'Bump Scale', type: 'float', defaultValue: 1.0, min: 0.0, max: 2.5, step: 0.05 },
      { id: 'aoStrength', label: 'Height AO', type: 'float', defaultValue: 0.55, min: 0.0, max: 1.0, step: 0.02 },
      { id: 'metallic', label: 'Metallic', type: 'float', defaultValue: 0.15, min: 0.0, max: 1.0, step: 0.02 },
    ],
    helperKeys: ['pbrHelpers'],
    emitCode: (ctx) => {
      const albedo = ctx.inputs.albedo;
      const roughness = ctx.inputs.roughness;
      const heightExpr = ctx.inputConnected.height ? ctx.inputs.height : '1.0';
      const lightAngle = ctx.uniformName('lightAngle');
      const lightElev = ctx.uniformName('lightElevation');
      const ambient = ctx.uniformName('ambient');
      const specular = ctx.uniformName('specular');
      const rimStrength = ctx.uniformName('rimStrength');
      const bumpScale = ctx.uniformName('bumpScale');
      const aoStrength = ctx.uniformName('aoStrength');
      const metallic = ctx.uniformName('metallic');

      const n = ctx.varName('n');
      const l = ctx.varName('l');
      const v = ctx.varName('v');
      const h = ctx.varName('h');
      const az = ctx.varName('az');
      const el = ctx.varName('el');
      const r = ctx.varName('r');
      const ndl = ctx.varName('ndl');
      const ndv = ctx.varName('ndv');
      const ndh = ctx.varName('ndh');
      const hdv = ctx.varName('hdv');
      const f0 = ctx.varName('f0');
      const f = ctx.varName('f');
      const specTerm = ctx.varName('spec');
      const ao = ctx.varName('ao');
      const rim = ctx.varName('rim');
      const out = ctx.varName('color');

      const normalLine = ctx.inputConnected.normal
        ? `vec3 ${n} = sl_safeNormalize3(mix(vec3(0.0, 0.0, 1.0), (${ctx.inputs.normal}) * 2.0 - 1.0, ${bumpScale}));`
        : `vec3 ${n} = vec3(0.0, 0.0, 1.0);`;

      const uvExpr = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const code = [
        normalLine,
        `float ${az} = ${lightAngle} * (SL_PI / 180.0);`,
        `float ${el} = ${lightElev} * (SL_PI / 180.0);`,
        `vec3 ${l} = sl_safeNormalize3(vec3(cos(${el}) * cos(${az}), cos(${el}) * sin(${az}), sin(${el})));`,
        `vec3 ${v} = sl_safeNormalize3(vec3((vec2(0.5) - (${uvExpr})) * 0.25, 1.0));`,
        `vec3 ${h} = sl_safeNormalize3(${l} + ${v});`,
        `float ${r} = clamp(${roughness}, 0.04, 1.0);`,
        `float ${ndl} = max(dot(${n}, ${l}), 0.0);`,
        `float ${ndv} = max(dot(${n}, ${v}), 0.001);`,
        `float ${ndh} = max(dot(${n}, ${h}), 0.0);`,
        `float ${hdv} = max(dot(${h}, ${v}), 0.0);`,
        `vec3 ${f0} = mix(vec3(0.04), max(${albedo}, vec3(0.0)), ${metallic});`,
        `vec3 ${f} = sl_fresnelSchlick(${hdv}, ${f0});`,
        `float ${specTerm} = sl_ggxDistribution(${ndh}, ${r}) * sl_smithGeometry(${ndv}, ${ndl}, ${r}) / max(4.0 * ${ndv} * ${ndl} + 0.001, 0.001);`,
        `float ${ao} = mix(1.0, mix(0.28, 1.0, clamp(${heightExpr}, 0.0, 1.0)), ${aoStrength});`,
        `float ${rim} = pow(clamp(1.0 - ${ndv}, 0.0, 1.0), 3.0) * ${rimStrength};`,
        `vec3 ${out} = max(${albedo}, vec3(0.0)) * (${ambient} * ${ao} + (1.0 - ${metallic} * 0.85) * ${ndl} * 1.15);`,
        `${out} += (${f} * ${specTerm} * ${ndl} * ${specular} * 1.25) + vec3(0.55, 0.72, 1.0) * ${rim} * (0.35 + 0.65 * ${ndl});`,
      ].join('\n');
      return { code, outputs: { color: out } };
    },
  },
  {
    type: 'chromaticAberration',
    label: 'Chromatic Aberration',
    category: 'effects',
    description: 'Multi-pass radial lens color fringe offsetting red and blue channels.',
    requiresPass: true,
    inputs: [{ id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 0.008, min: 0.0, max: 0.05, step: 0.001 },
      { id: 'radialFalloff', label: 'Radial Falloff', type: 'float', defaultValue: 1.6, min: 0.2, max: 4.0, step: 0.1 },
    ],
    emitPassShader: (ctx) => {
      const src = ctx.getPassSampler('color');
      const strength = ctx.uniformName('strength');
      const falloff = ctx.uniformName('radialFalloff');
      const body = [
        `vec2 sl_dir = vUv - vec2(0.5);`,
        `float sl_dist = length(sl_dir);`,
        `vec2 sl_offset = sl_dir * pow(max(sl_dist, 0.0), ${falloff}) * ${strength} * 2.5;`,
        `float sl_r = texture(${src}, clamp(vUv + sl_offset, vec2(0.0), vec2(1.0))).r;`,
        `float sl_g = texture(${src}, vUv).g;`,
        `float sl_b = texture(${src}, clamp(vUv - sl_offset, vec2(0.0), vec2(1.0))).b;`,
        `vec4 slOut = vec4(sl_r, sl_g, sl_b, 1.0);`,
      ].join('\n');
      return { fragmentBody: body, wrapMode: 'clamp' };
    },
  },
  {
    type: 'bloomGlow',
    label: 'Bloom Glow',
    category: 'effects',
    description: 'Multi-pass bright-threshold filter with a 13-tap Gaussian star glow blend.',
    requiresPass: true,
    inputs: [{ id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'threshold', label: 'Threshold', type: 'float', defaultValue: 0.45, min: 0.0, max: 1.5, step: 0.02 },
      { id: 'intensity', label: 'Intensity', type: 'float', defaultValue: 0.85, min: 0.0, max: 3.0, step: 0.05 },
      { id: 'radius', label: 'Radius', type: 'float', defaultValue: 2.5, min: 0.5, max: 12.0, step: 0.25 },
    ],
    emitPassShader: (ctx) => {
      const src = ctx.getPassSampler('color');
      const threshold = ctx.uniformName('threshold');
      const intensity = ctx.uniformName('intensity');
      const radius = ctx.uniformName('radius');
      const body = [
        `vec2 sl_px = (${radius}) / max(uResolution, vec2(1.0));`,
        `vec3 sl_base = texture(${src}, vUv).rgb;`,
        `vec3 sl_acc = vec3(0.0);`,
        `vec3 sl_s0 = texture(${src}, vUv).rgb;`,
        `sl_acc += max(sl_s0 - vec3(${threshold}), vec3(0.0)) * 0.20;`,
        `vec3 sl_s1 = texture(${src}, clamp(vUv + vec2(sl_px.x, 0.0), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s2 = texture(${src}, clamp(vUv + vec2(-sl_px.x, 0.0), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s3 = texture(${src}, clamp(vUv + vec2(0.0, sl_px.y), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s4 = texture(${src}, clamp(vUv + vec2(0.0, -sl_px.y), vec2(0.0), vec2(1.0))).rgb;`,
        `sl_acc += (max(sl_s1 - vec3(${threshold}), vec3(0.0)) + max(sl_s2 - vec3(${threshold}), vec3(0.0)) + max(sl_s3 - vec3(${threshold}), vec3(0.0)) + max(sl_s4 - vec3(${threshold}), vec3(0.0))) * 0.095;`,
        `vec2 sl_d = sl_px * 1.9;`,
        `vec3 sl_s5 = texture(${src}, clamp(vUv + vec2(sl_d.x, sl_d.y), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s6 = texture(${src}, clamp(vUv + vec2(-sl_d.x, sl_d.y), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s7 = texture(${src}, clamp(vUv + vec2(sl_d.x, -sl_d.y), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s8 = texture(${src}, clamp(vUv + vec2(-sl_d.x, -sl_d.y), vec2(0.0), vec2(1.0))).rgb;`,
        `sl_acc += (max(sl_s5 - vec3(${threshold}), vec3(0.0)) + max(sl_s6 - vec3(${threshold}), vec3(0.0)) + max(sl_s7 - vec3(${threshold}), vec3(0.0)) + max(sl_s8 - vec3(${threshold}), vec3(0.0))) * 0.065;`,
        `vec2 sl_f = sl_px * 3.8;`,
        `vec3 sl_s9 = texture(${src}, clamp(vUv + vec2(sl_f.x, 0.0), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s10 = texture(${src}, clamp(vUv + vec2(-sl_f.x, 0.0), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s11 = texture(${src}, clamp(vUv + vec2(0.0, sl_f.y), vec2(0.0), vec2(1.0))).rgb;`,
        `vec3 sl_s12 = texture(${src}, clamp(vUv + vec2(0.0, -sl_f.y), vec2(0.0), vec2(1.0))).rgb;`,
        `sl_acc += (max(sl_s9 - vec3(${threshold}), vec3(0.0)) + max(sl_s10 - vec3(${threshold}), vec3(0.0)) + max(sl_s11 - vec3(${threshold}), vec3(0.0)) + max(sl_s12 - vec3(${threshold}), vec3(0.0))) * 0.04;`,
        `vec4 slOut = vec4(sl_base + sl_acc * ${intensity}, 1.0);`,
      ].join('\n');
      return { fragmentBody: body, wrapMode: 'clamp' };
    },
  },
  {
    type: 'crtEffect',
    label: 'CRT Monitor',
    category: 'effects',
    description: 'Multi-pass retro display simulation with barrel curvature, scanlines, phosphor grille, and vignette.',
    requiresPass: true,
    inputs: [{ id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'curvature', label: 'Curvature', type: 'float', defaultValue: 0.14, min: 0.0, max: 0.45, step: 0.01 },
      { id: 'scanlineIntensity', label: 'Scanlines', type: 'float', defaultValue: 0.28, min: 0.0, max: 0.9, step: 0.02 },
      { id: 'scanlineCount', label: 'Line Count', type: 'float', defaultValue: 220.0, min: 40.0, max: 640.0, step: 10.0 },
      { id: 'grilleStrength', label: 'Phosphor Grille', type: 'float', defaultValue: 0.14, min: 0.0, max: 0.6, step: 0.02 },
      { id: 'vignette', label: 'Vignette', type: 'float', defaultValue: 0.35, min: 0.0, max: 1.0, step: 0.02 },
      { id: 'flicker', label: 'Flicker', type: 'float', defaultValue: 0.03, min: 0.0, max: 0.15, step: 0.005 },
    ],
    emitPassShader: (ctx) => {
      const src = ctx.getPassSampler('color');
      const curvature = ctx.uniformName('curvature');
      const scanInt = ctx.uniformName('scanlineIntensity');
      const scanCount = ctx.uniformName('scanlineCount');
      const grille = ctx.uniformName('grilleStrength');
      const vig = ctx.uniformName('vignette');
      const flicker = ctx.uniformName('flicker');
      const body = [
        `vec2 sl_c = vUv * 2.0 - 1.0;`,
        `vec2 sl_off = sl_c.yx * sl_c.yx * (${curvature});`,
        `vec2 sl_warp = sl_c + sl_c * sl_off;`,
        `vec2 sl_uv = sl_warp * 0.5 + 0.5;`,
        `float sl_inX = smoothstep(0.0, 0.012, sl_uv.x) * smoothstep(0.0, 0.012, 1.0 - sl_uv.x);`,
        `float sl_inY = smoothstep(0.0, 0.012, sl_uv.y) * smoothstep(0.0, 0.012, 1.0 - sl_uv.y);`,
        `float sl_bounds = sl_inX * sl_inY;`,
        `vec3 sl_col = texture(${src}, clamp(sl_uv, vec2(0.0), vec2(1.0))).rgb;`,
        `float sl_scan = 1.0 - ${scanInt} * (0.5 + 0.5 * sin(sl_uv.y * ${scanCount} * 3.14159265));`,
        `float sl_maskR = 0.5 + 0.5 * sin(sl_uv.x * max(uResolution.x, 1.0) * 1.45);`,
        `float sl_maskG = 0.5 + 0.5 * sin(sl_uv.x * max(uResolution.x, 1.0) * 1.45 + 2.094395);`,
        `float sl_maskB = 0.5 + 0.5 * sin(sl_uv.x * max(uResolution.x, 1.0) * 1.45 + 4.188790);`,
        `vec3 sl_triad = mix(vec3(1.0), vec3(sl_maskR, sl_maskG, sl_maskB) * 1.45, ${grille});`,
        `float sl_vigMask = clamp(1.0 - dot(sl_warp * 0.55, sl_warp * 0.55) * ${vig} * 2.1, 0.0, 1.0);`,
        `float sl_flick = 1.0 + ${flicker} * sin(uTime * 48.0);`,
        `vec4 slOut = vec4(sl_col * sl_scan * sl_triad * sl_vigMask * sl_flick * sl_bounds, 1.0);`,
      ].join('\n');
      return { fragmentBody: body, wrapMode: 'clamp' };
    },
  },
  {
    type: 'vignette',
    label: 'Vignette',
    category: 'effects',
    description: 'Smoothly darkens frame corners to pull focus toward the center.',
    inputs: [
      { id: 'color', label: 'Color', type: 'vec3', defaultValue: [1.0, 1.0, 1.0] },
      { id: 'uv', label: 'UV', type: 'vec2' },
    ],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 0.45, min: 0.0, max: 1.0, step: 0.02 },
      { id: 'radius', label: 'Radius', type: 'float', defaultValue: 0.78, min: 0.1, max: 1.5, step: 0.02 },
      { id: 'softness', label: 'Softness', type: 'float', defaultValue: 0.45, min: 0.05, max: 1.2, step: 0.02 },
    ],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const strength = ctx.uniformName('strength');
      const radius = ctx.uniformName('radius');
      const softness = ctx.uniformName('softness');
      const d = ctx.varName('d');
      const mask = ctx.varName('mask');
      const out = ctx.varName('color');
      const code = [
        `float ${d} = length((${uv}) - vec2(0.5)) * 1.4142;`,
        `float ${mask} = 1.0 - smoothstep(${radius} - ${softness}, ${radius} + ${softness} * 0.5, ${d}) * ${strength};`,
        `vec3 ${out} = (${ctx.inputs.color}) * clamp(${mask}, 0.0, 1.0);`,
      ].join('\n');
      return { code, outputs: { color: out } };
    },
  },
  {
    type: 'halftone',
    label: 'Halftone Dots',
    category: 'effects',
    description: 'Transforms luminance or color into rotated graphic print dots.',
    inputs: [
      { id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.5, 0.5, 0.5] },
      { id: 'uv', label: 'UV', type: 'vec2' },
    ],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Dot Mask', type: 'float' },
    ],
    params: [
      { id: 'scale', label: 'Dot Density', type: 'float', defaultValue: 32.0, min: 6.0, max: 120.0, step: 1.0 },
      { id: 'angle', label: 'Screen Angle', type: 'float', defaultValue: 22.0, min: -90.0, max: 90.0, step: 1.0 },
      { id: 'contrast', label: 'Contrast', type: 'float', defaultValue: 1.25, min: 0.4, max: 3.0, step: 0.05 },
      { id: 'colorize', label: 'Keep Color', type: 'boolean', defaultValue: true },
      { id: 'inkColor', label: 'Ink Color', type: 'color', defaultValue: [0.06, 0.07, 0.14] },
      { id: 'paperColor', label: 'Paper Color', type: 'color', defaultValue: [0.97, 0.94, 0.87] },
    ],
    helperKeys: ['constants', 'safeMath'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const scale = ctx.uniformName('scale');
      const angle = ctx.uniformName('angle');
      const contrast = ctx.uniformName('contrast');
      const colorize = ctx.uniformName('colorize');
      const ink = ctx.uniformName('inkColor');
      const paper = ctx.uniformName('paperColor');
      const aspect = ctx.varName('aspect');
      const rp = ctx.varName('rp');
      const cell = ctx.varName('cell');
      const lum = ctx.varName('lum');
      const radius = ctx.varName('radius');
      const mask = ctx.varName('mask');
      const dotCol = ctx.varName('dotCol');
      const out = ctx.varName('color');
      const code = [
        `vec2 ${aspect} = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `vec2 ${rp} = sl_rot2(${angle} * (SL_PI / 180.0)) * (((${uv}) - vec2(0.5)) * ${aspect}) * ${scale};`,
        `vec2 ${cell} = fract(${rp}) - vec2(0.5);`,
        `float ${lum} = clamp(pow(max(dot(${ctx.inputs.color}, vec3(0.2126, 0.7152, 0.0722)), 0.0), ${contrast}), 0.0, 1.0);`,
        `float ${radius} = sqrt(max(${lum}, 0.0)) * 0.52;`,
        `float ${mask} = 1.0 - smoothstep(${radius} - 0.055, ${radius} + 0.055, length(${cell}));`,
        `vec3 ${dotCol} = (${colorize} != 0) ? ${ctx.inputs.color} : ${ink};`,
        `vec3 ${out} = mix(${paper}, ${dotCol}, ${mask});`,
      ].join('\n');
      return { code, outputs: { color: out, mask } };
    },
  },
  {
    type: 'filmGrain',
    label: 'Film Grain',
    category: 'effects',
    description: 'Adds subtle animated monochrome sensor grain for analog texture.',
    inputs: [
      { id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.5, 0.5, 0.5] },
      { id: 'uv', label: 'UV', type: 'vec2' },
    ],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 0.06, min: 0.0, max: 0.4, step: 0.005 },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 1.0, min: 0.25, max: 8.0, step: 0.25 },
      { id: 'animated', label: 'Animated', type: 'boolean', defaultValue: true },
    ],
    helperKeys: ['hash'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const strength = ctx.uniformName('strength');
      const scale = ctx.uniformName('scale');
      const animated = ctx.uniformName('animated');
      const seed = ctx.varName('seed');
      const grain = ctx.varName('grain');
      const out = ctx.varName('color');
      const code = [
        `float ${seed} = (${animated} != 0) ? fract(uTime * 13.37) * 97.1 : 0.0;`,
        `float ${grain} = (sl_hash21(floor((${uv}) * max(uResolution, vec2(1.0)) / max(${scale}, 0.25)) + vec2(${seed}, ${seed} * 0.53)) - 0.5) * 2.0;`,
        `vec3 ${out} = clamp((${ctx.inputs.color}) + vec3(${grain} * ${strength}), 0.0, 1.5);`,
      ].join('\n');
      return { code, outputs: { color: out } };
    },
  },
  {
    type: 'pixelate',
    label: 'Pixelate UV',
    category: 'effects',
    description: 'Quantizes UV coordinates into crisp square pixels.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [{ id: 'uv', label: 'Pixel UV', type: 'vec2' }],
    params: [
      { id: 'resolution', label: 'Grid Size', type: 'float', defaultValue: 48.0, min: 4.0, max: 256.0, step: 2.0 },
    ],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const res = ctx.uniformName('resolution');
      const cells = ctx.varName('cells');
      const out = ctx.varName('uv');
      const code = [
        `vec2 ${cells} = vec2(max(${res}, 2.0) * (uResolution.x / max(uResolution.y, 1.0)), max(${res}, 2.0));`,
        `vec2 ${out} = (floor((${uv}) * ${cells}) + vec2(0.5)) / ${cells};`,
      ].join('\n');
      return { code, outputs: { uv: out } };
    },
  },
];
