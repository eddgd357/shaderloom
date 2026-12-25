import type { NodeDefinition } from '../types';

export const SDF_NODES: NodeDefinition[] = [
  {
    type: 'sdfCircle',
    label: 'SDF Circle',
    category: 'sdf',
    description: 'Signed distance field for a crisp circle.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [{ id: 'dist', label: 'Distance', type: 'float' }],
    params: [
      { id: 'center', label: 'Center', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'radius', label: 'Radius', type: 'float', defaultValue: 0.28, min: 0.01, max: 1.5, step: 0.01 },
      { id: 'aspectCorrect', label: 'Aspect Correct', type: 'boolean', defaultValue: true },
    ],
    helperKeys: ['sdfShapes'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const center = ctx.uniformName('center');
      const radius = ctx.uniformName('radius');
      const aspectCorrect = ctx.uniformName('aspectCorrect');
      const p = ctx.varName('p');
      const out = ctx.varName('dist');
      const code = [
        `vec2 ${p} = (${uv}) - ${center};`,
        `if (${aspectCorrect} != 0) { ${p}.x *= uResolution.x / max(uResolution.y, 1.0); }`,
        `float ${out} = sl_sdCircle(${p}, ${radius});`,
      ].join('\n');
      return { code, outputs: { dist: out } };
    },
  },
  {
    type: 'sdfBox',
    label: 'SDF Box',
    category: 'sdf',
    description: 'Signed distance field for a rounded rectangle.',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    outputs: [{ id: 'dist', label: 'Distance', type: 'float' }],
    params: [
      { id: 'center', label: 'Center', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'size', label: 'Half Size', type: 'vec2', defaultValue: [0.22, 0.16], min: 0.01, max: 1.5, step: 0.01 },
      { id: 'cornerRadius', label: 'Corner Radius', type: 'float', defaultValue: 0.04, min: 0.0, max: 0.5, step: 0.005 },
      { id: 'aspectCorrect', label: 'Aspect Correct', type: 'boolean', defaultValue: true },
    ],
    helperKeys: ['sdfShapes'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const center = ctx.uniformName('center');
      const size = ctx.uniformName('size');
      const cornerRadius = ctx.uniformName('cornerRadius');
      const aspectCorrect = ctx.uniformName('aspectCorrect');
      const p = ctx.varName('p');
      const out = ctx.varName('dist');
      const code = [
        `vec2 ${p} = (${uv}) - ${center};`,
        `if (${aspectCorrect} != 0) { ${p}.x *= uResolution.x / max(uResolution.y, 1.0); }`,
        `float ${out} = sl_sdBox(${p}, ${size}, min(${cornerRadius}, min(${size}.x, ${size}.y)));`,
      ].join('\n');
      return { code, outputs: { dist: out } };
    },
  },
  {
    type: 'sdfPolygon',
    label: 'SDF Polygon',
    category: 'sdf',
    description: 'Signed distance field for a regular N-sided polygon.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'rotation', label: 'Rotation (rad)', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'dist', label: 'Distance', type: 'float' }],
    params: [
      { id: 'center', label: 'Center', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'radius', label: 'Radius', type: 'float', defaultValue: 0.28, min: 0.01, max: 1.5, step: 0.01 },
      { id: 'sides', label: 'Sides', type: 'int', defaultValue: 6, min: 3, max: 16, step: 1 },
      { id: 'angle', label: 'Angle (deg)', type: 'float', defaultValue: 0.0, min: -180.0, max: 180.0, step: 1.0 },
      { id: 'aspectCorrect', label: 'Aspect Correct', type: 'boolean', defaultValue: true },
    ],
    helperKeys: ['sdfShapes', 'safeMath'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const center = ctx.uniformName('center');
      const radius = ctx.uniformName('radius');
      const sides = ctx.uniformName('sides');
      const angle = ctx.uniformName('angle');
      const aspectCorrect = ctx.uniformName('aspectCorrect');
      const rotExpr = ctx.inputConnected.rotation
        ? `${ctx.inputs.rotation} + ${angle} * (SL_PI / 180.0)`
        : `${angle} * (SL_PI / 180.0)`;
      const p = ctx.varName('p');
      const out = ctx.varName('dist');
      const code = [
        `vec2 ${p} = (${uv}) - ${center};`,
        `if (${aspectCorrect} != 0) { ${p}.x *= uResolution.x / max(uResolution.y, 1.0); }`,
        `${p} = sl_rot2(${rotExpr}) * ${p};`,
        `float ${out} = sl_sdPolygon(${p}, ${radius}, float(${sides}));`,
      ].join('\n');
      return { code, outputs: { dist: out } };
    },
  },
  {
    type: 'sdfStar',
    label: 'SDF Star',
    category: 'sdf',
    description: 'Signed distance field for a customizable N-point geometric star.',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2' },
      { id: 'rotation', label: 'Rotation (rad)', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'dist', label: 'Distance', type: 'float' }],
    params: [
      { id: 'center', label: 'Center', type: 'vec2', defaultValue: [0.5, 0.5], min: -1.0, max: 2.0, step: 0.01 },
      { id: 'radius', label: 'Radius', type: 'float', defaultValue: 0.3, min: 0.01, max: 1.5, step: 0.01 },
      { id: 'points', label: 'Points', type: 'int', defaultValue: 6, min: 3, max: 16, step: 1 },
      { id: 'innerRatio', label: 'Inner Ratio', type: 'float', defaultValue: 0.45, min: 0.05, max: 0.9, step: 0.02 },
      { id: 'angle', label: 'Angle (deg)', type: 'float', defaultValue: 0.0, min: -180.0, max: 180.0, step: 1.0 },
      { id: 'aspectCorrect', label: 'Aspect Correct', type: 'boolean', defaultValue: true },
    ],
    helperKeys: ['sdfShapes', 'safeMath'],
    emitCode: (ctx) => {
      const uv = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const center = ctx.uniformName('center');
      const radius = ctx.uniformName('radius');
      const points = ctx.uniformName('points');
      const innerRatio = ctx.uniformName('innerRatio');
      const angle = ctx.uniformName('angle');
      const aspectCorrect = ctx.uniformName('aspectCorrect');
      const rotExpr = ctx.inputConnected.rotation
        ? `${ctx.inputs.rotation} + ${angle} * (SL_PI / 180.0)`
        : `${angle} * (SL_PI / 180.0)`;
      const p = ctx.varName('p');
      const out = ctx.varName('dist');
      const code = [
        `vec2 ${p} = (${uv}) - ${center};`,
        `if (${aspectCorrect} != 0) { ${p}.x *= uResolution.x / max(uResolution.y, 1.0); }`,
        `${p} = sl_rot2(${rotExpr}) * ${p};`,
        `float ${out} = sl_sdStar(${p}, ${radius}, float(${points}), ${innerRatio});`,
      ].join('\n');
      return { code, outputs: { dist: out } };
    },
  },
  {
    type: 'sdfBoolean',
    label: 'SDF Boolean',
    category: 'sdf',
    description: 'Combines two distance fields with union, subtract, intersect, or smooth blends.',
    inputs: [
      { id: 'a', label: 'Shape A', type: 'float', defaultValue: 0.0 },
      { id: 'b', label: 'Shape B', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [{ id: 'dist', label: 'Distance', type: 'float' }],
    params: [
      {
        id: 'op',
        label: 'Operation',
        type: 'select',
        defaultValue: 'smoothUnion',
        options: [
          { label: 'Union', value: 'union' },
          { label: 'Subtract (A - B)', value: 'subtract' },
          { label: 'Intersect', value: 'intersect' },
          { label: 'Smooth Union', value: 'smoothUnion' },
          { label: 'Smooth Subtract', value: 'smoothSubtract' },
        ],
      },
      { id: 'smoothness', label: 'Smoothness', type: 'float', defaultValue: 0.08, min: 0.001, max: 0.5, step: 0.005 },
    ],
    helperKeys: ['sdfOps'],
    emitCode: (ctx) => {
      const a = ctx.inputs.a;
      const b = ctx.inputs.b;
      const op = String(ctx.params.op ?? 'smoothUnion');
      const out = ctx.varName('dist');
      let expr: string;
      if (op === 'union') {
        expr = `min(${a}, ${b})`;
      } else if (op === 'subtract') {
        expr = `max(${a}, -(${b}))`;
      } else if (op === 'intersect') {
        expr = `max(${a}, ${b})`;
      } else if (op === 'smoothSubtract') {
        const k = ctx.uniformName('smoothness');
        expr = `sl_sdSmoothSubtract(${a}, ${b}, ${k})`;
      } else {
        const k = ctx.uniformName('smoothness');
        expr = `sl_sdSmoothUnion(${a}, ${b}, ${k})`;
      }
      return { code: `float ${out} = ${expr};`, outputs: { dist: out } };
    },
  },
  {
    type: 'sdfRender',
    label: 'SDF Render',
    category: 'sdf',
    description: 'Renders a signed distance field with crisp fill, stroke outline, concentric rings, and glow.',
    inputs: [
      { id: 'dist', label: 'Distance', type: 'float', defaultValue: 1.0 },
      { id: 'fillColor', label: 'Fill Color', type: 'vec3' },
      { id: 'glowColor', label: 'Glow Color', type: 'vec3' },
    ],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'mask', label: 'Mask', type: 'float' },
    ],
    params: [
      { id: 'fill', label: 'Default Fill', type: 'color', defaultValue: [0.16, 0.72, 0.96] },
      { id: 'strokeColor', label: 'Stroke / Glow', type: 'color', defaultValue: [1.0, 0.92, 0.7] },
      { id: 'background', label: 'Background', type: 'color', defaultValue: [0.02, 0.03, 0.08] },
      { id: 'strokeWidth', label: 'Stroke Width', type: 'float', defaultValue: 0.012, min: 0.0, max: 0.1, step: 0.002 },
      { id: 'glowWidth', label: 'Glow Width', type: 'float', defaultValue: 0.09, min: 0.005, max: 0.4, step: 0.005 },
      { id: 'glowIntensity', label: 'Glow Intensity', type: 'float', defaultValue: 0.85, min: 0.0, max: 3.0, step: 0.05 },
      { id: 'softness', label: 'Edge Softness', type: 'float', defaultValue: 0.004, min: 0.001, max: 0.05, step: 0.001 },
      { id: 'repeatRings', label: 'Contour Rings', type: 'float', defaultValue: 0.0, min: 0.0, max: 60.0, step: 1.0 },
    ],
    emitCode: (ctx) => {
      const d = ctx.inputs.dist;
      const fillCol = ctx.inputConnected.fillColor ? ctx.inputs.fillColor : ctx.uniformName('fill');
      const glowCol = ctx.inputConnected.glowColor ? ctx.inputs.glowColor : ctx.uniformName('strokeColor');
      const bg = ctx.uniformName('background');
      const strokeWidth = ctx.uniformName('strokeWidth');
      const glowWidth = ctx.uniformName('glowWidth');
      const glowIntensity = ctx.uniformName('glowIntensity');
      const softness = ctx.uniformName('softness');
      const repeatRings = ctx.uniformName('repeatRings');

      const mask = ctx.varName('mask');
      const stroke = ctx.varName('stroke');
      const glow = ctx.varName('glow');
      const rings = ctx.varName('rings');
      const color = ctx.varName('color');

      const code = [
        `float ${mask} = 1.0 - smoothstep(-${softness}, ${softness}, ${d});`,
        `float ${stroke} = 1.0 - smoothstep(${strokeWidth} * 0.5, ${strokeWidth} * 0.5 + ${softness} * 1.5, abs(${d}));`,
        `float ${glow} = exp(-max(abs(${d}), 0.0) / max(${glowWidth}, 0.001)) * ${glowIntensity};`,
        `float ${rings} = (${repeatRings} > 0.5) ? smoothstep(0.75, 0.96, abs(sin(${d} * ${repeatRings} * 3.14159265))) * 0.32 * exp(-max(abs(${d}), 0.0) * 3.0) : 0.0;`,
        `vec3 ${color} = mix(${bg}, ${fillCol}, ${mask});`,
        `${color} = mix(${color}, ${glowCol}, clamp(${stroke}, 0.0, 1.0));`,
        `${color} += ${glowCol} * (${glow} + ${rings});`,
      ].join('\n');
      return { code, outputs: { color, mask } };
    },
  },
];
