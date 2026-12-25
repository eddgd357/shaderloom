import { describe, expect, it } from 'vitest';
import {
  canConnect,
  coerceGlsl,
  defaultExprForPort,
  fmtFloat,
  fmtInt,
  fmtVec2,
  fmtVec3,
  fmtVec4,
  sanitizeGlslIdent,
} from '@/core/compiler/coercion';
import { compileGraph } from '@/core/compiler/glslCompiler';
import { createDefaultNode } from '@/core/nodes/registry';
import type { PortType, ShaderGraph } from '@/core/types';

function makeGraph(
  nodes: ShaderGraph['nodes'],
  edges: ShaderGraph['edges'] = [],
  name = 'Test Shader'
): ShaderGraph {
  return {
    version: 1,
    id: 'test-graph',
    name,
    nodes,
    edges,
  };
}

function stripGlslComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function hasBalancedDelimiters(source: string, open: string, close: string): boolean {
  const clean = stripGlslComments(source);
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

function assertWebGl2Invariants(source: string, lineToNode: Record<number, string>, validNodeIds: Set<string>): void {
  const lines = source.split('\n');
  expect(lines[0]).toBe('#version 300 es');
  expect(source).toContain('precision highp float;');
  expect(source).not.toMatch(/\btexture2D\b/);
  expect(hasBalancedDelimiters(source, '{', '}')).toBe(true);
  expect(hasBalancedDelimiters(source, '(', ')')).toBe(true);

  const entries = Object.entries(lineToNode);
  expect(entries.length).toBeGreaterThan(0);
  for (const [lineStr, nodeId] of entries) {
    const lineNum = Number(lineStr);
    expect(Number.isInteger(lineNum)).toBe(true);
    expect(lineNum).toBeGreaterThanOrEqual(1);
    expect(lineNum).toBeLessThanOrEqual(lines.length);
    expect(validNodeIds.has(nodeId)).toBe(true);
  }
}

describe('Compiler validation and graph errors', () => {
  it('rejects a direct self-loop cycle', () => {
    const graph = makeGraph(
      [
        createDefaultNode('mathOp', { x: 0, y: 0 }, 'n_self'),
        createDefaultNode('mainOutput', { x: 260, y: 0 }, 'out'),
      ],
      [
        { id: 'e_self', source: 'n_self', sourcePort: 'value', target: 'n_self', targetPort: 'a' },
        { id: 'e_out', source: 'n_self', sourcePort: 'value', target: 'out', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(false);
    expect(res.passes).toHaveLength(0);
    expect(res.diagnostics.some((d) => d.severity === 'error' && /cycle/i.test(d.message))).toBe(true);
  });

  it('rejects a 2-node cycle', () => {
    const graph = makeGraph(
      [
        createDefaultNode('mathOp', { x: 0, y: 0 }, 'a'),
        createDefaultNode('mathOp', { x: 260, y: 0 }, 'b'),
        createDefaultNode('mainOutput', { x: 520, y: 0 }, 'out'),
      ],
      [
        { id: 'e1', source: 'a', sourcePort: 'value', target: 'b', targetPort: 'a' },
        { id: 'e2', source: 'b', sourcePort: 'value', target: 'a', targetPort: 'a' },
        { id: 'e3', source: 'b', sourcePort: 'value', target: 'out', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(false);
    expect(res.passes).toHaveLength(0);
    const cycleErr = res.diagnostics.find((d) => d.severity === 'error' && /cycle/i.test(d.message));
    expect(cycleErr).toBeDefined();
    expect(cycleErr?.message).toContain('a');
    expect(cycleErr?.message).toContain('b');
  });

  it('rejects a 3-node cycle', () => {
    const graph = makeGraph(
      [
        createDefaultNode('mathOp', { x: 0, y: 0 }, 'a'),
        createDefaultNode('mathOp', { x: 260, y: 0 }, 'b'),
        createDefaultNode('mathOp', { x: 520, y: 0 }, 'c'),
        createDefaultNode('mainOutput', { x: 780, y: 0 }, 'out'),
      ],
      [
        { id: 'e1', source: 'a', sourcePort: 'value', target: 'b', targetPort: 'a' },
        { id: 'e2', source: 'b', sourcePort: 'value', target: 'c', targetPort: 'a' },
        { id: 'e3', source: 'c', sourcePort: 'value', target: 'a', targetPort: 'a' },
        { id: 'e4', source: 'c', sourcePort: 'value', target: 'out', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.severity === 'error' && /cycle/i.test(d.message))).toBe(true);
  });

  it('rejects a graph missing mainOutput', () => {
    const graph = makeGraph([createDefaultNode('constColor', { x: 0, y: 0 }, 'c1')]);
    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(false);
    expect(res.passes).toHaveLength(0);
    expect(res.diagnostics.some((d) => d.severity === 'error' && /mainOutput/i.test(d.message))).toBe(true);
  });

  it('warns on multiple mainOutput nodes and compiles using the first', () => {
    const graph = makeGraph(
      [
        createDefaultNode('constColor', { x: 0, y: 0 }, 'c1'),
        createDefaultNode('constColor', { x: 0, y: 200 }, 'c2'),
        createDefaultNode('mainOutput', { x: 280, y: 0 }, 'out_primary'),
        createDefaultNode('mainOutput', { x: 280, y: 200 }, 'out_secondary'),
      ],
      [
        { id: 'e1', source: 'c1', sourcePort: 'color', target: 'out_primary', targetPort: 'color' },
        { id: 'e2', source: 'c2', sourcePort: 'color', target: 'out_secondary', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(true);
    const warnings = res.diagnostics.filter((d) => d.severity === 'warning');
    expect(warnings.length).toBeGreaterThanOrEqual(1);
    expect(warnings[0].nodeId).toBe('out_secondary');
    expect(warnings[0].message).toContain('out_primary');
    expect(res.passes[res.passes.length - 1].nodeId).toBe('out_primary');
    expect(res.stats.activeNodes).toBe(2);
    expect(res.stats.totalNodes).toBe(4);
  });

  it('rejects duplicate edges targeting the same input port', () => {
    const graph = makeGraph(
      [
        createDefaultNode('constColor', { x: 0, y: 0 }, 'c1'),
        createDefaultNode('constColor', { x: 0, y: 180 }, 'c2'),
        createDefaultNode('mainOutput', { x: 280, y: 0 }, 'out'),
      ],
      [
        { id: 'e1', source: 'c1', sourcePort: 'color', target: 'out', targetPort: 'color' },
        { id: 'e2', source: 'c2', sourcePort: 'color', target: 'out', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.severity === 'error' && /duplicate connection/i.test(d.message))).toBe(true);
  });

  it('rejects unknown node types, duplicate node IDs, and dangling edges', () => {
    const graph = makeGraph(
      [
        { id: 'dup', type: 'constFloat', position: { x: 0, y: 0 }, params: {} },
        { id: 'dup', type: 'constColor', position: { x: 0, y: 120 }, params: {} },
        { id: 'bad', type: 'doesNotExist', position: { x: 0, y: 240 }, params: {} },
        createDefaultNode('mainOutput', { x: 300, y: 0 }, 'out'),
      ],
      [
        { id: 'e_missing_src', source: 'ghost', sourcePort: 'color', target: 'out', targetPort: 'color' },
        { id: 'e_missing_port', source: 'dup', sourcePort: 'nonexistent', target: 'out', targetPort: 'albedo' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => /Duplicate node ID/.test(d.message))).toBe(true);
    expect(res.diagnostics.some((d) => /Unknown node type/.test(d.message))).toBe(true);
    expect(res.diagnostics.some((d) => /missing source node/.test(d.message))).toBe(true);
    expect(res.diagnostics.some((d) => /no output port/.test(d.message))).toBe(true);
  });

  it('eliminates dead nodes from active count and emitted shader code', () => {
    const graph = makeGraph(
      [
        createDefaultNode('constColor', { x: 0, y: 0 }, 'live_col'),
        createDefaultNode('voronoiNoise', { x: 0, y: 200 }, 'dead_vor'),
        createDefaultNode('simplexNoise', { x: 260, y: 200 }, 'dead_noise'),
        createDefaultNode('mainOutput', { x: 300, y: 0 }, 'out'),
      ],
      [
        { id: 'e_live', source: 'live_col', sourcePort: 'color', target: 'out', targetPort: 'color' },
        { id: 'e_dead', source: 'dead_vor', sourcePort: 'f1', target: 'dead_noise', targetPort: 'time' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(true);
    expect(res.stats.totalNodes).toBe(4);
    expect(res.stats.activeNodes).toBe(2);
    expect(res.stats.activeNodes).toBeLessThan(res.stats.totalNodes);
    expect(res.combinedSource).not.toContain('sl_voronoi');
    expect(res.combinedSource).not.toContain('sl_snoise2');
    const emittedNodeIds = new Set(Object.values(res.passes[0].lineToNode));
    expect(emittedNodeIds.has('dead_vor')).toBe(false);
    expect(emittedNodeIds.has('dead_noise')).toBe(false);
  });
});

describe('Type compatibility and coercion matrix', () => {
  const ALL_TYPES: PortType[] = ['float', 'vec2', 'vec3', 'vec4', 'sampler2D'];
  const NUMERIC_TYPES = new Set<PortType>(['float', 'vec2', 'vec3', 'vec4']);

  it('allows connections between numeric types and rejects sampler2D mismatches', () => {
    for (const from of ALL_TYPES) {
      for (const to of ALL_TYPES) {
        const expected =
          from === to || (NUMERIC_TYPES.has(from) && NUMERIC_TYPES.has(to));
        expect(canConnect(from, to), `${from} -> ${to}`).toBe(expected);
      }
    }
  });

  it('coerces every compatible pair and leaves identical or sampler2D types intact', () => {
    for (const t of ALL_TYPES) {
      expect(coerceGlsl('expr', t, t)).toBe('expr');
    }

    expect(coerceGlsl('x', 'float', 'vec2')).toBe('vec2(x)');
    expect(coerceGlsl('x', 'float', 'vec3')).toBe('vec3(x)');
    expect(coerceGlsl('x', 'float', 'vec4')).toBe('vec4(vec3(x), 1.0)');

    expect(coerceGlsl('x', 'vec2', 'float')).toBe('(x).x');
    expect(coerceGlsl('x', 'vec2', 'vec3')).toBe('vec3(x, 0.0)');
    expect(coerceGlsl('x', 'vec2', 'vec4')).toBe('vec4(x, 0.0, 1.0)');

    expect(coerceGlsl('x', 'vec3', 'float')).toBe('dot(x, vec3(0.2126, 0.7152, 0.0722))');
    expect(coerceGlsl('x', 'vec3', 'vec2')).toBe('(x).xy');
    expect(coerceGlsl('x', 'vec3', 'vec4')).toBe('vec4(x, 1.0)');

    expect(coerceGlsl('x', 'vec4', 'float')).toBe('dot((x).rgb, vec3(0.2126, 0.7152, 0.0722))');
    expect(coerceGlsl('x', 'vec4', 'vec2')).toBe('(x).xy');
    expect(coerceGlsl('x', 'vec4', 'vec3')).toBe('(x).rgb');

    expect(coerceGlsl('tex', 'sampler2D', 'vec3')).toBe('tex');
    expect(coerceGlsl('x', 'float', 'sampler2D')).toBe('x');
  });

  it('emits valid GLSL coercions across wired graph ports', () => {
    const graph = makeGraph(
      [
        createDefaultNode('uv', { x: 0, y: 0 }, 'uv'),
        createDefaultNode('constFloat', { x: 0, y: 120 }, 'f'),
        createDefaultNode('constColor', { x: 0, y: 240 }, 'c'),
        createDefaultNode('mathOp', { x: 260, y: 120 }, 'm'),
        createDefaultNode('mixLerp', { x: 520, y: 120 }, 'mix'),
        createDefaultNode('mainOutput', { x: 780, y: 120 }, 'out'),
      ],
      [
        // vec3 -> float (Rec.709 luminance)
        { id: 'e1', source: 'c', sourcePort: 'color', target: 'm', targetPort: 'a' },
        // vec2 -> float (.x)
        { id: 'e2', source: 'uv', sourcePort: 'uv', target: 'm', targetPort: 'b' },
        // float -> vec3 (vec3(...))
        { id: 'e3', source: 'm', sourcePort: 'value', target: 'mix', targetPort: 'a' },
        // vec2 -> vec3 (vec3(..., 0.0))
        { id: 'e4', source: 'uv', sourcePort: 'uv', target: 'mix', targetPort: 'b' },
        { id: 'e5', source: 'f', sourcePort: 'value', target: 'mix', targetPort: 't' },
        { id: 'e6', source: 'mix', sourcePort: 'value', target: 'out', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(true);
    const src = res.passes[0].fragmentSource;
    expect(src).toContain('dot(');
    expect(src).toContain('vec3(0.2126, 0.7152, 0.0722)');
    expect(src).toContain(', 0.0)');
    assertWebGl2Invariants(src, res.passes[0].lineToNode, new Set(graph.nodes.map((n) => n.id)));
  });
});

describe('Formatting and identifier helpers', () => {
  it('handles fmtFloat edge cases safely without NaN, Infinity, -0, or scientific notation', () => {
    expect(fmtFloat(-0)).toBe('0.0');
    expect(fmtFloat(0)).toBe('0.0');
    expect(fmtFloat(Number.NaN)).toBe('0.0');
    expect(fmtFloat(Number.POSITIVE_INFINITY)).toBe('0.0');
    expect(fmtFloat(Number.NEGATIVE_INFINITY)).toBe('0.0');
    expect(fmtFloat(1)).toBe('1.0');
    expect(fmtFloat(42)).toBe('42.0');
    expect(fmtFloat(-7)).toBe('-7.0');
    expect(fmtFloat(1e-8)).toBe('0.0');
    expect(fmtFloat(-1e-9)).toBe('0.0');
    expect(fmtFloat(1e12)).toBe('1000000000.0');
    expect(fmtFloat(-1e12)).toBe('-1000000000.0');
    expect(fmtFloat(1.5)).toBe('1.5');
    expect(fmtFloat(2.25)).toBe('2.25');
    expect(fmtFloat(3.14159265)).toBe('3.141593');
    expect(fmtFloat(0.123456)).not.toMatch(/[eE]/);
  });

  it('formats ints, vectors, default port expressions, and GLSL identifiers', () => {
    expect(fmtInt(3.7)).toBe('4');
    expect(fmtInt(Number.NaN)).toBe('0');
    expect(fmtVec2(1, -0)).toBe('vec2(1.0, 0.0)');
    expect(fmtVec3(0, 0.5, 1)).toBe('vec3(0.0, 0.5, 1.0)');
    expect(fmtVec4(0.2, 0.4, 0.6, 1)).toBe('vec4(0.2, 0.4, 0.6, 1.0)');
    expect(defaultExprForPort({ id: 'f', label: 'F', type: 'float', defaultValue: 2 })).toBe('2.0');
    expect(defaultExprForPort({ id: 'v2', label: 'V2', type: 'vec2', defaultValue: [1, 2] })).toBe('vec2(1.0, 2.0)');
    expect(defaultExprForPort({ id: 'v3', label: 'V3', type: 'vec3', defaultValue: [1, 2, 3] })).toBe('vec3(1.0, 2.0, 3.0)');
    expect(defaultExprForPort({ id: 'v4', label: 'V4', type: 'vec4' })).toBe('vec4(0.0, 0.0, 0.0, 1.0)');
    expect(defaultExprForPort({ id: 'tex', label: 'Tex', type: 'sampler2D' })).toBe('');
    expect(sanitizeGlslIdent('123-abc.def')).toBe('v_123_abc_def');
    expect(sanitizeGlslIdent('')).toBe('v');
  });
});

describe('GLSL ES 3.00 invariants, multi-pass FBOs, PBR outputs, and Shadertoy export', () => {
  it('supports all mainOutput tone mapping modes and maintains GLSL ES 3.00 invariants', () => {
    for (const toneMap of ['none', 'aces', 'reinhard']) {
      const outNode = createDefaultNode('mainOutput', { x: 260, y: 0 }, 'out');
      outNode.params.toneMap = toneMap;
      const graph = makeGraph(
        [createDefaultNode('constColor', { x: 0, y: 0 }, 'col'), outNode],
        [{ id: 'e1', source: 'col', sourcePort: 'color', target: 'out', targetPort: 'color' }]
      );

      const res = compileGraph(graph, 'webgl2');
      expect(res.ok).toBe(true);
      expect(res.passes).toHaveLength(1);
      const src = res.passes[0].fragmentSource;
      assertWebGl2Invariants(src, res.passes[0].lineToNode, new Set(graph.nodes.map((n) => n.id)));
      if (toneMap === 'aces') expect(src).toContain('sl_toneMapAces');
      if (toneMap === 'reinhard') expect(src).toContain('sl_toneMapReinhard');
      if (toneMap === 'none') expect(src).toContain('clamp(sl_final, 0.0, 1.0)');
    }
  });

  it('partitions heightToNormal, bloomGlow, chromaticAberration, and crtEffect into separate FBO passes', () => {
    const graph = makeGraph(
      [
        createDefaultNode('fbmNoise', { x: 0, y: 0 }, 'height'),
        createDefaultNode('heightToNormal', { x: 260, y: 0 }, 'norm'),
        createDefaultNode('pbrLighting', { x: 520, y: 0 }, 'pbr'),
        createDefaultNode('bloomGlow', { x: 780, y: 0 }, 'bloom'),
        createDefaultNode('chromaticAberration', { x: 1040, y: 0 }, 'ca'),
        createDefaultNode('crtEffect', { x: 1300, y: 0 }, 'crt'),
        createDefaultNode('mainOutput', { x: 1560, y: 0 }, 'out'),
      ],
      [
        { id: 'e1', source: 'height', sourcePort: 'value', target: 'norm', targetPort: 'height' },
        { id: 'e2', source: 'norm', sourcePort: 'normal', target: 'pbr', targetPort: 'normal' },
        { id: 'e3', source: 'pbr', sourcePort: 'color', target: 'bloom', targetPort: 'color' },
        { id: 'e4', source: 'bloom', sourcePort: 'color', target: 'ca', targetPort: 'color' },
        { id: 'e5', source: 'ca', sourcePort: 'color', target: 'crt', targetPort: 'color' },
        { id: 'e6', source: 'crt', sourcePort: 'color', target: 'out', targetPort: 'color' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(true);
    expect(res.passes.length).toBeGreaterThanOrEqual(6);

    const validNodeIds = new Set(graph.nodes.map((n) => n.id));
    for (const pass of res.passes) {
      assertWebGl2Invariants(pass.fragmentSource, pass.lineToNode, validNodeIds);
      for (const depIdx of Object.values(pass.inputPasses)) {
        expect(depIdx).toBeGreaterThanOrEqual(0);
        expect(depIdx).toBeLessThan(pass.index);
      }
    }

    const byNode = new Map(res.passes.map((p) => [p.nodeId, p]));
    expect(byNode.get('norm')?.wrapMode).toBe('repeat');
    expect(byNode.get('bloom')?.wrapMode).toBe('clamp');
    expect(byNode.get('ca')?.wrapMode).toBe('clamp');
    expect(byNode.get('crt')?.wrapMode).toBe('clamp');
    expect(res.passes[res.passes.length - 1].channel).toBe('final');
  });

  it('creates a constant fallback pass when a multi-pass node input is unconnected', () => {
    const graph = makeGraph(
      [
        createDefaultNode('bloomGlow', { x: 0, y: 0 }, 'bloom'),
        createDefaultNode('mainOutput', { x: 260, y: 0 }, 'out'),
      ],
      [{ id: 'e1', source: 'bloom', sourcePort: 'color', target: 'out', targetPort: 'color' }]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(true);
    expect(res.passes.length).toBe(3);
    expect(res.passes[0].label).toContain('default');
    expect(res.passes[1].nodeId).toBe('bloom');
    expect(res.passes[2].channel).toBe('final');
  });

  it('populates PBR auxiliary channel passes for connected albedo, normal, roughness, and height', () => {
    const graph = makeGraph(
      [
        createDefaultNode('constColor', { x: 0, y: 0 }, 'albedo'),
        createDefaultNode('fbmNoise', { x: 0, y: 160 }, 'height'),
        createDefaultNode('heightToNormal', { x: 260, y: 160 }, 'normal'),
        createDefaultNode('constFloat', { x: 0, y: 320 }, 'rough'),
        createDefaultNode('pbrLighting', { x: 520, y: 160 }, 'lit'),
        createDefaultNode('mainOutput', { x: 780, y: 160 }, 'out'),
      ],
      [
        { id: 'e1', source: 'height', sourcePort: 'value', target: 'normal', targetPort: 'height' },
        { id: 'e2', source: 'albedo', sourcePort: 'color', target: 'lit', targetPort: 'albedo' },
        { id: 'e3', source: 'normal', sourcePort: 'normal', target: 'lit', targetPort: 'normal' },
        { id: 'e4', source: 'rough', sourcePort: 'value', target: 'lit', targetPort: 'roughness' },
        { id: 'e5', source: 'lit', sourcePort: 'color', target: 'out', targetPort: 'color' },
        { id: 'e6', source: 'albedo', sourcePort: 'color', target: 'out', targetPort: 'albedo' },
        { id: 'e7', source: 'normal', sourcePort: 'normal', target: 'out', targetPort: 'normal' },
        { id: 'e8', source: 'rough', sourcePort: 'value', target: 'out', targetPort: 'roughness' },
        { id: 'e9', source: 'height', sourcePort: 'value', target: 'out', targetPort: 'height' },
      ]
    );

    const res = compileGraph(graph, 'webgl2');
    expect(res.ok).toBe(true);
    expect(res.pbrOutputs.albedo).toBeDefined();
    expect(res.pbrOutputs.normal).toBeDefined();
    expect(res.pbrOutputs.roughness).toBeDefined();
    expect(res.pbrOutputs.height).toBeDefined();

    const finalPass = res.passes[res.passes.length - 1];
    expect(finalPass.channel).toBe('final');
    for (const ch of ['albedo', 'normal', 'roughness', 'height'] as const) {
      const idx = res.pbrOutputs[ch]!;
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(finalPass.index);
      expect(res.passes[idx].channel).toBe(ch);
    }
  });

  it('compiles Shadertoy target with mainImage, iTime, iResolution, iMouse, and Buffer A..D labels', () => {
    const graph = makeGraph(
      [
        createDefaultNode('uv', { x: 0, y: 0 }, 'uv'),
        createDefaultNode('time', { x: 0, y: 120 }, 't'),
        createDefaultNode('mouse', { x: 0, y: 240 }, 'm'),
        createDefaultNode('resolution', { x: 0, y: 360 }, 'r'),
        createDefaultNode('simplexNoise', { x: 260, y: 120 }, 'n'),
        createDefaultNode('colorRamp', { x: 520, y: 120 }, 'ramp'),
        createDefaultNode('bloomGlow', { x: 780, y: 120 }, 'bloom'),
        createDefaultNode('chromaticAberration', { x: 1040, y: 120 }, 'ca'),
        createDefaultNode('crtEffect', { x: 1300, y: 120 }, 'crt'),
        createDefaultNode('mainOutput', { x: 1560, y: 120 }, 'out'),
      ],
      [
        { id: 'e1', source: 'uv', sourcePort: 'uv', target: 'n', targetPort: 'uv' },
        { id: 'e2', source: 't', sourcePort: 'time', target: 'n', targetPort: 'time' },
        { id: 'e3', source: 'n', sourcePort: 'value', target: 'ramp', targetPort: 't' },
        { id: 'e4', source: 'ramp', sourcePort: 'color', target: 'bloom', targetPort: 'color' },
        { id: 'e5', source: 'bloom', sourcePort: 'color', target: 'ca', targetPort: 'color' },
        { id: 'e6', source: 'ca', sourcePort: 'color', target: 'crt', targetPort: 'color' },
        { id: 'e7', source: 'crt', sourcePort: 'color', target: 'out', targetPort: 'color' },
      ],
      'Multi-Pass Toy'
    );

    const res = compileGraph(graph, 'shadertoy');
    expect(res.ok).toBe(true);
    expect(res.target).toBe('shadertoy');
    expect(res.combinedSource).toContain('void mainImage(out vec4 fragColor, in vec2 fragCoord)');
    expect(res.combinedSource).toContain('iTime');
    expect(res.combinedSource).toContain('iResolution');
    expect(res.combinedSource).toContain('=== Buffer A ===');
    expect(res.combinedSource).toContain('=== Buffer B ===');
    expect(res.combinedSource).toContain('=== Buffer C ===');
    expect(res.combinedSource).toContain('=== Buffer D ===');
    expect(res.combinedSource).toContain('=== Image ===');
    expect(res.combinedSource).toContain('// Bind iChannel0 <- Buffer A');
    expect(res.combinedSource).not.toContain('#version 300 es');
    expect(res.combinedSource).not.toMatch(/\buTime\b/);
    expect(res.combinedSource).not.toMatch(/\buResolution\b/);

    // Verify uMouse translation directly in a graph that uses the mouse node.
    const mouseGraph = makeGraph(
      [
        createDefaultNode('mouse', { x: 0, y: 0 }, 'mouse'),
        createDefaultNode('mainOutput', { x: 260, y: 0 }, 'out'),
      ],
      [{ id: 'em', source: 'mouse', sourcePort: 'mouse', target: 'out', targetPort: 'color' }]
    );
    const mouseRes = compileGraph(mouseGraph, 'shadertoy');
    expect(mouseRes.ok).toBe(true);
    expect(mouseRes.combinedSource).toContain('iMouse');
    expect(mouseRes.combinedSource).not.toMatch(/\buMouse\b/);
    expect(hasBalancedDelimiters(mouseRes.combinedSource, '{', '}')).toBe(true);
    expect(hasBalancedDelimiters(mouseRes.combinedSource, '(', ')')).toBe(true);
  });

  it('injects audio uniforms in webgl2 vs animated fallback in shadertoy and leaves non-audio graphs clean', () => {
    const plainGraph = makeGraph(
      [
        createDefaultNode('constColor', { x: 0, y: 0 }, 'col'),
        createDefaultNode('mainOutput', { x: 260, y: 0 }, 'out'),
      ],
      [{ id: 'e1', source: 'col', sourcePort: 'color', target: 'out', targetPort: 'color' }]
    );
    const plainGl = compileGraph(plainGraph, 'webgl2');
    expect(plainGl.ok).toBe(true);
    expect(plainGl.passes[0].usesAudio).toBe(false);
    expect(plainGl.passes[0].fragmentSource).not.toContain('uAudioBass');

    const plainToy = compileGraph(plainGraph, 'shadertoy');
    expect(plainToy.ok).toBe(true);
    expect(plainToy.passes[0].usesAudio).toBe(false);
    expect(plainToy.combinedSource).not.toContain('uAudioBass');

    const audioGraph = makeGraph(
      [
        createDefaultNode('audioSpectrum', { x: 0, y: 0 }, 'spec'),
        createDefaultNode('mainOutput', { x: 260, y: 0 }, 'out'),
      ],
      [{ id: 'e1', source: 'spec', sourcePort: 'bass', target: 'out', targetPort: 'color' }]
    );
    const audioGl = compileGraph(audioGraph, 'webgl2');
    expect(audioGl.ok).toBe(true);
    expect(audioGl.passes[0].usesAudio).toBe(true);
    const glSrc = audioGl.passes[0].fragmentSource;
    expect(glSrc).toContain('uniform float uAudioBass;');
    expect(glSrc).toContain('uniform float uAudioMid;');
    expect(glSrc).toContain('uniform float uAudioTreble;');
    expect(glSrc).toContain('uniform float uAudioLevel;');

    const audioToy = compileGraph(audioGraph, 'shadertoy');
    expect(audioToy.ok).toBe(true);
    expect(audioToy.passes[0].usesAudio).toBe(true);
    const toySrc = audioToy.combinedSource;
    expect(toySrc).not.toContain('uniform float uAudioBass;');
    expect(toySrc).toContain('float uAudioBass = 0.5 + 0.5 * sin(iTime');
    expect(toySrc).toContain('float uAudioMid = 0.5 + 0.5 * sin(iTime');
    expect(toySrc).toContain('float uAudioTreble = 0.5 + 0.5 * sin(iTime');
    expect(toySrc).toContain('float uAudioLevel = uAudioBass *');
  });

  it('propagates usesAudio upstream across multi-pass nodes without polluting unrelated branches', () => {
    const graph = makeGraph(
      [
        createDefaultNode('audioWave', { x: 0, y: 0 }, 'wave'),
        createDefaultNode('bloomGlow', { x: 260, y: 0 }, 'bloom'),
        createDefaultNode('chromaticAberration', { x: 520, y: 0 }, 'ca'),
        createDefaultNode('crtEffect', { x: 780, y: 0 }, 'crt'),
        createDefaultNode('fbmNoise', { x: 0, y: 240 }, 'height'),
        createDefaultNode('heightToNormal', { x: 260, y: 240 }, 'norm'),
        createDefaultNode('mainOutput', { x: 1040, y: 0 }, 'out'),
      ],
      [
        { id: 'e1', source: 'wave', sourcePort: 'color', target: 'bloom', targetPort: 'color' },
        { id: 'e2', source: 'bloom', sourcePort: 'color', target: 'ca', targetPort: 'color' },
        { id: 'e3', source: 'ca', sourcePort: 'color', target: 'crt', targetPort: 'color' },
        { id: 'e4', source: 'crt', sourcePort: 'color', target: 'out', targetPort: 'color' },
        { id: 'e5', source: 'height', sourcePort: 'value', target: 'norm', targetPort: 'height' },
        { id: 'e6', source: 'norm', sourcePort: 'normal', target: 'out', targetPort: 'normal' },
      ]
    );

    const glRes = compileGraph(graph, 'webgl2');
    expect(glRes.ok).toBe(true);
    const byNode = new Map(glRes.passes.map((p) => [p.nodeId, p]));

    for (const id of ['wave', 'bloom', 'ca', 'crt', 'out']) {
      const pass = byNode.get(id);
      expect(pass, `pass for ${id}`).toBeDefined();
      expect(pass!.usesAudio, `usesAudio on ${id}`).toBe(true);
      expect(pass!.fragmentSource).toContain('uniform float uAudioBass;');
    }

    const normPass = byNode.get('norm');
    expect(normPass).toBeDefined();
    expect(normPass!.usesAudio).toBe(false);
    expect(normPass!.fragmentSource).not.toContain('uAudioBass');

    const toyRes = compileGraph(graph, 'shadertoy');
    expect(toyRes.ok).toBe(true);
    const toyByNode = new Map(toyRes.passes.map((p) => [p.nodeId, p]));
    for (const id of ['wave', 'bloom', 'ca', 'crt', 'out']) {
      expect(toyByNode.get(id)?.usesAudio, `shadertoy usesAudio on ${id}`).toBe(true);
      expect(toyByNode.get(id)?.fragmentSource).toContain('float uAudioBass =');
    }
  });
});
