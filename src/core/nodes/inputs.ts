import type { NodeDefinition } from '../types';
import { fmtFloat } from '../compiler/coercion';

export const INPUT_NODES: NodeDefinition[] = [
  {
    type: 'uv',
    label: 'UV Coordinates',
    category: 'inputs',
    description: 'Normalized fragment coordinates in [0, 1] space.',
    inputs: [],
    outputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    params: [],
    emitCode: (ctx) => {
      const out = ctx.varName('uv');
      return {
        code: `vec2 ${out} = vUv;`,
        outputs: { uv: out },
      };
    },
  },
  {
    type: 'time',
    label: 'Time',
    category: 'inputs',
    description: 'Elapsed playback time scaled by speed with an optional phase offset.',
    inputs: [],
    outputs: [{ id: 'time', label: 'Time', type: 'float' }],
    params: [
      { id: 'speed', label: 'Speed', type: 'float', defaultValue: 1.0, min: -4.0, max: 4.0, step: 0.05 },
      { id: 'offset', label: 'Offset', type: 'float', defaultValue: 0.0, min: -10.0, max: 10.0, step: 0.1 },
    ],
    emitCode: (ctx) => {
      const speed = ctx.uniformName('speed');
      const offset = ctx.uniformName('offset');
      const out = ctx.varName('time');
      return {
        code: `float ${out} = uTime * ${speed} + ${offset};`,
        outputs: { time: out },
      };
    },
  },
  {
    type: 'resolution',
    label: 'Resolution',
    category: 'inputs',
    description: 'Active render target dimensions in pixels and its aspect ratio.',
    inputs: [],
    outputs: [
      { id: 'resolution', label: 'Size', type: 'vec2' },
      { id: 'aspect', label: 'Aspect', type: 'float' },
    ],
    params: [],
    emitCode: (ctx) => {
      const res = ctx.varName('resolution');
      const aspect = ctx.varName('aspect');
      return {
        code: `vec2 ${res} = max(uResolution, vec2(1.0));\nfloat ${aspect} = ${res}.x / ${res}.y;`,
        outputs: { resolution: res, aspect },
      };
    },
  },
  {
    type: 'mouse',
    label: 'Mouse Pointer',
    category: 'inputs',
    description: 'Normalized pointer position in [0, 1] viewport space.',
    inputs: [],
    outputs: [{ id: 'mouse', label: 'Mouse', type: 'vec2' }],
    params: [],
    emitCode: (ctx) => {
      const out = ctx.varName('mouse');
      return {
        code: `vec2 ${out} = uMouse;`,
        outputs: { mouse: out },
      };
    },
  },
  {
    type: 'polarCoords',
    label: 'Polar Coordinates',
    category: 'inputs',
    description: 'Converts Cartesian UVs into radial distance and normalized angle.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'polar', label: 'Polar', type: 'vec2' },
      { id: 'radius', label: 'Radius', type: 'float' },
      { id: 'angle', label: 'Angle', type: 'float' },
    ],
    params: [
      { id: 'center', label: 'Center', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'aspectCorrect', label: 'Aspect Correct', type: 'boolean', defaultValue: true },
    ],
    helperKeys: ['constants'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const center = ctx.uniformName('center');
      const aspectCorrect = ctx.uniformName('aspectCorrect');
      const delta = ctx.varName('delta');
      const radius = ctx.varName('radius');
      const angle = ctx.varName('angle');
      const polar = ctx.varName('polar');
      const code = [
        `vec2 ${delta} = (${uv}) - ${center};`,
        `if (${aspectCorrect} != 0) { ${delta}.x *= uResolution.x / max(uResolution.y, 1.0); }`,
        `float ${radius} = length(${delta});`,
        `float ${angle} = (abs(${delta}.x) + abs(${delta}.y) > 0.00001) ? (atan(${delta}.y, ${delta}.x) / SL_TAU + 0.5) : 0.0;`,
        `vec2 ${polar} = vec2(${radius}, ${angle});`,
      ].join('\n');
      return {
        code,
        outputs: { polar, radius, angle },
      };
    },
  },
  {
    type: 'tileUv',
    label: 'Tile UV',
    category: 'inputs',
    description: 'Repeats UV coordinates into a grid and outputs the cell index.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'uv', label: 'Tiled UV', type: 'vec2' },
      { id: 'cell', label: 'Cell ID', type: 'vec2' },
    ],
    params: [
      { id: 'repeatX', label: 'Repeat X', type: 'float', defaultValue: 3.0, min: 0.25, max: 32.0, step: 0.25 },
      { id: 'repeatY', label: 'Repeat Y', type: 'float', defaultValue: 3.0, min: 0.25, max: 32.0, step: 0.25 },
      { id: 'offsetX', label: 'Offset X', type: 'float', defaultValue: 0.0, min: -4.0, max: 4.0, step: 0.05 },
      { id: 'offsetY', label: 'Offset Y', type: 'float', defaultValue: 0.0, min: -4.0, max: 4.0, step: 0.05 },
    ],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const rx = ctx.uniformName('repeatX');
      const ry = ctx.uniformName('repeatY');
      const ox = ctx.uniformName('offsetX');
      const oy = ctx.uniformName('offsetY');
      const scaled = ctx.varName('scaled');
      const outUv = ctx.varName('uv');
      const cell = ctx.varName('cell');
      const code = [
        `vec2 ${scaled} = (${uv}) * vec2(${rx}, ${ry}) + vec2(${ox}, ${oy});`,
        `vec2 ${outUv} = fract(${scaled});`,
        `vec2 ${cell} = floor(${scaled});`,
      ].join('\n');
      return {
        code,
        outputs: { uv: outUv, cell },
      };
    },
  },
  {
    type: 'transformUv',
    label: 'Transform UV',
    category: 'inputs',
    description: 'Translates, rotates, and scales UV coordinates around a pivot.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'angle', label: 'Angle (rad)', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    params: [
      { id: 'pivot', label: 'Pivot', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'scale', label: 'Scale', type: 'vec2', defaultValue: [1.0, 1.0], min: 0.1, max: 16.0, step: 0.05 },
      { id: 'rotation', label: 'Rotation (deg)', type: 'float', defaultValue: 0.0, min: -360.0, max: 360.0, step: 1.0 },
      { id: 'translate', label: 'Translate', type: 'vec2', defaultValue: [0.0, 0.0], min: -4.0, max: 4.0, step: 0.01 },
    ],
    helperKeys: ['constants', 'safeMath'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const pivot = ctx.uniformName('pivot');
      const scale = ctx.uniformName('scale');
      const rotation = ctx.uniformName('rotation');
      const translate = ctx.uniformName('translate');
      const angleExpr = ctx.inputConnected.angle
        ? `${ctx.inputs.angle} + ${rotation} * (SL_PI / 180.0)`
        : `${rotation} * (SL_PI / 180.0)`;
      const out = ctx.varName('uv');
      const code = [
        `vec2 ${out} = (${uv}) - ${pivot};`,
        `${out} = sl_rot2(${angleExpr}) * ${out};`,
        `${out} = ${out} * ${scale} + ${pivot} + ${translate};`,
      ].join('\n');
      return {
        code,
        outputs: { uv: out },
      };
    },
  },
  {
    type: 'constFloat',
    label: 'Constant Float',
    category: 'inputs',
    description: 'Emits a tweakable scalar floating-point value.',
    inputs: [],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    params: [
      { id: 'value', label: 'Value', type: 'float', defaultValue: 0.5, min: -10.0, max: 10.0, step: 0.01 },
    ],
    emitCode: (ctx) => {
      const uVal = ctx.uniformName('value');
      const out = ctx.varName('value');
      return {
        code: `float ${out} = ${uVal};`,
        outputs: { value: out },
      };
    },
  },
  {
    type: 'constColor',
    label: 'Constant Color',
    category: 'inputs',
    description: 'Emits an RGB color uniform.',
    inputs: [],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'color', label: 'Color', type: 'color', defaultValue: [0.35, 0.72, 1.0] },
    ],
    emitCode: (ctx) => {
      const uCol = ctx.uniformName('color');
      const out = ctx.varName('color');
      return {
        code: `vec3 ${out} = ${uCol};`,
        outputs: { color: out },
      };
    },
  },
  {
    type: 'imageTexture',
    label: 'Image Texture',
    category: 'inputs',
    description: 'Samples an uploaded image or texture asset with custom UV coordinates.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'alpha', label: 'Alpha', type: 'float' },
    ],
    params: [
      { id: 'image', label: 'Image', type: 'image', defaultValue: '' },
      {
        id: 'wrap',
        label: 'Wrap Mode',
        type: 'select',
        defaultValue: 'repeat',
        options: [
          { label: 'Repeat', value: 'repeat' },
          { label: 'Clamp', value: 'clamp' },
        ],
      },
      { id: 'flipY', label: 'Flip Y', type: 'boolean', defaultValue: false },
    ],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const sampler = ctx.uniformName('image');
      const flipY = ctx.uniformName('flipY');
      const wrapMode = String(ctx.params.wrap ?? 'repeat');
      const coord = ctx.varName('coord');
      const texel = ctx.varName('texel');
      const color = ctx.varName('color');
      const alpha = ctx.varName('alpha');
      const wrapLine =
        wrapMode === 'clamp'
          ? `vec2 ${coord} = clamp(${uv}, vec2(0.0), vec2(1.0));`
          : `vec2 ${coord} = fract(${uv});`;
      const code = [
        wrapLine,
        `if (${flipY} != 0) { ${coord}.y = ${fmtFloat(1.0)} - ${coord}.y; }`,
        `vec4 ${texel} = texture(${sampler}, ${coord});`,
        `vec3 ${color} = ${texel}.rgb;`,
        `float ${alpha} = ${texel}.a;`,
      ].join('\n');
      return {
        code,
        outputs: { color, alpha },
      };
    },
  },
];
