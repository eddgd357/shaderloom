import type { NodeDefinition } from '../types';
import { fmtFloat } from '../compiler/coercion';

export const NOISE_NODES: NodeDefinition[] = [
  {
    type: 'simplexNoise',
    label: 'Simplex Noise',
    category: 'noise',
    description: 'Smooth 2D simplex noise normalized into [0, 1].',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'time', label: 'Time', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 4.0, min: 0.5, max: 32.0, step: 0.25 },
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 0.15, min: -4.0, max: 4.0, step: 0.05 },
      { id: 'seed', label: 'Seed', type: 'float', defaultValue: 0.0, min: -100.0, max: 100.0, step: 0.5 },
    ],
    helperKeys: ['simplex2d'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const t = ctx.inputConnected.time ? ctx.inputs.time : 'uTime';
      const scale = ctx.uniformName('scale');
      const speed = ctx.uniformName('speed');
      const seed = ctx.uniformName('seed');
      const out = ctx.varName('value');
      const code = `float ${out} = sl_snoise2((${uv}) * ${scale} + vec2(${seed}, ${seed} * 0.73) + vec2(${t} * ${speed}, -${t} * ${speed} * 0.6)) * 0.5 + 0.5;`;
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'perlinNoise',
    label: 'Perlin Noise',
    category: 'noise',
    description: 'Classic gradient 2D Perlin noise normalized into [0, 1].',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'time', label: 'Time', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 5.0, min: 0.5, max: 32.0, step: 0.25 },
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 0.12, min: -4.0, max: 4.0, step: 0.05 },
      { id: 'seed', label: 'Seed', type: 'float', defaultValue: 0.0, min: -100.0, max: 100.0, step: 0.5 },
    ],
    helperKeys: ['perlin2d'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const t = ctx.inputConnected.time ? ctx.inputs.time : 'uTime';
      const scale = ctx.uniformName('scale');
      const speed = ctx.uniformName('speed');
      const seed = ctx.uniformName('seed');
      const out = ctx.varName('value');
      const code = `float ${out} = clamp(sl_pnoise2((${uv}) * ${scale} + vec2(${seed}, ${seed} * 1.17) + vec2(${t} * ${speed}, ${t} * ${speed} * 0.5)) * 0.5 + 0.5, 0.0, 1.0);`;
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'fbmNoise',
    label: 'FBM Noise',
    category: 'noise',
    description: 'Layered fractional Brownian motion noise with simplex, Perlin, or ridged basis.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'time', label: 'Time', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      {
        id: 'basis',
        label: 'Basis',
        type: 'select',
        defaultValue: 'simplex',
        options: [
          { label: 'Simplex', value: 'simplex' },
          { label: 'Perlin', value: 'perlin' },
          { label: 'Ridged', value: 'ridged' },
        ],
      },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 4.0, min: 0.5, max: 32.0, step: 0.25 },
      { id: 'octaves', label: 'Octaves', type: 'int', defaultValue: 5, min: 1, max: 8, step: 1 },
      { id: 'lacunarity', label: 'Lacunarity', type: 'float', defaultValue: 2.0, min: 1.1, max: 4.0, step: 0.05 },
      { id: 'gain', label: 'Gain', type: 'float', defaultValue: 0.5, min: 0.1, max: 0.9, step: 0.02 },
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 0.1, min: -3.0, max: 3.0, step: 0.02 },
      { id: 'seed', label: 'Seed', type: 'float', defaultValue: 0.0, min: -100.0, max: 100.0, step: 0.5 },
    ],
    helperKeys: ['fbm'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const t = ctx.inputConnected.time ? ctx.inputs.time : 'uTime';
      const basis = String(ctx.params.basis ?? 'simplex');
      const fn =
        basis === 'perlin'
          ? 'sl_fbmPerlin'
          : basis === 'ridged'
            ? 'sl_fbmRidged'
            : 'sl_fbmSimplex';
      const scale = ctx.uniformName('scale');
      const octaves = ctx.uniformName('octaves');
      const lac = ctx.uniformName('lacunarity');
      const gain = ctx.uniformName('gain');
      const speed = ctx.uniformName('speed');
      const seed = ctx.uniformName('seed');
      const p = ctx.varName('p');
      const out = ctx.varName('value');
      const code = [
        `vec2 ${p} = (${uv}) * ${scale} + vec2(${seed}, ${seed} * 0.61) + vec2(${t} * ${speed}, -${t} * ${speed} * 0.7);`,
        `float ${out} = clamp(${fn}(${p}, ${octaves}, ${lac}, ${gain}), 0.0, 1.0);`,
      ].join('\n');
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'voronoiNoise',
    label: 'Voronoi Cells',
    category: 'noise',
    description: 'Animated cellular Voronoi noise outputting distance, glowing border mask, and cell ID.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'time', label: 'Time', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [
      { id: 'f1', label: 'F1 Dist', type: 'float' },
      { id: 'edge', label: 'Edge Mask', type: 'float' },
      { id: 'cellId', label: 'Cell ID', type: 'float' },
    ],
    params: [
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 6.0, min: 1.0, max: 32.0, step: 0.25 },
      { id: 'jitter', label: 'Jitter', type: 'float', defaultValue: 0.9, min: 0.0, max: 1.0, step: 0.02 },
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 0.6, min: -4.0, max: 4.0, step: 0.05 },
      { id: 'edgeWidth', label: 'Edge Width', type: 'float', defaultValue: 0.08, min: 0.005, max: 0.5, step: 0.005 },
      { id: 'seed', label: 'Seed', type: 'float', defaultValue: 0.0, min: -100.0, max: 100.0, step: 0.5 },
    ],
    helperKeys: ['voronoi'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const t = ctx.inputConnected.time ? ctx.inputs.time : 'uTime';
      const scale = ctx.uniformName('scale');
      const jitter = ctx.uniformName('jitter');
      const speed = ctx.uniformName('speed');
      const edgeWidth = ctx.uniformName('edgeWidth');
      const seed = ctx.uniformName('seed');
      const v = ctx.varName('vor');
      const f1 = ctx.varName('f1');
      const edge = ctx.varName('edge');
      const cellId = ctx.varName('cellId');
      const code = [
        `vec3 ${v} = sl_voronoi((${uv}) * ${scale} + vec2(${seed}, ${seed} * 0.43), ${jitter}, ${t} * ${speed});`,
        `float ${f1} = clamp(${v}.x, 0.0, 1.0);`,
        `float ${edge} = 1.0 - smoothstep(0.0, max(${edgeWidth}, 0.001), ${v}.y);`,
        `float ${cellId} = ${v}.z;`,
      ].join('\n');
      return { code, outputs: { f1, edge, cellId } };
    },
  },
  {
    type: 'domainWarp',
    label: 'Domain Warp',
    category: 'noise',
    description: 'Distorts UV coordinates with animated FBM vector flow for organic fluid motion.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'time', label: 'Time', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'uv', label: 'Warped UV', type: 'vec2' }],
    params: [
      { id: 'strength', label: 'Strength', type: 'float', defaultValue: 0.35, min: 0.0, max: 2.0, step: 0.02 },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 2.5, min: 0.5, max: 16.0, step: 0.1 },
      { id: 'octaves', label: 'Octaves', type: 'int', defaultValue: 4, min: 1, max: 8, step: 1 },
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 0.3, min: -3.0, max: 3.0, step: 0.05 },
    ],
    helperKeys: ['domainWarp'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const t = ctx.inputConnected.time ? ctx.inputs.time : 'uTime';
      const strength = ctx.uniformName('strength');
      const scale = ctx.uniformName('scale');
      const octaves = ctx.uniformName('octaves');
      const speed = ctx.uniformName('speed');
      const out = ctx.varName('uv');
      const code = `vec2 ${out} = sl_domainWarp(${uv}, ${strength}, ${scale}, ${speed}, ${t}, ${octaves});`;
      return { code, outputs: { uv: out } };
    },
  },
  {
    type: 'checkerboard',
    label: 'Checkerboard',
    category: 'noise',
    description: 'Anti-aliased checkerboard grid pattern.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [{ id: 'value', label: 'Mask', type: 'float' }],
    params: [
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 8.0, min: 1.0, max: 64.0, step: 1.0 },
      { id: 'softness', label: 'Softness', type: 'float', defaultValue: 0.02, min: 0.0, max: 0.25, step: 0.005 },
    ],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const scale = ctx.uniformName('scale');
      const softness = ctx.uniformName('softness');
      const p = ctx.varName('p');
      const f = ctx.varName('f');
      const out = ctx.varName('value');
      const code = [
        `vec2 ${p} = (${uv}) * ${scale};`,
        `vec2 ${f} = smoothstep(vec2(0.5 - ${softness}), vec2(0.5 + ${softness} + 0.0001), fract(${p}));`,
        `float ${out} = abs(${f}.x - ${f}.y);`,
      ].join('\n');
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'brickPattern',
    label: 'Brick & Tile',
    category: 'noise',
    description: 'Procedural staggered masonry or tile layout outputting beveled height, mortar, and cell ID.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'mask', label: 'Tile Height', type: 'float' },
      { id: 'mortar', label: 'Mortar Mask', type: 'float' },
      { id: 'cellId', label: 'Cell ID', type: 'float' },
    ],
    params: [
      { id: 'columns', label: 'Columns', type: 'float', defaultValue: 4.0, min: 1.0, max: 24.0, step: 1.0 },
      { id: 'rows', label: 'Rows', type: 'float', defaultValue: 8.0, min: 1.0, max: 24.0, step: 1.0 },
      { id: 'mortarWidth', label: 'Mortar Width', type: 'float', defaultValue: 0.04, min: 0.005, max: 0.25, step: 0.005 },
      { id: 'bevel', label: 'Bevel', type: 'float', defaultValue: 0.06, min: 0.005, max: 0.3, step: 0.005 },
      { id: 'stagger', label: 'Row Stagger', type: 'float', defaultValue: 0.5, min: 0.0, max: 1.0, step: 0.05 },
    ],
    helperKeys: ['hash'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const cols = ctx.uniformName('columns');
      const rows = ctx.uniformName('rows');
      const mortarWidth = ctx.uniformName('mortarWidth');
      const bevel = ctx.uniformName('bevel');
      const stagger = ctx.uniformName('stagger');
      const scaled = ctx.varName('scaled');
      const row = ctx.varName('row');
      const cell = ctx.varName('cell');
      const local = ctx.varName('local');
      const distEdge = ctx.varName('edge');
      const mask = ctx.varName('mask');
      const mortar = ctx.varName('mortar');
      const cellId = ctx.varName('cellId');
      const code = [
        `vec2 ${scaled} = (${uv}) * vec2(${cols}, ${rows});`,
        `float ${row} = floor(${scaled}.y);`,
        `${scaled}.x += mod(${row}, 2.0) * ${stagger};`,
        `vec2 ${cell} = floor(${scaled});`,
        `vec2 ${local} = fract(${scaled});`,
        `float ${distEdge} = min(min(${local}.x, 1.0 - ${local}.x), min(${local}.y, 1.0 - ${local}.y));`,
        `float ${mask} = smoothstep(${mortarWidth} * 0.5, ${mortarWidth} * 0.5 + max(${bevel}, 0.002), ${distEdge});`,
        `float ${mortar} = 1.0 - smoothstep(${mortarWidth} * 0.45, ${mortarWidth} * 0.65 + 0.002, ${distEdge});`,
        `float ${cellId} = sl_hash21(${cell});`,
      ].join('\n');
      return { code, outputs: { mask, mortar, cellId } };
    },
  },
  {
    type: 'wavePattern',
    label: 'Wave Pattern',
    category: 'noise',
    description: 'Animated sine, concentric ring, diamond, or interference wave field.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'time', label: 'Time', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'value', label: 'Wave', type: 'float' }],
    params: [
      {
        id: 'kind',
        label: 'Wave Type',
        type: 'select',
        defaultValue: 'sine',
        options: [
          { label: 'Directional Sine', value: 'sine' },
          { label: 'Concentric Rings', value: 'rings' },
          { label: 'Diamond', value: 'diamond' },
          { label: 'Interference', value: 'interference' },
        ],
      },
      { id: 'frequency', label: 'Frequency', type: 'float', defaultValue: 8.0, min: 0.5, max: 40.0, step: 0.25 },
      { id: 'amplitude', label: 'Amplitude', type: 'float', defaultValue: 1.0, min: 0.0, max: 2.0, step: 0.05 },
      { id: 'angle', label: 'Angle (deg)', type: 'float', defaultValue: 0.0, min: -180.0, max: 180.0, step: 1.0 },
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 1.0, min: -6.0, max: 6.0, step: 0.1 },
    ],
    helperKeys: ['constants', 'safeMath'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const t = ctx.inputConnected.time ? ctx.inputs.time : 'uTime';
      const kind = String(ctx.params.kind ?? 'sine');
      const freq = ctx.uniformName('frequency');
      const amp = ctx.uniformName('amplitude');
      const angle = ctx.uniformName('angle');
      const speed = ctx.uniformName('speed');
      const p = ctx.varName('p');
      const w = ctx.varName('w');
      const out = ctx.varName('value');
      let body: string;
      if (kind === 'rings') {
        body = `float ${w} = sin(length(${p}) * ${freq} * SL_TAU - ${t} * ${speed});`;
      } else if (kind === 'diamond') {
        body = `float ${w} = sin((abs(${p}.x) + abs(${p}.y)) * ${freq} * SL_TAU - ${t} * ${speed});`;
      } else if (kind === 'interference') {
        body = `float ${w} = 0.5 * (sin(length(${p} - vec2(0.24, 0.0)) * ${freq} * SL_TAU - ${t} * ${speed}) + sin(length(${p} + vec2(0.24, 0.0)) * ${freq} * SL_TAU - ${t} * ${speed} * 1.15));`;
      } else {
        body = `float ${w} = sin(${p}.x * ${freq} * SL_TAU + ${t} * ${speed});`;
      }
      const code = [
        `vec2 ${p} = sl_rot2(${angle} * (SL_PI / 180.0)) * ((${uv}) - vec2(0.5));`,
        body,
        `float ${out} = clamp(0.5 + 0.5 * ${w} * ${amp}, 0.0, 1.0);`,
      ].join('\n');
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'gradient',
    label: 'Gradient',
    category: 'noise',
    description: 'Linear, radial, angular, or diamond scalar gradient.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      {
        id: 'kind',
        label: 'Gradient Type',
        type: 'select',
        defaultValue: 'linear',
        options: [
          { label: 'Linear', value: 'linear' },
          { label: 'Radial', value: 'radial' },
          { label: 'Angular', value: 'angular' },
          { label: 'Diamond', value: 'diamond' },
        ],
      },
      { id: 'angle', label: 'Angle (deg)', type: 'float', defaultValue: 0.0, min: -180.0, max: 180.0, step: 1.0 },
      { id: 'center', label: 'Center', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'scale', label: 'Scale', type: 'float', defaultValue: 1.0, min: 0.1, max: 8.0, step: 0.05 },
      { id: 'invert', label: 'Invert', type: 'boolean', defaultValue: false },
    ],
    helperKeys: ['constants', 'safeMath'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const kind = String(ctx.params.kind ?? 'linear');
      const angle = ctx.uniformName('angle');
      const center = ctx.uniformName('center');
      const scale = ctx.uniformName('scale');
      const invert = ctx.uniformName('invert');
      const p = ctx.varName('p');
      const g = ctx.varName('g');
      const out = ctx.varName('value');
      let body: string;
      if (kind === 'radial') {
        body = `float ${g} = clamp(1.0 - length(${p}) * 2.0 * ${scale}, 0.0, 1.0);`;
      } else if (kind === 'angular') {
        body = `float ${g} = (abs(${p}.x) + abs(${p}.y) > 0.00001) ? fract((atan(${p}.y, ${p}.x) / SL_TAU + 0.5) * ${scale}) : 0.0;`;
      } else if (kind === 'diamond') {
        body = `float ${g} = clamp(1.0 - (abs(${p}.x) + abs(${p}.y)) * 1.6 * ${scale}, 0.0, 1.0);`;
      } else {
        body = `float ${g} = clamp(${p}.x * ${scale} + 0.5, 0.0, 1.0);`;
      }
      const code = [
        `vec2 ${p} = sl_rot2(${angle} * (SL_PI / 180.0)) * ((${uv}) - ${center});`,
        body,
        `float ${out} = (${invert} != 0) ? (${fmtFloat(1.0)} - ${g}) : ${g};`,
      ].join('\n');
      return { code, outputs: { value: out } };
    },
  },
];
