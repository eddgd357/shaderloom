import type { ColorRampStop, NodeDefinition } from '../types';
import { fmtFloat, fmtVec3 } from '../compiler/coercion';

const DEFAULT_RAMP_STOPS: ColorRampStop[] = [
  { position: 0.0, color: [0.04, 0.07, 0.18] },
  { position: 0.5, color: [0.14, 0.62, 0.88] },
  { position: 1.0, color: [0.95, 0.98, 1.0] },
];

const BLEND_MODE_INDEX: Record<string, number> = {
  normal: 0,
  add: 1,
  multiply: 2,
  screen: 3,
  overlay: 4,
  softLight: 5,
  difference: 6,
};

function sanitizeStops(raw: unknown): ColorRampStop[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_RAMP_STOPS;
  }
  const parsed: ColorRampStop[] = [];
  for (const item of raw) {
    if (
      typeof item === 'object' &&
      item !== null &&
      typeof (item as ColorRampStop).position === 'number' &&
      Array.isArray((item as ColorRampStop).color)
    ) {
      const s = item as ColorRampStop;
      parsed.push({
        position: Math.max(0.0, Math.min(1.0, Number.isFinite(s.position) ? s.position : 0.0)),
        color: [
          Math.max(0.0, Math.min(1.0, Number.isFinite(s.color[0]) ? s.color[0] : 0.0)),
          Math.max(0.0, Math.min(1.0, Number.isFinite(s.color[1]) ? s.color[1] : 0.0)),
          Math.max(0.0, Math.min(1.0, Number.isFinite(s.color[2]) ? s.color[2] : 0.0)),
        ],
      });
    }
  }
  if (parsed.length === 0) {
    return DEFAULT_RAMP_STOPS;
  }
  parsed.sort((a, b) => a.position - b.position);
  return parsed.slice(0, 8);
}

