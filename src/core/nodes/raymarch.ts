import type { NodeDefinition } from '../types';

export const RAYMARCH_NODES: NodeDefinition[] = [
  {
    type: 'raymarchSphere',
    label: 'Raymarch Orb',
    category: 'raymarch',
    description:
      'Real-time 3D raymarched displaced liquid-metal crystal orb with Fresnel iridescence and soft ambient occlusion.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Mask', type: 'float' },
    ],
    params: [
      { id: 'orbitSpeed', label: 'Orbit Speed', type: 'float', defaultValue: 0.45, min: -3.0, max: 3.0, step: 0.05 },
      { id: 'displaceFreq', label: 'Displace Freq', type: 'float', defaultValue: 4.2, min: 0.5, max: 12.0, step: 0.1 },
      { id: 'displaceAmp', label: 'Displace Amp', type: 'float', defaultValue: 0.14, min: 0.0, max: 0.35, step: 0.01 },
      { id: 'iridescence', label: 'Iridescence', type: 'float', defaultValue: 0.85, min: 0.0, max: 2.0, step: 0.05 },
      { id: 'baseColor', label: 'Base Tint', type: 'color', defaultValue: [0.18, 0.56, 0.96] },
      { id: 'zoom', label: 'Camera Dist', type: 'float', defaultValue: 3.0, min: 1.9, max: 6.0, step: 0.1 },
    ],
    helperKeys: ['raymarch3d', 'cosinePalette', 'pbrHelpers'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const orbitSpeed = ctx.uniformName('orbitSpeed');
      const dispFreq = ctx.uniformName('displaceFreq');
      const dispAmp = ctx.uniformName('displaceAmp');
      const irid = ctx.uniformName('iridescence');
      const baseCol = ctx.uniformName('baseColor');
      const zoom = ctx.uniformName('zoom');

      const v = (s: string) => ctx.varName(s);
      const pUv = v('pUv');
      const ro = v('ro');
      const rd = v('rd');
      const t = v('t');
      const hit = v('hit');
      const glow = v('glow');
      const d = v('d');
      const p = v('p');
      const q = v('q');
      const disp = v('disp');
      const n = v('n');
      const ao = v('ao');
      const e = v('e');
      const np = v('np');
      const nq = v('nq');
      const nd = v('nd');
      const ap = v('ap');
      const aq = v('aq');
      const ad = v('ad');
      const refl = v('refl');
      const env = v('env');
      const fres = v('fres');
      const spec1 = v('spec1');
      const spec2 = v('spec2');
      const irCol = v('irCol');
      const bg = v('bg');
      const color = v('color');
      const mask = v('mask');

      const sdfExpr = (posVar: string, rotVar: string, outVar: string): string[] => [
        `vec3 ${rotVar} = ${posVar};`,
        `${rotVar}.xz = sl_rot2(uTime * ${orbitSpeed} + (uMouse.x - 0.5) * 2.2) * ${rotVar}.xz;`,
        `${rotVar}.yz = sl_rot2(uTime * ${orbitSpeed} * 0.45 + (uMouse.y - 0.5) * 1.4) * ${rotVar}.yz;`,
        `float ${outVar}_w1 = sin(${rotVar}.x * ${dispFreq} + uTime * 1.1) * sin(${rotVar}.y * ${dispFreq} - uTime * 0.85) * sin(${rotVar}.z * ${dispFreq} + uTime * 0.7);`,
        `float ${outVar}_w2 = sin((${rotVar}.x + ${rotVar}.z) * ${dispFreq} * 1.65 - uTime * 1.3) * 0.35;`,
        `float ${outVar} = sl_sdSphere3(${rotVar}, 0.92) + (${outVar}_w1 + ${outVar}_w2) * ${dispAmp};`,
      ];

      const code = [
        `vec2 ${pUv} = ((${uv}) - vec2(0.5)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `vec3 ${ro} = vec3(0.0, 0.0, ${zoom});`,
        `vec3 ${rd} = sl_safeNormalize3(vec3(${pUv} * 1.85, -1.55));`,
        `float ${t} = 0.0;`,
        `float ${hit} = 0.0;`,
        `float ${glow} = 0.0;`,
        `for (int i = 0; i < 60; i++) {`,
        `  vec3 ${p} = ${ro} + ${rd} * ${t};`,
        ...sdfExpr(p, q, d).map((l) => `  ${l}`),
        `  ${glow} += exp(-max(${d}, 0.0) * 6.5) * 0.028;`,
        `  if (${d} < 0.0025) {`,
        `    ${hit} = 1.0;`,
        `    break;`,
        `  }`,
        `  ${t} += max(${d}, 0.002) * 0.62;`,
        `  if (${t} > 9.0) {`,
        `    break;`,
        `  }`,
        `}`,
        `vec3 ${bg} = sl_envSky(${rd}) * 0.24 + ${baseCol} * ${glow} * 0.75;`,
        `vec3 ${color} = ${bg};`,
        `if (${hit} > 0.5) {`,
        `  vec3 ${disp} = ${ro} + ${rd} * ${t};`,
        `  vec3 ${n} = vec3(0.0);`,
        `  for (int k = 0; k < 4; k++) {`,
        `    vec3 ${e} = 0.003 * vec3((k == 0 || k == 3) ? 1.0 : -1.0, (k == 1 || k == 3) ? 1.0 : -1.0, (k == 2 || k == 3) ? 1.0 : -1.0);`,
        `    vec3 ${np} = ${disp} + ${e};`,
        ...sdfExpr(np, nq, nd).map((l) => `    ${l}`),
        `    ${n} += ${e} * ${nd};`,
        `  }`,
        `  ${n} = sl_safeNormalize3(${n});`,
        `  float ${ao} = 0.0;`,
        `  for (int j = 1; j <= 4; j++) {`,
        `    float ${ap}_h = 0.08 * float(j);`,
        `    vec3 ${ap} = ${disp} + ${n} * ${ap}_h;`,
        ...sdfExpr(ap, aq, ad).map((l) => `    ${l}`),
        `    ${ao} += (${ap}_h - ${ad}) * pow(0.65, float(j));`,
        `  }`,
        `  ${ao} = clamp(1.0 - ${ao} * 2.1, 0.15, 1.0);`,
        `  vec3 ${refl} = reflect(${rd}, ${n});`,
        `  vec3 ${env} = sl_envSky(${refl});`,
        `  float ${fres} = clamp(sl_fresnelSchlick(max(dot(${n}, -${rd}), 0.0), vec3(0.08)).r, 0.0, 1.0);`,
        `  vec3 ${irCol} = sl_cosinePalette(dot(${n}, -${rd}) * 1.15 + ${refl}.y * 0.35 + uTime * 0.12, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67));`,
        `  float ${spec1} = pow(max(dot(${refl}, sl_safeNormalize3(vec3(0.55, 0.55, 0.65))), 0.0), 42.0);`,
        `  float ${spec2} = pow(max(dot(${refl}, sl_safeNormalize3(vec3(-0.75, 0.25, 0.45))), 0.0), 20.0);`,
        `  vec3 ${color}_surf = mix(${baseCol} * 0.45, ${irCol}, clamp(${irid} * (0.28 + 0.72 * ${fres}), 0.0, 1.0));`,
        `  ${color} = (${color}_surf * (0.24 + 0.55 * ${ao}) + ${env} * (0.45 + 0.75 * ${fres})) * ${ao};`,
        `  ${color} += vec3(1.0, 0.94, 0.86) * ${spec1} * 1.25 + vec3(0.55, 0.82, 1.0) * ${spec2} * 0.55;`,
        `  ${color} += ${irCol} * pow(clamp(1.0 - max(dot(${n}, -${rd}), 0.0), 0.0, 1.0), 3.0) * ${irid} * 0.45;`,
        `}`,
        `float ${mask} = ${hit};`,
      ].join('\n');

      return { code, outputs: { color, mask } };
    },
  },
  {
    type: 'raymarchTorusKnot',
    label: 'Raymarch Torus Knot',
    category: 'raymarch',
    description:
      'Real-time 3D raymarched twisted torus knot sculpture with orbiting camera and neon rim lighting.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Mask', type: 'float' },
    ],
    params: [
      { id: 'orbitSpeed', label: 'Orbit Speed', type: 'float', defaultValue: 0.5, min: -3.0, max: 3.0, step: 0.05 },
      { id: 'twist', label: 'Twist Turns', type: 'float', defaultValue: 3.0, min: 1.0, max: 8.0, step: 1.0 },
      { id: 'thickness', label: 'Thickness', type: 'float', defaultValue: 0.21, min: 0.08, max: 0.42, step: 0.01 },
      { id: 'rimColor', label: 'Neon Rim', type: 'color', defaultValue: [0.1, 0.94, 1.0] },
      { id: 'accentColor', label: 'Accent Glow', type: 'color', defaultValue: [1.0, 0.16, 0.72] },
      { id: 'glowIntensity', label: 'Glow Intensity', type: 'float', defaultValue: 0.8, min: 0.0, max: 2.5, step: 0.05 },
    ],
    helperKeys: ['raymarch3d', 'pbrHelpers'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const orbitSpeed = ctx.uniformName('orbitSpeed');
      const twist = ctx.uniformName('twist');
      const thickness = ctx.uniformName('thickness');
      const rimColor = ctx.uniformName('rimColor');
      const accentColor = ctx.uniformName('accentColor');
      const glowInt = ctx.uniformName('glowIntensity');

      const v = (s: string) => ctx.varName(s);
      const pUv = v('pUv');
      const ro = v('ro');
      const rd = v('rd');
      const t = v('t');
      const hit = v('hit');
      const glow = v('glow');
      const p = v('p');
      const q = v('q');
      const d = v('d');
      const hitP = v('hitP');
      const n = v('n');
      const e = v('e');
      const np = v('np');
      const nq = v('nq');
      const nd = v('nd');
      const ndv = v('ndv');
      const refl = v('refl');
      const keyL = v('keyL');
      const rim = v('rim');
      const env = v('env');
      const spec = v('spec');
      const color = v('color');
      const mask = v('mask');

      const knotSdf = (posVar: string, qVar: string, outVar: string): string[] => [
        `vec3 ${qVar} = ${posVar};`,
        `${qVar}.xz = sl_rot2(uTime * ${orbitSpeed} + (uMouse.x - 0.5) * 2.4) * ${qVar}.xz;`,
        `${qVar}.xy = sl_rot2(uTime * ${orbitSpeed} * 0.42 + (uMouse.y - 0.5) * 1.4) * ${qVar}.xy;`,
        `float ${outVar}_ang = (abs(${qVar}.x) + abs(${qVar}.z) > 0.00001) ? atan(${qVar}.z, ${qVar}.x) : 0.0;`,
        `float ${outVar}_tw = max(floor(${twist} + 0.5), 1.0);`,
        `vec2 ${outVar}_loc = vec2(length(${qVar}.xz) - 0.94, ${qVar}.y);`,
        `${outVar}_loc = sl_rot2(${outVar}_ang * ${outVar}_tw * 0.5 + uTime * 0.55) * ${outVar}_loc;`,
        `float ${outVar}_a = length(${outVar}_loc - vec2(0.19, 0.0)) - ${thickness};`,
        `float ${outVar}_b = length(${outVar}_loc + vec2(0.19, 0.0)) - ${thickness};`,
        `float ${outVar} = sl_smin3(${outVar}_a, ${outVar}_b, 0.085);`,
      ];

      const code = [
        `vec2 ${pUv} = ((${uv}) - vec2(0.5)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `vec3 ${ro} = vec3(0.0, 0.15, 3.35);`,
        `vec3 ${rd} = sl_safeNormalize3(vec3(${pUv} * 1.85, -1.65));`,
        `float ${t} = 0.0;`,
        `float ${hit} = 0.0;`,
        `float ${glow} = 0.0;`,
        `for (int i = 0; i < 60; i++) {`,
        `  vec3 ${p} = ${ro} + ${rd} * ${t};`,
        ...knotSdf(p, q, d).map((l) => `  ${l}`),
        `  ${glow} += exp(-max(${d}, 0.0) * 10.0) * 0.032;`,
        `  if (${d} < 0.0025) {`,
        `    ${hit} = 1.0;`,
        `    break;`,
        `  }`,
        `  ${t} += max(${d}, 0.002) * 0.65;`,
        `  if (${t} > 9.5) {`,
        `    break;`,
        `  }`,
        `}`,
        `vec3 ${color} = vec3(0.015, 0.018, 0.045) + sl_envSky(${rd}) * 0.12;`,
        `vec3 ${color}_aura = mix(${rimColor}, ${accentColor}, clamp(${rd}.y * 0.8 + 0.5, 0.0, 1.0));`,
        `${color} += ${color}_aura * ${glow} * ${glowInt};`,
        `if (${hit} > 0.5) {`,
        `  vec3 ${hitP} = ${ro} + ${rd} * ${t};`,
        `  vec3 ${n} = vec3(0.0);`,
        `  for (int k = 0; k < 4; k++) {`,
        `    vec3 ${e} = 0.003 * vec3((k == 0 || k == 3) ? 1.0 : -1.0, (k == 1 || k == 3) ? 1.0 : -1.0, (k == 2 || k == 3) ? 1.0 : -1.0);`,
        `    vec3 ${np} = ${hitP} + ${e};`,
        ...knotSdf(np, nq, nd).map((l) => `    ${l}`),
        `    ${n} += ${e} * ${nd};`,
        `  }`,
        `  ${n} = sl_safeNormalize3(${n});`,
        `  float ${ndv} = max(dot(${n}, -${rd}), 0.0);`,
        `  vec3 ${refl} = reflect(${rd}, ${n});`,
        `  vec3 ${env} = sl_envSky(${refl});`,
        `  vec3 ${keyL} = sl_safeNormalize3(vec3(0.65, 0.72, 0.5));`,
        `  float ${spec} = pow(max(dot(${refl}, ${keyL}), 0.0), 48.0);`,
        `  float ${rim} = pow(clamp(1.0 - ${ndv}, 0.0, 1.0), 2.4);`,
        `  float ${color}_stripe = 0.5 + 0.5 * sin(((abs(${hitP}.x) + abs(${hitP}.z) > 0.00001) ? atan(${hitP}.z, ${hitP}.x) : 0.0) * 4.0 + uTime * 2.0);`,
        `  vec3 ${color}_neon = mix(${rimColor}, ${accentColor}, ${color}_stripe);`,
        `  ${color} = vec3(0.06, 0.075, 0.12) * (0.28 + 0.72 * max(dot(${n}, ${keyL}), 0.0));`,
        `  ${color} += ${env} * (0.22 + 0.65 * ${rim});`,
        `  ${color} += ${color}_neon * ${rim} * 1.45 * ${glowInt};`,
        `  ${color} += vec3(1.0, 0.96, 0.92) * ${spec} * 1.2;`,
        `}`,
        `float ${mask} = ${hit};`,
      ].join('\n');

      return { code, outputs: { color, mask } };
    },
  },
  {
    type: 'raymarchFractal',
    label: 'Raymarch Fractal',
    category: 'raymarch',
    description:
      'Real-time 3D raymarched folded Menger-style recursive fractal with orbit-trap spectral coloring and volumetric glow.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Mask', type: 'float' },
    ],
    params: [
      { id: 'orbitSpeed', label: 'Orbit Speed', type: 'float', defaultValue: 0.32, min: -2.5, max: 2.5, step: 0.04 },
      { id: 'foldScale', label: 'Fold Scale', type: 'float', defaultValue: 3.0, min: 2.1, max: 3.8, step: 0.05 },
      { id: 'morph', label: 'Fold Morph', type: 'float', defaultValue: 0.35, min: 0.0, max: 1.0, step: 0.02 },
      { id: 'glowIntensity', label: 'Glow Intensity', type: 'float', defaultValue: 0.95, min: 0.0, max: 2.5, step: 0.05 },
      { id: 'colorShift', label: 'Color Shift', type: 'float', defaultValue: 0.14, min: 0.0, max: 1.0, step: 0.01 },
    ],
    helperKeys: ['raymarch3d', 'cosinePalette'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const orbitSpeed = ctx.uniformName('orbitSpeed');
      const foldScale = ctx.uniformName('foldScale');
      const morph = ctx.uniformName('morph');
      const glowInt = ctx.uniformName('glowIntensity');
      const colorShift = ctx.uniformName('colorShift');

      const v = (s: string) => ctx.varName(s);
      const pUv = v('pUv');
      const ro = v('ro');
      const rd = v('rd');
      const t = v('t');
      const hit = v('hit');
      const steps = v('steps');
      const glow = v('glow');
      const trap = v('trap');
      const p = v('p');
      const q = v('q');
      const d = v('d');
      const hitP = v('hitP');
      const n = v('n');
      const e = v('e');
      const np = v('np');
      const nq = v('nq');
      const nd = v('nd');
      const nTrap = v('nTrap');
      const ao = v('ao');
      const pal = v('pal');
      const rim = v('rim');
      const color = v('color');
      const mask = v('mask');

      const fractalSdf = (posVar: string, qVar: string, outVar: string, trapVar: string): string[] => [
        `vec3 ${qVar} = ${posVar};`,
        `${qVar}.xz = sl_rot2(uTime * ${orbitSpeed} + (uMouse.x - 0.5) * 2.0) * ${qVar}.xz;`,
        `${qVar}.yz = sl_rot2(uTime * ${orbitSpeed} * 0.52 + (uMouse.y - 0.5) * 1.4) * ${qVar}.yz;`,
        `float ${outVar} = sl_sdBox3(${qVar}, vec3(1.0));`,
        `float ${outVar}_s = 1.0;`,
        `${trapVar} = 10.0;`,
        `for (int m = 0; m < 4; m++) {`,
        `  vec3 ${outVar}_a = mod(${qVar} * ${outVar}_s, 2.0) - 1.0;`,
        `  ${outVar}_a.xy = sl_rot2(${morph} * 0.28 * sin(uTime * 0.5 + float(m))) * ${outVar}_a.xy;`,
        `  ${outVar}_s *= ${foldScale};`,
        `  vec3 ${outVar}_r = abs(vec3(1.0) - 3.0 * abs(${outVar}_a));`,
        `  float ${outVar}_da = max(${outVar}_r.x, ${outVar}_r.y);`,
        `  float ${outVar}_db = max(${outVar}_r.y, ${outVar}_r.z);`,
        `  float ${outVar}_dc = max(${outVar}_r.z, ${outVar}_r.x);`,
        `  float ${outVar}_c = (min(${outVar}_da, min(${outVar}_db, ${outVar}_dc)) - 1.0) / max(${outVar}_s, 0.001);`,
        `  ${outVar} = max(${outVar}, ${outVar}_c);`,
        `  ${trapVar} = min(${trapVar}, length(${outVar}_r.xz - vec2(0.45)) * 0.28 + float(m) * 0.14);`,
        `}`,
      ];

      const code = [
        `vec2 ${pUv} = ((${uv}) - vec2(0.5)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `vec3 ${ro} = vec3(0.0, 0.12, 3.05);`,
        `vec3 ${rd} = sl_safeNormalize3(vec3(${pUv} * 1.9, -1.55));`,
        `float ${t} = 0.0;`,
        `float ${hit} = 0.0;`,
        `float ${steps} = 0.0;`,
        `float ${glow} = 0.0;`,
        `float ${trap} = 0.0;`,
        `for (int i = 0; i < 56; i++) {`,
        `  ${steps} = float(i);`,
        `  vec3 ${p} = ${ro} + ${rd} * ${t};`,
        ...fractalSdf(p, q, d, trap).map((l) => `  ${l}`),
        `  ${glow} += exp(-max(${d}, 0.0) * 16.0) * 0.036;`,
        `  if (${d} < 0.003) {`,
        `    ${hit} = 1.0;`,
        `    break;`,
        `  }`,
        `  ${t} += max(${d}, 0.0025) * 0.72;`,
        `  if (${t} > 8.5) {`,
        `    break;`,
        `  }`,
        `}`,
        `vec3 ${pal} = sl_cosinePalette(${trap} * 0.9 + ${colorShift} + uTime * 0.06, vec3(0.45, 0.42, 0.58), vec3(0.52, 0.48, 0.42), vec3(1.0, 1.0, 1.0), vec3(0.68, 0.25, 0.12));`,
        `vec3 ${color} = vec3(0.015, 0.018, 0.048) + sl_envSky(${rd}) * 0.12 + ${pal} * ${glow} * ${glowInt};`,
        `if (${hit} > 0.5) {`,
        `  vec3 ${hitP} = ${ro} + ${rd} * ${t};`,
        `  vec3 ${n} = vec3(0.0);`,
        `  float ${nTrap} = 0.0;`,
        `  for (int k = 0; k < 4; k++) {`,
        `    vec3 ${e} = 0.0035 * vec3((k == 0 || k == 3) ? 1.0 : -1.0, (k == 1 || k == 3) ? 1.0 : -1.0, (k == 2 || k == 3) ? 1.0 : -1.0);`,
        `    vec3 ${np} = ${hitP} + ${e};`,
        ...fractalSdf(np, nq, nd, nTrap).map((l) => `    ${l}`),
        `    ${n} += ${e} * ${nd};`,
        `  }`,
        `  ${n} = sl_safeNormalize3(${n});`,
        `  float ${ao} = clamp(1.0 - ${steps} / 56.0, 0.12, 1.0);`,
        `  float ${rim} = pow(clamp(1.0 - max(dot(${n}, -${rd}), 0.0), 0.0, 1.0), 2.5);`,
        `  float ${color}_diff = 0.22 + 0.78 * max(dot(${n}, sl_safeNormalize3(vec3(0.6, 0.75, 0.45))), 0.0);`,
        `  ${color} = ${pal} * ${color}_diff * ${ao} * 1.15;`,
        `  ${color} += ${pal} * (${glow} * ${glowInt} * 0.8 + ${rim} * 0.85);`,
        `  ${color} += vec3(0.95, 0.96, 1.0) * pow(max(dot(reflect(${rd}, ${n}), sl_safeNormalize3(vec3(0.6, 0.75, 0.45))), 0.0), 24.0) * 0.45;`,
        `}`,
        `float ${mask} = ${hit};`,
      ].join('\n');

      return { code, outputs: { color, mask } };
    },
  },
  {
    type: 'raymarchTerrain',
    label: 'Raymarch Canyon',
    category: 'raymarch',
    description:
      'Real-time 3D raymarched procedural FBM mountain canyon with warm sunset lighting and atmospheric fog.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'depth', label: 'Depth', type: 'float' },
    ],
    params: [
      { id: 'flySpeed', label: 'Fly Speed', type: 'float', defaultValue: 0.75, min: -3.0, max: 3.0, step: 0.05 },
      { id: 'ridgeHeight', label: 'Ridge Height', type: 'float', defaultValue: 1.65, min: 0.3, max: 3.5, step: 0.05 },
      { id: 'terrainScale', label: 'Terrain Scale', type: 'float', defaultValue: 0.26, min: 0.08, max: 0.9, step: 0.02 },
      { id: 'fogDensity', label: 'Fog Density', type: 'float', defaultValue: 0.085, min: 0.01, max: 0.25, step: 0.005 },
      { id: 'sunColor', label: 'Sun Color', type: 'color', defaultValue: [1.0, 0.62, 0.28] },
      { id: 'fogColor', label: 'Fog Color', type: 'color', defaultValue: [0.88, 0.42, 0.26] },
    ],
    helperKeys: ['raymarch3d', 'fbm'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const flySpeed = ctx.uniformName('flySpeed');
      const ridgeHeight = ctx.uniformName('ridgeHeight');
      const terrainScale = ctx.uniformName('terrainScale');
      const fogDensity = ctx.uniformName('fogDensity');
      const sunColor = ctx.uniformName('sunColor');
      const fogColor = ctx.uniformName('fogColor');

      const v = (s: string) => ctx.varName(s);
      const pUv = v('pUv');
      const zCam = v('zCam');
      const pathX = v('pathX');
      const ro = v('ro');
      const look = v('look');
      const fwd = v('fwd');
      const right = v('right');
      const up = v('up');
      const rd = v('rd');
      const sunDir = v('sunDir');
      const sky = v('sky');
      const t = v('t');
      const hit = v('hit');
      const p = v('p');
      const h = v('h');
      const d = v('d');
      const hitP = v('hitP');
      const n = v('n');
      const eps = v('eps');
      const hx = v('hx');
      const hz = v('hz');
      const bands = v('bands');
      const rock = v('rock');
      const diff = v('diff');
      const fogAmt = v('fogAmt');
      const color = v('color');
      const depth = v('depth');

      const heightExpr = (xzVar: string, outVar: string): string[] => [
        `float ${outVar}_px = sin(${xzVar}.y * 0.2) * 2.1;`,
        `float ${outVar}_ch = smoothstep(0.5, 3.8, abs(${xzVar}.x - ${outVar}_px));`,
        `float ${outVar}_n = sl_fbmSimplex(${xzVar} * ${terrainScale}, 4, 2.05, 0.5);`,
        `float ${outVar} = (${outVar}_n * ${outVar}_n * 1.45 + 0.35) * ${ridgeHeight} * (0.18 + 0.82 * ${outVar}_ch) - 0.85;`,
      ];

      const code = [
        `vec2 ${pUv} = ((${uv}) - vec2(0.5)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `float ${zCam} = uTime * ${flySpeed};`,
        `float ${pathX} = sin(${zCam} * 0.2) * 2.1;`,
        `vec3 ${ro} = vec3(${pathX}, 0.58 + (uMouse.y - 0.5) * 0.45, ${zCam});`,
        `vec3 ${look} = vec3(sin((${zCam} + 5.0) * 0.2) * 2.1 + (uMouse.x - 0.5) * 2.2, 0.28, ${zCam} + 5.0);`,
        `vec3 ${fwd} = sl_safeNormalize3(${look} - ${ro});`,
        `vec3 ${right} = sl_safeNormalize3(cross(${fwd}, vec3(0.0, 1.0, 0.0)));`,
        `vec3 ${up} = sl_safeNormalize3(cross(${right}, ${fwd}));`,
        `vec3 ${rd} = sl_safeNormalize3(${fwd} * 1.45 + ${right} * ${pUv}.x * 1.7 + ${up} * ${pUv}.y * 1.7);`,
        `vec3 ${sunDir} = sl_safeNormalize3(vec3(0.32, 0.24, 0.92));`,
        `float ${sky}_h = clamp(${rd}.y * 0.9 + 0.25, 0.0, 1.0);`,
        `vec3 ${sky} = mix(${fogColor} * 1.08, vec3(0.16, 0.14, 0.34), smoothstep(0.12, 0.88, ${sky}_h));`,
        `float ${sky}_sd = max(dot(${rd}, ${sunDir}), 0.0);`,
        `${sky} += ${sunColor} * (pow(${sky}_sd, 72.0) * 1.85 + pow(${sky}_sd, 8.0) * 0.42);`,
        `float ${t} = 0.2;`,
        `float ${hit} = 0.0;`,
        `for (int i = 0; i < 64; i++) {`,
        `  vec3 ${p} = ${ro} + ${rd} * ${t};`,
        ...heightExpr(`${p}.xz`, h).map((l) => `  ${l}`),
        `  float ${d} = ${p}.y - ${h};`,
        `  if (${d} < 0.012 + ${t} * 0.0025) {`,
        `    ${hit} = 1.0;`,
        `    break;`,
        `  }`,
        `  ${t} += max(${d} * 0.48, 0.045);`,
        `  if (${t} > 26.0) {`,
        `    break;`,
        `  }`,
        `}`,
        `vec3 ${color} = ${sky};`,
        `if (${hit} > 0.5) {`,
        `  vec3 ${hitP} = ${ro} + ${rd} * ${t};`,
        `  float ${eps} = 0.05;`,
        ...heightExpr(`${hitP}.xz`, h + '_c').map((l) => `  ${l}`),
        ...heightExpr(`(${hitP}.xz + vec2(${eps}, 0.0))`, hx).map((l) => `  ${l}`),
        ...heightExpr(`(${hitP}.xz + vec2(0.0, ${eps}))`, hz).map((l) => `  ${l}`),
        `  vec3 ${n} = sl_safeNormalize3(vec3(${h}_c - ${hx}, ${eps}, ${h}_c - ${hz}));`,
        `  float ${bands} = 0.5 + 0.5 * sin(${hitP}.y * 10.5 + sl_fbmSimplex(${hitP}.xz * 0.65, 3, 2.0, 0.5) * 4.2);`,
        `  vec3 ${rock} = mix(vec3(0.24, 0.095, 0.065), vec3(0.68, 0.31, 0.16), ${bands});`,
        `  ${rock} = mix(${rock}, vec3(0.92, 0.62, 0.36), smoothstep(0.55, 1.35, ${hitP}.y) * 0.42);`,
        `  float ${diff} = max(dot(${n}, ${sunDir}), 0.0);`,
        `  float ${fogAmt} = 1.0 - exp(-${t} * ${fogDensity});`,
        `  vec3 ${color}_lit = ${rock} * (vec3(0.22, 0.14, 0.24) + ${sunColor} * ${diff} * 1.35 + vec3(0.45, 0.24, 0.18) * max(${n}.y, 0.0) * 0.32);`,
        `  ${color} = mix(${color}_lit, mix(${fogColor}, ${sunColor} * 0.9, pow(${sky}_sd, 4.0) * 0.45), clamp(${fogAmt}, 0.0, 1.0));`,
        `}`,
        `float ${depth} = ${hit} > 0.5 ? clamp(${t} / 26.0, 0.0, 1.0) : 1.0;`,
      ].join('\n');

      return { code, outputs: { color, depth } };
    },
  },
  {
    type: 'raymarchMetaballs',
    label: 'Raymarch Metaballs',
    category: 'raymarch',
    description:
      'Real-time 3D raymarched smooth-blended floating chrome metaballs with chromatic Fresnel reflections.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Mask', type: 'float' },
    ],
    params: [
      { id: 'speed', label: 'Flow Speed', type: 'float', defaultValue: 0.72, min: -3.0, max: 3.0, step: 0.05 },
      { id: 'smoothness', label: 'Blend Smooth', type: 'float', defaultValue: 0.46, min: 0.06, max: 1.2, step: 0.02 },
      { id: 'chromeTint', label: 'Chrome Tint', type: 'color', defaultValue: [0.86, 0.92, 1.0] },
      { id: 'iridescence', label: 'Iridescence', type: 'float', defaultValue: 0.85, min: 0.0, max: 2.0, step: 0.05 },
      { id: 'spread', label: 'Orbit Spread', type: 'float', defaultValue: 0.88, min: 0.3, max: 1.6, step: 0.04 },
    ],
    helperKeys: ['raymarch3d', 'cosinePalette', 'pbrHelpers'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const speed = ctx.uniformName('speed');
      const smoothness = ctx.uniformName('smoothness');
      const chromeTint = ctx.uniformName('chromeTint');
      const irid = ctx.uniformName('iridescence');
      const spread = ctx.uniformName('spread');

      const v = (s: string) => ctx.varName(s);
      const pUv = v('pUv');
      const ro = v('ro');
      const rd = v('rd');
      const t = v('t');
      const hit = v('hit');
      const p = v('p');
      const d = v('d');
      const hitP = v('hitP');
      const n = v('n');
      const e = v('e');
      const np = v('np');
      const nd = v('nd');
      const ao = v('ao');
      const ap = v('ap');
      const ad = v('ad');
      const refl = v('refl');
      const fres = v('fres');
      const env = v('env');
      const irCol = v('irCol');
      const spec = v('spec');
      const color = v('color');
      const mask = v('mask');

      const metaSdf = (posVar: string, outVar: string): string[] => [
        `float ${outVar}_tm = uTime * ${speed};`,
        `vec3 ${outVar}_p0 = vec3(sin(${outVar}_tm * 1.1) * ${spread} * 0.72, cos(${outVar}_tm * 0.82) * ${spread} * 0.45, cos(${outVar}_tm * 0.95) * 0.38);`,
        `vec3 ${outVar}_p1 = vec3(cos(${outVar}_tm * 0.92 + 1.8) * ${spread} * 0.78, sin(${outVar}_tm * 1.24 + 0.7) * ${spread} * 0.48, sin(${outVar}_tm * 0.78) * 0.44);`,
        `vec3 ${outVar}_p2 = vec3(sin(${outVar}_tm * 0.76 + 3.6) * ${spread} * 0.65, sin(${outVar}_tm * 0.9 + 2.5) * ${spread} * 0.56, cos(${outVar}_tm * 1.12 + 1.2) * 0.48);`,
        `vec3 ${outVar}_p3 = vec3(cos(${outVar}_tm * 1.3 + 4.9) * ${spread} * 0.58, cos(${outVar}_tm * 0.72 + 4.1) * ${spread} * 0.52, sin(${outVar}_tm * 1.05 + 2.8) * 0.36);`,
        `float ${outVar} = sl_sdSphere3(${posVar} - ${outVar}_p0, 0.52);`,
        `${outVar} = sl_smin3(${outVar}, sl_sdSphere3(${posVar} - ${outVar}_p1, 0.46), ${smoothness});`,
        `${outVar} = sl_smin3(${outVar}, sl_sdSphere3(${posVar} - ${outVar}_p2, 0.42), ${smoothness});`,
        `${outVar} = sl_smin3(${outVar}, sl_sdSphere3(${posVar} - ${outVar}_p3, 0.38), ${smoothness});`,
        `${outVar} = sl_smin3(${outVar}, sl_sdSphere3(${posVar}, 0.44 + 0.08 * sin(${outVar}_tm * 1.6)), ${smoothness});`,
      ];

      const code = [
        `vec2 ${pUv} = ((${uv}) - vec2(0.5)) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);`,
        `vec3 ${ro} = vec3(sin(uTime * 0.25 + (uMouse.x - 0.5) * 2.2) * 0.55, (uMouse.y - 0.5) * 0.7, 3.35);`,
        `vec3 ${rd} = sl_safeNormalize3(vec3(${pUv} * 1.85, -1.6) - vec3(${ro}.xy * 0.14, 0.0));`,
        `float ${t} = 0.0;`,
        `float ${hit} = 0.0;`,
        `for (int i = 0; i < 56; i++) {`,
        `  vec3 ${p} = ${ro} + ${rd} * ${t};`,
        ...metaSdf(p, d).map((l) => `  ${l}`),
        `  if (${d} < 0.0025) {`,
        `    ${hit} = 1.0;`,
        `    break;`,
        `  }`,
        `  ${t} += max(${d}, 0.002) * 0.78;`,
        `  if (${t} > 9.5) {`,
        `    break;`,
        `  }`,
        `}`,
        `vec3 ${color} = mix(vec3(0.025, 0.032, 0.068), vec3(0.075, 0.11, 0.2), clamp(1.0 - length(${pUv}) * 0.95, 0.0, 1.0)) + sl_envSky(${rd}) * 0.14;`,
        `if (${hit} > 0.5) {`,
        `  vec3 ${hitP} = ${ro} + ${rd} * ${t};`,
        `  vec3 ${n} = vec3(0.0);`,
        `  for (int k = 0; k < 4; k++) {`,
        `    vec3 ${e} = 0.003 * vec3((k == 0 || k == 3) ? 1.0 : -1.0, (k == 1 || k == 3) ? 1.0 : -1.0, (k == 2 || k == 3) ? 1.0 : -1.0);`,
        `    vec3 ${np} = ${hitP} + ${e};`,
        ...metaSdf(np, nd).map((l) => `    ${l}`),
        `    ${n} += ${e} * ${nd};`,
        `  }`,
        `  ${n} = sl_safeNormalize3(${n});`,
        `  float ${ao} = 0.0;`,
        `  for (int j = 1; j <= 4; j++) {`,
        `    float ${ap}_h = 0.09 * float(j);`,
        `    vec3 ${ap} = ${hitP} + ${n} * ${ap}_h;`,
        ...metaSdf(ap, ad).map((l) => `    ${l}`),
        `    ${ao} += (${ap}_h - ${ad}) * pow(0.62, float(j));`,
        `  }`,
        `  ${ao} = clamp(1.0 - ${ao} * 1.9, 0.2, 1.0);`,
        `  vec3 ${refl} = reflect(${rd}, ${n});`,
        `  float ${fres} = clamp(sl_fresnelSchlick(max(dot(${n}, -${rd}), 0.0), vec3(0.72)).r, 0.0, 1.0);`,
        `  vec3 ${env} = vec3(sl_envSky(${refl} + vec3(0.035, 0.0, 0.0)).r, sl_envSky(${refl}).g, sl_envSky(${refl} - vec3(0.035, 0.0, 0.0)).b);`,
        `  vec3 ${irCol} = sl_cosinePalette(dot(${n}, -${rd}) * 0.9 + ${refl}.x * 0.4 + ${refl}.y * 0.25 + uTime * 0.08, vec3(0.55), vec3(0.45), vec3(1.0), vec3(0.02, 0.34, 0.68));`,
        `  float ${spec} = pow(max(dot(${refl}, sl_safeNormalize3(vec3(0.55, 0.6, 0.65))), 0.0), 64.0);`,
        `  ${color} = mix(${env} * ${chromeTint}, ${irCol} * (0.45 + 0.55 * ${env}), clamp(${irid} * (0.22 + 0.55 * (1.0 - max(dot(${n}, -${rd}), 0.0))), 0.0, 0.85));`,
        `  ${color} = ${color} * (0.5 + 0.65 * ${fres}) * ${ao} + vec3(1.0, 0.98, 0.95) * ${spec} * 1.35;`,
        `}`,
        `float ${mask} = ${hit};`,
      ].join('\n');

      return { code, outputs: { color, mask } };
    },
  },
];
