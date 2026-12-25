import type { NodeDefinition } from '../types';

export const MATH_NODES: NodeDefinition[] = [
  {
    type: 'mathOp',
    label: 'Math Op',
    category: 'math',
    description: 'Scalar arithmetic and shaping operator with safe division, power, and root guards.',
    inputs: [
      { id: 'a', label: 'A', type: 'float', defaultValue: 0.0 },
      { id: 'b', label: 'B', type: 'float', defaultValue: 1.0 },
    ],
    outputs: [{ id: 'value', label: 'Result', type: 'float' }],
    params: [
      {
        id: 'op',
        label: 'Operator',
        type: 'select',
        defaultValue: 'add',
        options: [
          { label: 'Add (A + B)', value: 'add' },
          { label: 'Subtract (A - B)', value: 'sub' },
          { label: 'Multiply (A * B)', value: 'mul' },
          { label: 'Divide (A / B)', value: 'div' },
          { label: 'Power (A ^ B)', value: 'pow' },
          { label: 'Min', value: 'min' },
          { label: 'Max', value: 'max' },
          { label: 'Modulo', value: 'mod' },
          { label: 'Abs (A)', value: 'abs' },
          { label: 'Floor (A)', value: 'floor' },
          { label: 'Fract (A)', value: 'fract' },
          { label: 'Step (edge=B, x=A)', value: 'step' },
          { label: 'Sqrt (A)', value: 'sqrt' },
        ],
      },
    ],
    emitCode: (ctx) => {
      const a = ctx.inputs.a;
      const b = ctx.inputs.b;
      const op = String(ctx.params.op ?? 'add');
      const out = ctx.varName('value');
      let expr: string;
      switch (op) {
        case 'sub':
          expr = `(${a}) - (${b})`;
          break;
        case 'mul':
          expr = `(${a}) * (${b})`;
          break;
        case 'div':
          expr = `(${a}) / (abs(${b}) < 0.0001 ? (${b} < 0.0 ? -0.0001 : 0.0001) : (${b}))`;
          break;
        case 'pow':
          expr = `pow(max(${a}, 0.0), ${b})`;
          break;
        case 'min':
          expr = `min(${a}, ${b})`;
          break;
        case 'max':
          expr = `max(${a}, ${b})`;
          break;
        case 'mod':
          expr = `mod(${a}, max(abs(${b}), 0.0001))`;
          break;
        case 'abs':
          expr = `abs(${a})`;
          break;
        case 'floor':
          expr = `floor(${a})`;
          break;
        case 'fract':
          expr = `fract(${a})`;
          break;
        case 'step':
          expr = `step(${b}, ${a})`;
          break;
        case 'sqrt':
          expr = `sqrt(max(${a}, 0.0))`;
          break;
        case 'add':
        default:
          expr = `(${a}) + (${b})`;
          break;
      }
      return { code: `float ${out} = ${expr};`, outputs: { value: out } };
    },
  },
  {
    type: 'mixLerp',
    label: 'Mix / Lerp',
    category: 'math',
    description: 'Linearly interpolates between two scalar or color inputs.',
    inputs: [
      { id: 'a', label: 'A', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] },
      { id: 'b', label: 'B', type: 'vec3', defaultValue: [1.0, 1.0, 1.0] },
      { id: 't', label: 'Factor', type: 'float', defaultValue: 0.5 },
    ],
    outputs: [{ id: 'value', label: 'Mixed', type: 'vec3' }],
    params: [
      { id: 'factor', label: 'Default Factor', type: 'float', defaultValue: 0.5, min: 0.0, max: 1.0, step: 0.01 },
    ],
    emitCode: (ctx) => {
      const a = ctx.inputs.a;
      const b = ctx.inputs.b;
      const t = ctx.inputConnected.t ? `clamp(${ctx.inputs.t}, 0.0, 1.0)` : `clamp(${ctx.uniformName('factor')}, 0.0, 1.0)`;
      const out = ctx.varName('value');
      return {
        code: `vec3 ${out} = mix(${a}, ${b}, ${t});`,
        outputs: { value: out },
      };
    },
  },
  {
    type: 'smoothstepNode',
    label: 'Smoothstep',
    category: 'math',
    description: 'Hermite interpolation between two threshold edges.',
    inputs: [{ id: 'x', label: 'Value', type: 'float', defaultValue: 0.5 }],
    outputs: [{ id: 'value', label: 'Result', type: 'float' }],
    params: [
      { id: 'edge0', label: 'Edge 0', type: 'float', defaultValue: 0.2, min: -4.0, max: 4.0, step: 0.01 },
      { id: 'edge1', label: 'Edge 1', type: 'float', defaultValue: 0.8, min: -4.0, max: 4.0, step: 0.01 },
    ],
    emitCode: (ctx) => {
      const x = ctx.inputs.x;
      const e0 = ctx.uniformName('edge0');
      const e1 = ctx.uniformName('edge1');
      const out = ctx.varName('value');
      const code = `float ${out} = (${e0} < ${e1}) ? smoothstep(${e0}, ${e1}, ${x}) : ((${e0} > ${e1}) ? (1.0 - smoothstep(${e1}, ${e0}, ${x})) : step(${e0}, ${x}));`;
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'remap',
    label: 'Remap Range',
    category: 'math',
    description: 'Remaps a scalar from an input range to a target output range.',
    inputs: [{ id: 'x', label: 'Value', type: 'float', defaultValue: 0.5 }],
    outputs: [{ id: 'value', label: 'Result', type: 'float' }],
    params: [
      { id: 'inMin', label: 'In Min', type: 'float', defaultValue: 0.0, min: -10.0, max: 10.0, step: 0.05 },
      { id: 'inMax', label: 'In Max', type: 'float', defaultValue: 1.0, min: -10.0, max: 10.0, step: 0.05 },
      { id: 'outMin', label: 'Out Min', type: 'float', defaultValue: 0.0, min: -10.0, max: 10.0, step: 0.05 },
      { id: 'outMax', label: 'Out Max', type: 'float', defaultValue: 1.0, min: -10.0, max: 10.0, step: 0.05 },
      { id: 'clampResult', label: 'Clamp Output', type: 'boolean', defaultValue: true },
    ],
    emitCode: (ctx) => {
      const x = ctx.inputs.x;
      const inMin = ctx.uniformName('inMin');
      const inMax = ctx.uniformName('inMax');
      const outMin = ctx.uniformName('outMin');
      const outMax = ctx.uniformName('outMax');
      const clampResult = ctx.uniformName('clampResult');
      const t = ctx.varName('t');
      const lo = ctx.varName('lo');
      const hi = ctx.varName('hi');
      const out = ctx.varName('value');
      const code = [
        `float ${t} = ((${x}) - ${inMin}) / (abs(${inMax} - ${inMin}) < 0.0001 ? 0.0001 : (${inMax} - ${inMin}));`,
        `float ${out} = mix(${outMin}, ${outMax}, ${t});`,
        `float ${lo} = min(${outMin}, ${outMax});`,
        `float ${hi} = max(${outMin}, ${outMax});`,
        `if (${clampResult} != 0) { ${out} = clamp(${out}, ${lo}, ${hi}); }`,
      ].join('\n');
      return { code, outputs: { value: out } };
    },
  },
  {
    type: 'trigOp',
    label: 'Trigonometry',
    category: 'math',
    description: 'Applies sine, cosine, tangent, or safe two-argument arctangent.',
    inputs: [
      { id: 'x', label: 'X', type: 'float', defaultValue: 0.0 },
      { id: 'y', label: 'Y', type: 'float', defaultValue: 1.0 },
    ],
    outputs: [{ id: 'value', label: 'Result', type: 'float' }],
    params: [
      {
        id: 'op',
        label: 'Function',
        type: 'select',
        defaultValue: 'sin',
        options: [
          { label: 'sin', value: 'sin' },
          { label: 'cos', value: 'cos' },
          { label: 'tan', value: 'tan' },
          { label: 'atan2 (y, x)', value: 'atan2' },
        ],
      },
      { id: 'frequency', label: 'Frequency', type: 'float', defaultValue: 1.0, min: -16.0, max: 16.0, step: 0.1 },
      { id: 'phase', label: 'Phase', type: 'float', defaultValue: 0.0, min: -6.28, max: 6.28, step: 0.05 },
    ],
    emitCode: (ctx) => {
      const x = ctx.inputs.x;
      const y = ctx.inputs.y;
      const freq = ctx.uniformName('frequency');
      const phase = ctx.uniformName('phase');
      const op = String(ctx.params.op ?? 'sin');
      const out = ctx.varName('value');
      let expr: string;
      if (op === 'cos') {
        expr = `cos((${x}) * ${freq} + ${phase})`;
      } else if (op === 'tan') {
        expr = `clamp(tan((${x}) * ${freq} + ${phase}), -10.0, 10.0)`;
      } else if (op === 'atan2') {
        expr = `(abs(${x}) + abs(${y}) > 0.00001) ? atan(${y}, ${x}) : 0.0`;
      } else {
        expr = `sin((${x}) * ${freq} + ${phase})`;
      }
      return { code: `float ${out} = ${expr};`, outputs: { value: out } };
    },
  },
  {
    type: 'vecCombine',
    label: 'Vector Combine',
    category: 'math',
    description: 'Packs scalar X, Y, Z channels into a vec2 and vec3.',
    inputs: [
      { id: 'x', label: 'X', type: 'float', defaultValue: 0.0 },
      { id: 'y', label: 'Y', type: 'float', defaultValue: 0.0 },
      { id: 'z', label: 'Z', type: 'float', defaultValue: 0.0 },
    ],
    outputs: [
      { id: 'vec2', label: 'Vec2', type: 'vec2' },
      { id: 'vec3', label: 'Vec3', type: 'vec3' },
    ],
    params: [],
    emitCode: (ctx) => {
      const v2 = ctx.varName('vec2');
      const v3 = ctx.varName('vec3');
      const code = [
        `vec2 ${v2} = vec2(${ctx.inputs.x}, ${ctx.inputs.y});`,
        `vec3 ${v3} = vec3(${ctx.inputs.x}, ${ctx.inputs.y}, ${ctx.inputs.z});`,
      ].join('\n');
      return { code, outputs: { vec2: v2, vec3: v3 } };
    },
  },
  {
    type: 'vecSplit',
    label: 'Vector Split',
    category: 'math',
    description: 'Unpacks a vector into individual scalar X, Y, Z components.',
    inputs: [{ id: 'v', label: 'Vector', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] }],
    outputs: [
      { id: 'x', label: 'X', type: 'float' },
      { id: 'y', label: 'Y', type: 'float' },
      { id: 'z', label: 'Z', type: 'float' },
    ],
    params: [],
    emitCode: (ctx) => {
      const x = ctx.varName('x');
      const y = ctx.varName('y');
      const z = ctx.varName('z');
      const src = ctx.inputs.v;
      const code = [
        `float ${x} = (${src}).x;`,
        `float ${y} = (${src}).y;`,
        `float ${z} = (${src}).z;`,
      ].join('\n');
      return { code, outputs: { x, y, z } };
    },
  },
  {
    type: 'clampNode',
    label: 'Clamp',
    category: 'math',
    description: 'Constrains a scalar value between safe lower and upper bounds.',
    inputs: [{ id: 'x', label: 'Value', type: 'float', defaultValue: 0.5 }],
    outputs: [{ id: 'value', label: 'Clamped', type: 'float' }],
    params: [
      { id: 'min', label: 'Min', type: 'float', defaultValue: 0.0, min: -10.0, max: 10.0, step: 0.05 },
      { id: 'max', label: 'Max', type: 'float', defaultValue: 1.0, min: -10.0, max: 10.0, step: 0.05 },
    ],
    emitCode: (ctx) => {
      const minVal = ctx.uniformName('min');
      const maxVal = ctx.uniformName('max');
      const out = ctx.varName('value');
      return {
        code: `float ${out} = clamp(${ctx.inputs.x}, min(${minVal}, ${maxVal}), max(${minVal}, ${maxVal}));`,
        outputs: { value: out },
      };
    },
  },
];
