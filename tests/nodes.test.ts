import { describe, expect, it } from 'vitest';
import { compileGraph, compileNodePreview } from '@/core/compiler/glslCompiler';
import { GLSL_LIB } from '@/core/nodes/glslLib';
import {
  NODE_REGISTRY,
  createDefaultNode,
  getNodeDefinition,
  listNodesByCategory,
} from '@/core/nodes/registry';
import { CATEGORY_META, type PortType, type ShaderGraph } from '@/core/types';

const VALID_PORT_TYPES = new Set<PortType>([
  'float',
  'vec2',
  'vec3',
  'vec4',
  'sampler2D',
]);
const VALID_PARAM_TYPES = new Set([
  'float',
  'int',
  'vec2',
  'vec3',
  'color',
  'select',
  'boolean',
  'colorRamp',
  'image',
  'code',
]);
const EXPECTED_CATEGORIES = [
  'inputs',
  'noise',
  'sdf',
  'raymarch',
  'math',
  'color',
  'audio',
  'effects',
  'output',
];
const VALID_CATEGORIES = new Set(Object.keys(CATEGORY_META));

function hasBalancedDelimiters(source: string, open: string, close: string): boolean {
  const clean = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  let depth = 0;
  for (const ch of clean) {
    if (ch === open) depth += 1;
    if (ch === close) {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function compileSingleNode(
  type: string,
  params: Record<string, unknown> = {},
  target: 'webgl2' | 'shadertoy' = 'webgl2'
) {
  if (type === 'mainOutput') {
    const out = createDefaultNode('mainOutput', { x: 0, y: 0 }, 'out');
    out.params = { ...out.params, ...params };
    const graph: ShaderGraph = {
      version: 1,
      id: `single-${type}`,
      name: `Single ${type}`,
      nodes: [out],
      edges: [],
    };
    return compileGraph(graph, target);
  }

  const def = getNodeDefinition(type);
  if (!def) {
    throw new Error(`Missing definition for ${type}`);
  }
  const node = createDefaultNode(type, { x: 0, y: 0 }, 'subject');
  node.params = { ...node.params, ...params };
  const out = createDefaultNode('mainOutput', { x: 280, y: 0 }, 'out');
  const firstOut = def.outputs[0];
  const edges = firstOut
    ? [
        {
          id: 'e_out',
          source: 'subject',
          sourcePort: firstOut.id,
          target: 'out',
          targetPort: 'color',
        },
      ]
    : [];

  const graph: ShaderGraph = {
    version: 1,
    id: `single-${type}`,
    name: `Single ${type}`,
    nodes: [node, out],
    edges,
  };
  return compileGraph(graph, target);
}

describe('NODE_REGISTRY integrity', () => {
  const allDefs = Object.values(NODE_REGISTRY);

  it('registers all 57 unique nodes across 9 categories matching listNodesByCategory()', () => {
    const listed = listNodesByCategory();
    expect(allDefs).toHaveLength(57);
    expect(listed).toHaveLength(57);
    expect(Object.keys(CATEGORY_META).sort()).toEqual([...EXPECTED_CATEGORIES].sort());
    expect(Object.keys(CATEGORY_META)).toHaveLength(9);
    const seen = new Set<string>();
    const seenCategories = new Set<string>();
    for (const def of listed) {
      expect(seen.has(def.type), `duplicate type ${def.type}`).toBe(false);
      seen.add(def.type);
      seenCategories.add(def.category);
    }
    expect(seen.size).toBe(57);
    expect([...seenCategories].sort()).toEqual([...EXPECTED_CATEGORIES].sort());
  });

  it('validates metadata, category, ports, params, and helperKeys for every node', () => {
    for (const [key, def] of Object.entries(NODE_REGISTRY)) {
      expect(def.type).toBe(key);
      expect(def.label.trim().length).toBeGreaterThan(0);
      expect(def.description.trim().length).toBeGreaterThan(0);
      expect(VALID_CATEGORIES.has(def.category), `${key} category`).toBe(true);

      const inputIds = new Set<string>();
      for (const port of def.inputs) {
        expect(inputIds.has(port.id), `${key} duplicate input ${port.id}`).toBe(false);
        inputIds.add(port.id);
        expect(VALID_PORT_TYPES.has(port.type), `${key}.${port.id} type`).toBe(true);
      }

      const outputIds = new Set<string>();
      for (const port of def.outputs) {
        expect(outputIds.has(port.id), `${key} duplicate output ${port.id}`).toBe(false);
        outputIds.add(port.id);
        expect(VALID_PORT_TYPES.has(port.type), `${key}.${port.id} type`).toBe(true);
      }

      const paramIds = new Set<string>();
      for (const param of def.params) {
        expect(paramIds.has(param.id), `${key} duplicate param ${param.id}`).toBe(false);
        paramIds.add(param.id);
        expect(VALID_PARAM_TYPES.has(param.type), `${key}.${param.id} type`).toBe(true);

        if (param.type === 'float' || param.type === 'int') {
          expect(param.min).toBeLessThanOrEqual(param.max);
          expect(param.defaultValue).toBeGreaterThanOrEqual(param.min);
          expect(param.defaultValue).toBeLessThanOrEqual(param.max);
          expect(param.step).toBeGreaterThan(0);
        } else if (param.type === 'select') {
          expect(param.options.length).toBeGreaterThan(0);
          const optionVals = param.options.map((o) => o.value);
          expect(optionVals).toContain(param.defaultValue);
        } else if (param.type === 'color') {
          expect(param.defaultValue).toHaveLength(3);
        } else if (param.type === 'vec2') {
          expect(param.defaultValue).toHaveLength(2);
        } else if (param.type === 'vec3') {
          expect(param.defaultValue).toHaveLength(3);
        } else if (param.type === 'colorRamp') {
          expect(param.defaultValue.length).toBeGreaterThanOrEqual(2);
        } else if (param.type === 'code') {
          expect(typeof param.defaultValue).toBe('string');
        }
      }

      if (def.helperKeys) {
        for (const helperKey of def.helperKeys) {
          expect(helperKey in GLSL_LIB, `${key} helper ${helperKey}`).toBe(true);
        }
      }

      if (def.type !== 'mainOutput') {
        expect(def.outputs.length).toBeGreaterThan(0);
        if (def.requiresPass) {
          expect(typeof def.emitPassShader).toBe('function');
        } else {
          expect(typeof def.emitCode).toBe('function');
        }
      }
    }
  });

  it('creates isolated default nodes via createDefaultNode and throws on unknown types', () => {
    const rampA = createDefaultNode('colorRamp', { x: 10, y: 20 });
    const rampB = createDefaultNode('colorRamp', { x: 30, y: 40 });
    expect(rampA.id).not.toBe(rampB.id);
    expect(rampA.position).toEqual({ x: 10, y: 20 });

    const stopsA = rampA.params.stops as Array<{ position: number; color: number[] }>;
    stopsA[0].color[0] = 0.99;
    stopsA[0].position = 0.42;

    const stopsB = rampB.params.stops as Array<{ position: number; color: number[] }>;
    expect(stopsB[0].color[0]).not.toBe(0.99);
    expect(stopsB[0].position).not.toBe(0.42);

    const explicit = createDefaultNode('uv', { x: 0, y: 0 }, 'custom_uv');
    expect(explicit.id).toBe('custom_uv');
    expect(() => createDefaultNode('nonExistentNode', { x: 0, y: 0 })).toThrow(/Unknown node type/);
  });

  it('compiles every registered node standalone in webgl2 and shadertoy targets with 0 errors', () => {
    for (const def of allDefs) {
      const glRes = compileSingleNode(def.type, {}, 'webgl2');
      expect(glRes.ok, `${def.type} webgl2 ok`).toBe(true);
      expect(
        glRes.diagnostics.filter((d) => d.severity === 'error'),
        `${def.type} webgl2 errors`
      ).toHaveLength(0);
      for (const pass of glRes.passes) {
        expect(pass.fragmentSource.startsWith('#version 300 es')).toBe(true);
        expect(pass.fragmentSource).toContain('precision highp float;');
        expect(pass.fragmentSource).not.toMatch(/\btexture2D\b/);
        expect(hasBalancedDelimiters(pass.fragmentSource, '{', '}')).toBe(true);
        expect(hasBalancedDelimiters(pass.fragmentSource, '(', ')')).toBe(true);
      }

      const stRes = compileSingleNode(def.type, {}, 'shadertoy');
      expect(stRes.ok, `${def.type} shadertoy ok`).toBe(true);
      expect(
        stRes.diagnostics.filter((d) => d.severity === 'error'),
        `${def.type} shadertoy errors`
      ).toHaveLength(0);
      expect(stRes.combinedSource).toContain('void mainImage(out vec4 fragColor, in vec2 fragCoord)');
      expect(hasBalancedDelimiters(stRes.combinedSource, '{', '}')).toBe(true);
      expect(hasBalancedDelimiters(stRes.combinedSource, '(', ')')).toBe(true);
    }
  });
});

describe('Node mode and parameter variants', () => {
  it('compiles every mathOp operator mode in both targets', () => {
    const ops = [
      'add',
      'sub',
      'mul',
      'div',
      'pow',
      'min',
      'max',
      'mod',
      'abs',
      'floor',
      'fract',
      'step',
      'sqrt',
    ];
    for (const op of ops) {
      const glRes = compileSingleNode('mathOp', { op }, 'webgl2');
      const stRes = compileSingleNode('mathOp', { op }, 'shadertoy');
      expect(glRes.ok, `mathOp:${op} webgl2`).toBe(true);
      expect(stRes.ok, `mathOp:${op} shadertoy`).toBe(true);
      expect(hasBalancedDelimiters(glRes.combinedSource, '(', ')')).toBe(true);
    }
  });

  it('compiles every sdfBoolean operation mode in both targets', () => {
    const ops = ['union', 'subtract', 'intersect', 'smoothUnion', 'smoothSubtract'];
    for (const op of ops) {
      const glRes = compileSingleNode('sdfBoolean', { op }, 'webgl2');
      const stRes = compileSingleNode('sdfBoolean', { op }, 'shadertoy');
      expect(glRes.ok, `sdfBoolean:${op} webgl2`).toBe(true);
      expect(stRes.ok, `sdfBoolean:${op} shadertoy`).toBe(true);
      if (op === 'smoothUnion') {
        expect(glRes.combinedSource).toContain('sl_sdSmoothUnion');
      } else if (op === 'smoothSubtract') {
        expect(glRes.combinedSource).toContain('sl_sdSmoothSubtract');
      }
    }
  });

  it('compiles every blendMode mode with the expected mode index', () => {
    const modes: Array<[string, number]> = [
      ['normal', 0],
      ['add', 1],
      ['multiply', 2],
      ['screen', 3],
      ['overlay', 4],
      ['softLight', 5],
      ['difference', 6],
    ];
    for (const [mode, idx] of modes) {
      const glRes = compileSingleNode('blendMode', { mode }, 'webgl2');
      const stRes = compileSingleNode('blendMode', { mode }, 'shadertoy');
      expect(glRes.ok, `blendMode:${mode} webgl2`).toBe(true);
      expect(stRes.ok, `blendMode:${mode} shadertoy`).toBe(true);
      expect(glRes.combinedSource).toContain(`, ${idx});`);
    }
  });

  it('compiles every trigOp mode in both targets', () => {
    const ops = ['sin', 'cos', 'tan', 'atan2'];
    for (const op of ops) {
      const glRes = compileSingleNode('trigOp', { op }, 'webgl2');
      const stRes = compileSingleNode('trigOp', { op }, 'shadertoy');
      expect(glRes.ok, `trigOp:${op} webgl2`).toBe(true);
      expect(stRes.ok, `trigOp:${op} shadertoy`).toBe(true);
      expect(hasBalancedDelimiters(glRes.combinedSource, '(', ')')).toBe(true);
    }
  });

  it('compiles colorRamp with 2, 4, 8, and 10 stops (capping output at 8 stops) and both interpolation modes', () => {
    const makeStops = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        position: count === 1 ? 0.5 : i / (count - 1),
        color: [i / Math.max(count - 1, 1), 0.25, 1 - i / Math.max(count - 1, 1)] as [
          number,
          number,
          number,
        ],
      }));

    for (const count of [2, 4, 8, 10]) {
      for (const interpolation of ['linear', 'smooth']) {
        const res = compileSingleNode(
          'colorRamp',
          { stops: makeStops(count), interpolation },
          'webgl2'
        );
        expect(res.ok, `colorRamp ${count} ${interpolation}`).toBe(true);
        const src = res.passes[0].fragmentSource;
        expect(hasBalancedDelimiters(src, '{', '}')).toBe(true);
        expect(hasBalancedDelimiters(src, '(', ')')).toBe(true);

        const ifCount = (src.match(/\bif \(sl_n0_t >=|\belse if \(sl_n0_t >/g) ?? []).length;
        expect(ifCount).toBe(Math.min(count, 8) - 1);
        if (interpolation === 'smooth') {
          expect(src).toContain('3.0 - 2.0 *');
        }
      }
    }

    // Also verifies unsorted stops and invalid/empty fallback remain valid GLSL.
    const unsortedRes = compileSingleNode(
      'colorRamp',
      {
        stops: [
          { position: 0.9, color: [1, 0, 0] },
          { position: 0.1, color: [0, 0, 1] },
          { position: 0.5, color: [0, 1, 0] },
        ],
      },
      'webgl2'
    );
    expect(unsortedRes.ok).toBe(true);
    expect(unsortedRes.combinedSource).toContain('if (sl_n0_t >= 0.1 && sl_n0_t <= 0.5)');

    const emptyRes = compileSingleNode('colorRamp', { stops: [] }, 'webgl2');
    expect(emptyRes.ok).toBe(true);
  });

  it('compiles multi-variant noise, pattern, and imageTexture options', () => {
    for (const basis of ['simplex', 'perlin', 'ridged']) {
      expect(compileSingleNode('fbmNoise', { basis }).ok).toBe(true);
    }
    for (const kind of ['sine', 'rings', 'diamond', 'interference']) {
      expect(compileSingleNode('wavePattern', { kind }).ok).toBe(true);
    }
    for (const kind of ['linear', 'radial', 'angular', 'diamond']) {
      expect(compileSingleNode('gradient', { kind }).ok).toBe(true);
    }
    for (const wrap of ['repeat', 'clamp']) {
      const res = compileSingleNode('imageTexture', { wrap }, 'shadertoy');
      expect(res.ok).toBe(true);
      expect(res.combinedSource).toContain('// Bind iChannel0 <- Image Texture');
    }
  });

  it('compiles all 5 raymarch*, 3 audio*, and customGlsl nodes cleanly in both targets', () => {
    const raymarchTypes = [
      'raymarchSphere',
      'raymarchTorusKnot',
      'raymarchFractal',
      'raymarchTerrain',
      'raymarchMetaballs',
    ];
    const audioTypes = ['audioSpectrum', 'audioPulse', 'audioWave'];

    expect(listNodesByCategory('raymarch').map((d) => d.type).sort()).toEqual(
      [...raymarchTypes].sort()
    );
    expect(listNodesByCategory('audio').map((d) => d.type).sort()).toEqual(
      [...audioTypes].sort()
    );

    for (const type of [...raymarchTypes, ...audioTypes, 'customGlsl']) {
      const glRes = compileSingleNode(type, {}, 'webgl2');
      expect(glRes.ok, `${type} webgl2`).toBe(true);
      expect(glRes.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
      expect(glRes.passes[0].fragmentSource.startsWith('#version 300 es')).toBe(true);
      expect(hasBalancedDelimiters(glRes.passes[0].fragmentSource, '{', '}')).toBe(true);
      expect(hasBalancedDelimiters(glRes.passes[0].fragmentSource, '(', ')')).toBe(true);

      const stRes = compileSingleNode(type, {}, 'shadertoy');
      expect(stRes.ok, `${type} shadertoy`).toBe(true);
      expect(stRes.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
      expect(stRes.combinedSource).toContain('void mainImage(out vec4 fragColor, in vec2 fragCoord)');
      expect(stRes.combinedSource).not.toMatch(/\buTime\b/);
      expect(stRes.combinedSource).not.toMatch(/\buResolution\b/);
      expect(stRes.combinedSource).not.toMatch(/\buMouse\b/);
      expect(hasBalancedDelimiters(stRes.combinedSource, '{', '}')).toBe(true);
      expect(hasBalancedDelimiters(stRes.combinedSource, '(', ')')).toBe(true);

      if (audioTypes.includes(type)) {
        expect(glRes.passes[0].usesAudio, `${type} webgl2 usesAudio`).toBe(true);
        expect(glRes.passes[0].fragmentSource).toContain('uniform float uAudioBass;');
        expect(stRes.passes[0].usesAudio, `${type} shadertoy usesAudio`).toBe(true);
        expect(stRes.combinedSource).toContain('float uAudioBass =');
      }
    }
  });

  it('handles customGlsl empty expression fallback and trailing semicolon stripping', () => {
    for (const expr of ['', '   \n\t  ', ';;;  ', null, 42]) {
      const res = compileSingleNode('customGlsl', { expression: expr }, 'webgl2');
      expect(res.ok, `customGlsl fallback for ${String(expr)}`).toBe(true);
      expect(res.passes[0].fragmentSource).toContain('= (vec3(0.0));');
      expect(hasBalancedDelimiters(res.passes[0].fragmentSource, '(', ')')).toBe(true);
    }

    const stripped = compileSingleNode(
      'customGlsl',
      { expression: '  vec3(uv.x, uv.y, 0.5 + 0.5 * sin(uTime));;;  ' },
      'webgl2'
    );
    expect(stripped.ok).toBe(true);
    expect(stripped.passes[0].fragmentSource).toContain(
      '= (vec3(uv.x, uv.y, 0.5 + 0.5 * sin(uTime)));'
    );
    expect(stripped.passes[0].fragmentSource).not.toContain(';;');

    const strippedToy = compileSingleNode(
      'customGlsl',
      { expression: 'vec3(uv, 0.5 + 0.5 * sin(uTime));' },
      'shadertoy'
    );
    expect(strippedToy.ok).toBe(true);
    expect(strippedToy.combinedSource).toContain('= (vec3(uv, 0.5 + 0.5 * sin(iTime)));');
    expect(strippedToy.combinedSource).not.toMatch(/\buTime\b/);
  });
});

describe('compileNodePreview', () => {
  it('compiles standalone 2D previews for every previewable registered node', () => {
    const previewPortTypes = new Set<PortType>(['vec3', 'vec4', 'float', 'vec2']);

    for (const def of Object.values(NODE_REGISTRY)) {
      const node = createDefaultNode(def.type, { x: 0, y: 0 }, 'subject');
      const graph: ShaderGraph = {
        version: 2,
        id: `preview-${def.type}`,
        name: `Preview ${def.type}`,
        nodes: [node],
        edges: [],
      };
      const isPreviewable =
        def.type === 'mainOutput' ||
        def.outputs.some((port) => previewPortTypes.has(port.type));

      const res = compileNodePreview(graph, 'subject');
      if (isPreviewable) {
        expect(res.ok, `${def.type} preview ok`).toBe(true);
        expect(res.passes.length).toBeGreaterThanOrEqual(1);
        const finalPass = res.passes[res.passes.length - 1];
        expect(finalPass.fragmentSource.startsWith('#version 300 es')).toBe(true);
        expect(finalPass.fragmentSource).toContain('precision highp float;');
        expect(hasBalancedDelimiters(finalPass.fragmentSource, '{', '}')).toBe(true);
        expect(hasBalancedDelimiters(finalPass.fragmentSource, '(', ')')).toBe(true);
      } else {
        expect(res.ok, `${def.type} non-previewable`).toBe(false);
        expect(res.passes).toHaveLength(0);
      }
    }
  });

  it('skips sampler2D-only, missing, and unknown nodes cleanly and isolates unrelated errors', () => {
    const tmpType = '__testSamplerOnly__';
    NODE_REGISTRY[tmpType] = {
      type: tmpType,
      label: 'Sampler Only Test',
      category: 'inputs',
      description: 'Synthetic sampler2D-only node for preview guard testing.',
      inputs: [],
      outputs: [{ id: 'tex', label: 'Tex', type: 'sampler2D' }],
      params: [],
      emitCode: () => ({ code: '', outputs: { tex: '' } }),
    };

    try {
      const samplerGraph: ShaderGraph = {
        version: 2,
        id: 'preview-sampler-only',
        name: 'Sampler Only Preview',
        nodes: [createDefaultNode(tmpType, { x: 0, y: 0 }, 'tex_node')],
        edges: [],
      };
      const samplerRes = compileNodePreview(samplerGraph, 'tex_node');
      expect(samplerRes.ok).toBe(false);
      expect(samplerRes.passes).toHaveLength(0);
      expect(samplerRes.diagnostics.some((d) => d.severity === 'warning')).toBe(true);
    } finally {
      delete NODE_REGISTRY[tmpType];
    }

    const baseGraph: ShaderGraph = {
      version: 2,
      id: 'preview-guards',
      name: 'Preview Guards',
      nodes: [
        createDefaultNode('constColor', { x: 0, y: 0 }, 'live'),
        { id: 'mystery', type: 'nonExistentNodeType', position: { x: 0, y: 180 }, params: {} },
        createDefaultNode('mathOp', { x: 240, y: 180 }, 'cyc_a'),
        createDefaultNode('mathOp', { x: 480, y: 180 }, 'cyc_b'),
      ],
      edges: [
        { id: 'e1', source: 'cyc_a', sourcePort: 'value', target: 'cyc_b', targetPort: 'a' },
        { id: 'e2', source: 'cyc_b', sourcePort: 'value', target: 'cyc_a', targetPort: 'a' },
      ],
    };

    const missingRes = compileNodePreview(baseGraph, 'does-not-exist');
    expect(missingRes.ok).toBe(false);
    expect(missingRes.passes).toHaveLength(0);
    expect(missingRes.diagnostics.some((d) => d.severity === 'error')).toBe(true);

    const unknownRes = compileNodePreview(baseGraph, 'mystery');
    expect(unknownRes.ok).toBe(false);
    expect(unknownRes.passes).toHaveLength(0);
    expect(unknownRes.diagnostics.some((d) => d.severity === 'error')).toBe(true);

    // Unrelated broken/cyclic nodes do not block previewing an isolated valid node.
    const isolatedRes = compileNodePreview(baseGraph, 'live');
    expect(isolatedRes.ok).toBe(true);
    expect(isolatedRes.passes.length).toBeGreaterThanOrEqual(1);
  });
});
