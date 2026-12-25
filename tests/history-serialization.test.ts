import { describe, expect, it } from 'vitest';
import {
  MAX_HISTORY_DEPTH,
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '@/core/history';
import {
  decodeGraphFromHash,
  deserializeGraph,
  encodeGraphToHash,
  serializeGraph,
} from '@/core/serialization';
import { PRESETS } from '@/core/presets';
import type { NodeGroup, ShaderGraph } from '@/core/types';

function makeSampleGraph(overrides: Partial<ShaderGraph> = {}): ShaderGraph {
  return {
    version: 1,
    id: 'sample-graph',
    name: 'Sample Graph',
    description: 'Round-trip test shader',
    nodes: [
      { id: 'c1', type: 'constColor', position: { x: 0, y: 0 }, params: { color: [0.1, 0.5, 0.9] }, label: 'Sky Blue' },
      { id: 'out', type: 'mainOutput', position: { x: 260, y: 0 }, params: { toneMap: 'aces', exposure: 1.1, gamma: 1.0 } },
    ],
    edges: [{ id: 'e1', source: 'c1', sourcePort: 'color', target: 'out', targetPort: 'color' }],
    ...overrides,
  };
}

function bytesToBase64Url(bytes: number[]): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

describe('Undo / Redo history stack', () => {
  it('starts empty and treats undo/redo on empty stacks as no-ops', () => {
    const initial = createHistory(0);
    expect(canUndo(initial)).toBe(false);
    expect(canRedo(initial)).toBe(false);
    expect(undoHistory(initial)).toBe(initial);
    expect(redoHistory(initial)).toBe(initial);
  });

  it('supports push, undo, redo, and clears redo stack on new push', () => {
    const s0 = createHistory('v0');
    const s1 = pushHistory(s0, 'v1');
    const s2 = pushHistory(s1, 'v2');
    const s3 = undoHistory(s2);
    expect(s3.present).toBe('v1');
    expect(canUndo(s3)).toBe(true);
    expect(canRedo(s3)).toBe(true);

    const s4 = pushHistory(s3, 'v2-branch');
    expect(s4.present).toBe('v2-branch');
    expect(canRedo(s4)).toBe(false);
    expect(s4.future).toEqual([]);

    const s5 = undoHistory(s4);
    expect(s5.present).toBe('v1');
    const s6 = undoHistory(s5);
    expect(s6.present).toBe('v0');
    expect(canUndo(s6)).toBe(false);

    const r1 = redoHistory(s6);
    expect(r1.present).toBe('v1');
    const r2 = redoHistory(r1);
    expect(r2.present).toBe('v2-branch');
    expect(canRedo(r2)).toBe(false);
  });

  it('enforces MAX_HISTORY_DEPTH of 50 by dropping oldest entries', () => {
    expect(MAX_HISTORY_DEPTH).toBe(50);
    let state = createHistory(0);
    for (let i = 1; i <= 60; i++) {
      state = pushHistory(state, i);
    }

    expect(state.present).toBe(60);
    expect(state.past).toHaveLength(50);
    expect(state.past[0]).toBe(10);
    expect(state.past[49]).toBe(59);

    let steps = 0;
    while (canUndo(state)) {
      state = undoHistory(state);
      steps += 1;
    }
    expect(steps).toBe(50);
    expect(state.present).toBe(10);
  });

  it('preserves immutability across transitions and clamps non-positive maxDepth to 1', () => {
    const s0 = createHistory({ value: 0 });
    const s1 = pushHistory(s0, { value: 1 });
    const s2 = pushHistory(s1, { value: 2 });
    const s3 = undoHistory(s2);
    const s4 = redoHistory(s3);

    expect(s0.past).toEqual([]);
    expect(s0.future).toEqual([]);
    expect(s1.past).toEqual([{ value: 0 }]);
    expect(s2.past).toEqual([{ value: 0 }, { value: 1 }]);
    expect(s3.future).toEqual([{ value: 2 }]);
    expect(s4.past).toEqual([{ value: 0 }, { value: 1 }]);
    expect(s4.future).toEqual([]);

    let tiny = createHistory('a', 0);
    expect(tiny.maxDepth).toBe(1);
    tiny = pushHistory(tiny, 'b');
    tiny = pushHistory(tiny, 'c');
    expect(tiny.past).toEqual(['b']);
  });
});

describe('JSON graph serialization', () => {
  it('round-trips version 1, version 2, and all built-in presets', () => {
    const v1Sample = makeSampleGraph({ version: 1 });
    expect(deserializeGraph(serializeGraph(v1Sample))).toEqual(v1Sample);

    const v2Sample = makeSampleGraph({ version: 2 });
    expect(deserializeGraph(serializeGraph(v2Sample))).toEqual(v2Sample);

    for (const preset of PRESETS) {
      const json = serializeGraph(preset.graph);
      expect(deserializeGraph(json)).toEqual(preset.graph);
    }
  });

  it('round-trips optional groups including empty array and omits groups when absent', () => {
    const withoutGroups = makeSampleGraph({ version: 2 });
    const parsedWithout = deserializeGraph(serializeGraph(withoutGroups));
    expect(parsedWithout.groups).toBeUndefined();

    const emptyGroups = makeSampleGraph({ version: 2, groups: [] });
    expect(deserializeGraph(serializeGraph(emptyGroups))).toEqual(emptyGroups);

    const groups: NodeGroup[] = [
      { id: 'grp_noise', label: 'Base Noise', color: '#38bdf8', x: -40, y: -20, width: 520, height: 320 },
      { id: 'grp_pbr', label: 'PBR Lighting', color: '#fb7185', x: 560, y: 0, width: 340, height: 240 },
    ];
    const withGroups = makeSampleGraph({ version: 2, groups });
    expect(deserializeGraph(serializeGraph(withGroups))).toEqual(withGroups);
  });

  it('defaults non-object node params to {} and omits non-string label/description', () => {
    const raw = JSON.stringify({
      version: 1,
      id: 'g1',
      name: 'Minimal',
      description: 123,
      nodes: [{ id: 'n1', type: 'uv', position: { x: 0, y: 0 }, params: 'invalid', label: 99 }],
      edges: [],
    });
    const parsed = deserializeGraph(raw);
    expect(parsed.description).toBeUndefined();
    expect(parsed.nodes[0].params).toEqual({});
    expect(parsed.nodes[0].label).toBeUndefined();
  });

  it('throws clear errors on invalid JSON, wrong version, and malformed shapes', () => {
    expect(() => deserializeGraph('{not-json')).toThrow();
    expect(() => deserializeGraph('null')).toThrow(/object/i);
    expect(() => deserializeGraph('[]')).toThrow(/object/i);
    expect(() => deserializeGraph('"text"')).toThrow(/object/i);
    expect(() => deserializeGraph(JSON.stringify({ version: 3, id: 'a', name: 'b', nodes: [], edges: [] }))).toThrow(
      /version/i
    );
    expect(() => deserializeGraph(JSON.stringify({ version: 0, id: 'a', name: 'b', nodes: [], edges: [] }))).toThrow(
      /version/i
    );
    expect(() => deserializeGraph(JSON.stringify({ version: '2', id: 'a', name: 'b', nodes: [], edges: [] }))).toThrow(
      /version/i
    );
    expect(() => deserializeGraph(JSON.stringify({ version: 2, name: 'b', nodes: [], edges: [] }))).toThrow(
      /id and name/i
    );
    expect(() => deserializeGraph(JSON.stringify({ version: 2, id: 'a', name: 'b', nodes: {}, edges: [] }))).toThrow(
      /nodes and edges/i
    );
    expect(() =>
      deserializeGraph(
        JSON.stringify({
          version: 1,
          id: 'a',
          name: 'b',
          nodes: [{ id: 'n1', type: 'uv', position: { x: 'bad', y: 0 }, params: {} }],
          edges: [],
        })
      )
    ).toThrow(/node entry at index 0/i);
    expect(() =>
      deserializeGraph(
        JSON.stringify({
          version: 1,
          id: 'a',
          name: 'b',
          nodes: [],
          edges: [{ id: 'e1', source: 'a', sourcePort: 'x', target: 'b' }],
        })
      )
    ).toThrow(/edge entry at index 0/i);
  });

  it('rejects malformed groups fields and invalid group entries', () => {
    const base = { version: 2, id: 'g', name: 'Groups', nodes: [], edges: [] };
    expect(() => deserializeGraph(JSON.stringify({ ...base, groups: 'invalid' }))).toThrow(
      /groups field must be an array/i
    );
    expect(() => deserializeGraph(JSON.stringify({ ...base, groups: [null] }))).toThrow(
      /group entry at index 0/i
    );
    expect(() =>
      deserializeGraph(
        JSON.stringify({
          ...base,
          groups: [{ id: 'g1', label: 'A', x: 0, y: 0, width: 100, height: 100 }],
        })
      )
    ).toThrow(/group entry at index 0/i);
    expect(() =>
      deserializeGraph(
        JSON.stringify({
          ...base,
          groups: [{ id: 'g1', label: 'A', color: '#fff', x: 0, y: 0, width: -10, height: 100 }],
        })
      )
    ).toThrow(/group entry at index 0/i);
    expect(() =>
      deserializeGraph(
        JSON.stringify({
          ...base,
          groups: [{ id: 'g1', label: 'A', color: '#fff', x: 0, y: 0, width: 100, height: -1 }],
        })
      )
    ).toThrow(/group entry at index 0/i);
    expect(() =>
      deserializeGraph(
        JSON.stringify({
          ...base,
          groups: [{ id: 'g1', label: 'A', color: '#fff', x: 'bad', y: 0, width: 100, height: 100 }],
        })
      )
    ).toThrow(/group entry at index 0/i);
  });
});

describe('URL hash graph encoding', () => {
  it('round-trips graphs with and without leading # including Unicode labels and emojis', () => {
    const unicodeGraph = makeSampleGraph({
      name: 'Aurora Borealis — 极光シェーダー 🎨✨',
      description: 'Café naïve résumé · Кириллица · 🔥🌊',
      nodes: [
        {
          id: 'c1',
          type: 'constColor',
          position: { x: 10, y: 20 },
          params: { color: [0.2, 0.7, 0.9] },
          label: '主色 / Привет / 🌈',
        },
        {
          id: 'out',
          type: 'mainOutput',
          position: { x: 260, y: 20 },
          params: { toneMap: 'aces', exposure: 1.0, gamma: 1.0 },
          label: '最终输出',
        },
      ],
    });

    const hash = encodeGraphToHash(unicodeGraph);
    expect(hash.startsWith('sl=')).toBe(true);
    expect(decodeGraphFromHash(hash)).toEqual(unicodeGraph);
    expect(decodeGraphFromHash(`#${hash}`)).toEqual(unicodeGraph);
  });

  it('round-trips graphs with groups including Unicode labels via URL hash', () => {
    const groupedGraph = makeSampleGraph({
      version: 2,
      groups: [
        {
          id: 'g_unicode',
          label: '音频反应 / Audio 🎧',
          color: '#22d3ee',
          x: -20,
          y: -40,
          width: 480,
          height: 260,
        },
      ],
    });
    const hash = encodeGraphToHash(groupedGraph);
    expect(decodeGraphFromHash(hash)).toEqual(groupedGraph);
    expect(decodeGraphFromHash(`#${hash}`)).toEqual(groupedGraph);

    const badGroupHash = bytesToBase64Url(
      Array.from(
        Buffer.from(
          JSON.stringify({
            version: 2,
            id: 'x',
            name: 'y',
            nodes: [],
            edges: [],
            groups: [{ id: 'g1', label: 'Broken', color: '#fff', x: 0, y: 0, width: -5, height: 10 }],
          }),
          'utf8'
        )
      )
    );
    expect(decodeGraphFromHash(`#sl=${badGroupHash}`)).toBeNull();
  });

  it('rejects malformed hashes, invalid base64, invalid UTF-8, and invalid graph JSON', () => {
    expect(decodeGraphFromHash('')).toBeNull();
    expect(decodeGraphFromHash('#')).toBeNull();
    expect(decodeGraphFromHash('sl=')).toBeNull();
    expect(decodeGraphFromHash('#sl=')).toBeNull();
    expect(decodeGraphFromHash('sl=***not-base64***')).toBeNull();
    expect(decodeGraphFromHash('sl=a')).toBeNull();

    // Invalid UTF-8 sequences: lone continuation/0xff and truncated multibyte leads.
    expect(decodeGraphFromHash(`sl=${bytesToBase64Url([0xff, 0xfe])}`)).toBeNull();
    expect(decodeGraphFromHash(`sl=${bytesToBase64Url([0xc3])}`)).toBeNull();
    expect(decodeGraphFromHash(`sl=${bytesToBase64Url([0xe4, 0xb8])}`)).toBeNull();
    expect(decodeGraphFromHash(`sl=${bytesToBase64Url([0xf0, 0x9f, 0x8e])}`)).toBeNull();

    // Valid UTF-8 base64 that is not a valid ShaderGraph v1 payload.
    const notJson = bytesToBase64Url(Array.from(Buffer.from('hello world', 'utf8')));
    expect(decodeGraphFromHash(`sl=${notJson}`)).toBeNull();

    const wrongVersion = bytesToBase64Url(
      Array.from(Buffer.from(JSON.stringify({ version: 99, id: 'x', name: 'y', nodes: [], edges: [] }), 'utf8'))
    );
    expect(decodeGraphFromHash(`#sl=${wrongVersion}`)).toBeNull();
  });
});
