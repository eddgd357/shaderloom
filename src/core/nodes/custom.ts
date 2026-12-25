import type { NodeDefinition } from '../types';

export const CUSTOM_NODES: NodeDefinition[] = [
  {
    type: 'customGlsl',
    label: 'Custom GLSL',
    category: 'math',
    description:
      'Evaluates a custom inline GLSL vec3 expression with scoped inputs a (vec3), b (float), uv (vec2), and uTime.',
    inputs: [
      { id: 'a', label: 'A (vec3)', type: 'vec3', defaultValue: [0.2, 0.7, 1.0] },
      { id: 'b', label: 'B (float)', type: 'float', defaultValue: 0.5 },
      { id: 'uv', label: 'UV', type: 'vec2' },
    ],
    outputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'value', label: 'Value', type: 'float' },
    ],
    params: [
      {
        id: 'expression',
        label: 'GLSL Expression',
        type: 'code',
        defaultValue: 'vec3(sin(uv.x * 12.0 + uTime) * 0.5 + 0.5, a.g * 0.8 + 0.2, b)',
        placeholder: 'vec3(uv, 0.5 + 0.5 * sin(uTime))',
        description:
          'Inline GLSL vec3 expression. Available variables: uv (vec2), a (vec3), b (float), uTime (float), uResolution (vec2).',
      },
    ],
    emitCode: (ctx) => {
      const uvInput = ctx.inputConnected.uv ? ctx.inputs.uv : 'vUv';
      const aInput = ctx.inputs.a;
      const bInput = ctx.inputs.b;
      const rawExpr = typeof ctx.params.expression === 'string' ? ctx.params.expression : '';
      const trimmed = rawExpr.trim().replace(/;+\s*$/, '').trim();
      const safeExpr = trimmed.length > 0 ? trimmed : 'vec3(0.0)';

      const color = ctx.varName('color');
      const value = ctx.varName('value');
      const code = [
        `vec3 ${color};`,
        `{`,
        `  vec2 uv = ${uvInput};`,
        `  vec3 a = ${aInput};`,
        `  float b = ${bInput};`,
        `  ${color} = (${safeExpr});`,
        `}`,
        `float ${value} = dot(${color}, vec3(0.2126, 0.7152, 0.0722));`,
      ].join('\n');

      return { code, outputs: { color, value } };
    },
  },
];