export const COLOR_NODES: NodeDefinition[] = [
  {
    type: 'colorRamp',
    label: 'Color Ramp',
    category: 'color',
    description: 'Maps a scalar gradient through up to 8 sorted color stops.',
    inputs: [{ id: 't', label: 'Factor', type: 'float', defaultValue: 0.5 }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'stops', label: 'Stops', type: 'colorRamp', defaultValue: DEFAULT_RAMP_STOPS },
      {
        id: 'interpolation',
        label: 'Interpolation',
        type: 'select',
        defaultValue: 'linear',
        options: [
          { label: 'Linear', value: 'linear' },
          { label: 'Smooth', value: 'smooth' },
        ],
      },
    ],
    emitCode: (ctx) => {
      const stops = sanitizeStops(ctx.params.stops);
      const smooth = String(ctx.params.interpolation ?? 'linear') === 'smooth';
      const tVar = ctx.varName('t');
      const segVar = ctx.varName('seg');
      const out = ctx.varName('color');
      const lines: string[] = [`float ${tVar} = clamp(${ctx.inputs.t}, 0.0, 1.0);`];

      if (stops.length === 1) {
        lines.push(
          `vec3 ${out} = ${fmtVec3(stops[0].color[0], stops[0].color[1], stops[0].color[2])};`
        );
      } else {
        lines.push(
          `vec3 ${out} = ${fmtVec3(stops[0].color[0], stops[0].color[1], stops[0].color[2])};`
        );
        lines.push(`float ${segVar} = 0.0;`);
        for (let i = 0; i < stops.length - 1; i++) {
          const a = stops[i];
          const b = stops[i + 1];
          const ca = fmtVec3(a.color[0], a.color[1], a.color[2]);
          const cb = fmtVec3(b.color[0], b.color[1], b.color[2]);
          const p0 = fmtFloat(a.position);
          const p1 = fmtFloat(b.position);
          const span = Math.max(b.position - a.position, 0.0001);
          const invSpan = fmtFloat(1.0 / span);
          const cond =
            i === 0
              ? `if (${tVar} >= ${p0} && ${tVar} <= ${p1})`
              : `else if (${tVar} > ${p0} && ${tVar} <= ${p1})`;
          lines.push(cond + ' {');
          lines.push(`  ${segVar} = clamp((${tVar} - ${p0}) * ${invSpan}, 0.0, 1.0);`);
          if (smooth) {
            lines.push(`  ${segVar} = ${segVar} * ${segVar} * (3.0 - 2.0 * ${segVar});`);
          }
          lines.push(`  ${out} = mix(${ca}, ${cb}, ${segVar});`);
          lines.push('}');
        }
        const last = stops[stops.length - 1];
        lines.push(
          `if (${tVar} > ${fmtFloat(last.position)}) { ${out} = ${fmtVec3(last.color[0], last.color[1], last.color[2])}; }`
        );
      }

      return { code: lines.join('\n'), outputs: { color: out } };
    },
  },
  {
    type: 'cosinePalette',
    label: 'Cosine Palette',
    category: 'color',
    description: 'Procedural spectral palette using Inigo Quilez cosine color cycling.',
    inputs: [{ id: 't', label: 'Phase', type: 'float', defaultValue: 0.5 }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'bias', label: 'Bias (A)', type: 'color', defaultValue: [0.5, 0.5, 0.5] },
      { id: 'amplitude', label: 'Amplitude (B)', type: 'color', defaultValue: [0.5, 0.5, 0.5] },
      { id: 'frequency', label: 'Frequency (C)', type: 'vec3', defaultValue: [1.0, 1.0, 1.0], min: 0.0, max: 4.0, step: 0.05 },
      { id: 'phase', label: 'Phase (D)', type: 'vec3', defaultValue: [0.0, 0.33, 0.67], min: 0.0, max: 1.0, step: 0.01 },
      { id: 'scale', label: 'Input Scale', type: 'float', defaultValue: 1.0, min: -4.0, max: 4.0, step: 0.05 },
      { id: 'offset', label: 'Input Offset', type: 'float', defaultValue: 0.0, min: -2.0, max: 2.0, step: 0.02 },
    ],
    helperKeys: ['cosinePalette'],
    emitCode: (ctx) => {
      const a = ctx.uniformName('bias');
      const b = ctx.uniformName('amplitude');
      const c = ctx.uniformName('frequency');
      const d = ctx.uniformName('phase');
      const scale = ctx.uniformName('scale');
      const offset = ctx.uniformName('offset');
      const out = ctx.varName('color');
      const code = `vec3 ${out} = sl_cosinePalette((${ctx.inputs.t}) * ${scale} + ${offset}, ${a}, ${b}, ${c}, ${d});`;
      return { code, outputs: { color: out } };
    },
  },
  {
    type: 'hsvAdjust',
    label: 'HSV Adjust',
    category: 'color',
    description: 'Shifts hue and scales saturation and brightness in HSV space.',
    inputs: [{ id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.5, 0.5, 0.5] }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'hueShift', label: 'Hue Shift', type: 'float', defaultValue: 0.0, min: -1.0, max: 1.0, step: 0.01 },
      { id: 'saturation', label: 'Saturation', type: 'float', defaultValue: 1.0, min: 0.0, max: 2.5, step: 0.02 },
      { id: 'value', label: 'Brightness', type: 'float', defaultValue: 1.0, min: 0.0, max: 2.5, step: 0.02 },
    ],
    helperKeys: ['hsv'],
    emitCode: (ctx) => {
      const hue = ctx.uniformName('hueShift');
      const sat = ctx.uniformName('saturation');
      const val = ctx.uniformName('value');
      const hsv = ctx.varName('hsv');
      const out = ctx.varName('color');
      const code = [
        `vec3 ${hsv} = sl_rgb2hsv(max(${ctx.inputs.color}, vec3(0.0)));`,
        `${hsv}.x = fract(${hsv}.x + ${hue});`,
        `${hsv}.y = clamp(${hsv}.y * ${sat}, 0.0, 1.0);`,
        `${hsv}.z = max(${hsv}.z * ${val}, 0.0);`,
        `vec3 ${out} = sl_hsv2rgb(${hsv});`,
      ].join('\n');
      return { code, outputs: { color: out } };
    },
  },
  {
    type: 'blendMode',
    label: 'Blend Mode',
    category: 'color',
    description: 'Composites two color layers with standard studio blend equations.',
    inputs: [
      { id: 'base', label: 'Base', type: 'vec3', defaultValue: [0.0, 0.0, 0.0] },
      { id: 'top', label: 'Top', type: 'vec3', defaultValue: [1.0, 1.0, 1.0] },
      { id: 'opacity', label: 'Opacity', type: 'float', defaultValue: 1.0 },
    ],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      {
        id: 'mode',
        label: 'Mode',
        type: 'select',
        defaultValue: 'screen',
        options: [
          { label: 'Normal', value: 'normal' },
          { label: 'Add', value: 'add' },
          { label: 'Multiply', value: 'multiply' },
          { label: 'Screen', value: 'screen' },
          { label: 'Overlay', value: 'overlay' },
          { label: 'Soft Light', value: 'softLight' },
          { label: 'Difference', value: 'difference' },
        ],
      },
      { id: 'opacity', label: 'Default Opacity', type: 'float', defaultValue: 1.0, min: 0.0, max: 1.0, step: 0.01 },
    ],
    helperKeys: ['blendModes'],
    emitCode: (ctx) => {
      const modeName = String(ctx.params.mode ?? 'screen');
      const modeIdx = BLEND_MODE_INDEX[modeName] ?? 3;
      const opacityExpr = ctx.inputConnected.opacity
        ? ctx.inputs.opacity
        : ctx.uniformName('opacity');
      const out = ctx.varName('color');
      const code = `vec3 ${out} = sl_blendMode(${ctx.inputs.base}, ${ctx.inputs.top}, ${opacityExpr}, ${modeIdx});`;
      return { code, outputs: { color: out } };
    },
  },
  {
    type: 'posterize',
    label: 'Posterize',
    category: 'color',
    description: 'Quantizes continuous color tones into crisp graphic bands.',
    inputs: [{ id: 'color', label: 'Color', type: 'vec3', defaultValue: [0.5, 0.5, 0.5] }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    params: [
      { id: 'levels', label: 'Levels', type: 'float', defaultValue: 5.0, min: 2.0, max: 24.0, step: 1.0 },
      { id: 'gamma', label: 'Gamma', type: 'float', defaultValue: 1.0, min: 0.3, max: 2.8, step: 0.05 },
    ],
    emitCode: (ctx) => {
      const levels = ctx.uniformName('levels');
      const gamma = ctx.uniformName('gamma');
      const c = ctx.varName('c');
      const out = ctx.varName('color');
      const code = [
        `vec3 ${c} = pow(max(${ctx.inputs.color}, vec3(0.0)), vec3(max(${gamma}, 0.05)));`,
        `float ${out}_lv = max(floor(${levels} + 0.5), 2.0);`,
        `vec3 ${out} = floor(${c} * ${out}_lv) / (${out}_lv - 1.0);`,
        `${out} = pow(clamp(${out}, 0.0, 1.0), vec3(1.0 / max(${gamma}, 0.05)));`,
      ].join('\n');
      return { code, outputs: { color: out } };
    },
  },
];
