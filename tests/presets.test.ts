import { describe, expect, it } from 'vitest';
import { compileGraph } from '@/core/compiler/glslCompiler';
import { DEFAULT_PRESET_ID, PRESETS, getPresetById } from '@/core/presets';

const EXPECTED_PRESET_IDS = [
  'bioluminescent-voronoi',
  'liquid-aurora',
  'obsidian-basalt-pbr',
  'neon-cyber-crt',
  'sdf-mandala',
  'volcanic-lava',
  'halftone-wave',
  'marble-mosaic-pbr',
  'liquid-chrome-metaballs',
  'menger-neon-fractal',
  'alien-canyon',
  'audio-cyber-pulse',
  'audio-synthwave-eq',
  'scifi-hex-armor-pbr',
  'mossy-cobblestone-pbr',
  'stylized-water-caustics',
];

const PBR_PRESET_IDS = [
  'obsidian-basalt-pbr',
  'marble-mosaic-pbr',
  'scifi-hex-armor-pbr',
  'mossy-cobblestone-pbr',
];

const CARD_WIDTH = 228;
const CARD_MIN_HEIGHT = 110;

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

describe('Built-in presets', () => {
  it('contains all 16 expected presets and resolves DEFAULT_PRESET_ID', () => {
    expect(PRESETS).toHaveLength(16);
    expect(PRESETS.map((p) => p.id).sort()).toEqual([...EXPECTED_PRESET_IDS].sort());
    expect(getPresetById(DEFAULT_PRESET_ID)).toBeDefined();
    expect(getPresetById('missing-preset')).toBeUndefined();
  });

  for (const preset of PRESETS) {
    describe(`preset: ${preset.id}`, () => {
      it('compiles cleanly in webgl2 with 0 errors, 0 warnings, 0 dead nodes, and topological passes', () => {
        const res = compileGraph(preset.graph, 'webgl2');
        expect(res.ok).toBe(true);
        expect(res.diagnostics).toHaveLength(0);
        expect(res.stats.activeNodes).toBe(res.stats.totalNodes);
        expect(res.stats.totalNodes).toBe(preset.graph.nodes.length);
        expect(res.passes.length).toBeGreaterThanOrEqual(1);
        expect(res.passes[res.passes.length - 1].channel).toBe('final');

        const validNodeIds = new Set(preset.graph.nodes.map((n) => n.id));
        for (const pass of res.passes) {
          const lines = pass.fragmentSource.split('\n');
          expect(lines[0]).toBe('#version 300 es');
          expect(pass.fragmentSource).toContain('precision highp float;');
          expect(pass.fragmentSource).not.toMatch(/\btexture2D\b/);
          expect(hasBalancedDelimiters(pass.fragmentSource, '{', '}')).toBe(true);
          expect(hasBalancedDelimiters(pass.fragmentSource, '(', ')')).toBe(true);

          for (const [lineStr, nodeId] of Object.entries(pass.lineToNode)) {
            const lineNum = Number(lineStr);
            expect(lineNum).toBeGreaterThanOrEqual(1);
            expect(lineNum).toBeLessThanOrEqual(lines.length);
            expect(validNodeIds.has(nodeId)).toBe(true);
          }

          for (const srcIdx of Object.values(pass.inputPasses)) {
            expect(srcIdx).toBeGreaterThanOrEqual(0);
            expect(srcIdx).toBeLessThan(pass.index);
            expect(res.passes[srcIdx]).toBeDefined();
          }
        }
      });

      it('compiles cleanly in shadertoy target with mainImage and no raw webgl2 builtins', () => {
        const res = compileGraph(preset.graph, 'shadertoy');
        expect(res.ok).toBe(true);
        expect(res.diagnostics).toHaveLength(0);
        expect(res.stats.activeNodes).toBe(res.stats.totalNodes);
        expect(res.combinedSource).toContain('void mainImage(out vec4 fragColor, in vec2 fragCoord)');
        expect(res.combinedSource).not.toContain('#version 300 es');
        expect(res.combinedSource).not.toMatch(/\buTime\b/);
        expect(res.combinedSource).not.toMatch(/\buResolution\b/);
        expect(res.combinedSource).not.toMatch(/\buMouse\b/);
        expect(hasBalancedDelimiters(res.combinedSource, '{', '}')).toBe(true);
        expect(hasBalancedDelimiters(res.combinedSource, '(', ')')).toBe(true);
      });

      it('has finite, non-overlapping node layout coordinates', () => {
        const nodes = preset.graph.nodes;
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          expect(Number.isFinite(a.position.x)).toBe(true);
          expect(Number.isFinite(a.position.y)).toBe(true);

          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            const overlapsX = Math.abs(a.position.x - b.position.x) < CARD_WIDTH;
            const overlapsY = Math.abs(a.position.y - b.position.y) < CARD_MIN_HEIGHT;
            expect(
              overlapsX && overlapsY,
              `Nodes "${a.id}" (${a.position.x},${a.position.y}) and "${b.id}" (${b.position.x},${b.position.y}) overlap`
            ).toBe(false);
          }
        }
      });
    });
  }

  for (const pbrId of PBR_PRESET_IDS) {
    it(`maps all 4 PBR channel outputs correctly for ${pbrId}`, () => {
      const preset = getPresetById(pbrId);
      expect(preset).toBeDefined();
      const res = compileGraph(preset!.graph, 'webgl2');
      expect(res.ok).toBe(true);

      const finalPass = res.passes[res.passes.length - 1];
      expect(finalPass.channel).toBe('final');
      const seenPassIndices = new Set<number>();

      for (const ch of ['albedo', 'normal', 'roughness', 'height'] as const) {
        const passIdx = res.pbrOutputs[ch];
        expect(passIdx, `${pbrId}.${ch}`).toBeDefined();
        expect(passIdx!).toBeGreaterThanOrEqual(0);
        expect(passIdx!).toBeLessThan(finalPass.index);
        expect(res.passes[passIdx!].channel).toBe(ch);
        expect(seenPassIndices.has(passIdx!)).toBe(false);
        seenPassIndices.add(passIdx!);
      }

      expect(res.passes.some((p) => p.nodeId === 'norm_1' && p.wrapMode === 'repeat')).toBe(true);
    });
  }

  it('partitions neon-cyber-crt into multiple passes including CRT post-processing', () => {
    const preset = getPresetById('neon-cyber-crt')!;
    const res = compileGraph(preset.graph, 'webgl2');
    expect(res.ok).toBe(true);
    expect(res.passes.length).toBeGreaterThanOrEqual(3);
    const stRes = compileGraph(preset.graph, 'shadertoy');
    expect(stRes.combinedSource).toContain('Buffer A');
    expect(stRes.combinedSource).toContain('// Bind iChannel0 <- Buffer');
  });

  for (const audioId of ['audio-cyber-pulse', 'audio-synthwave-eq']) {
    it(`propagates usesAudio and audio uniforms cleanly for ${audioId}`, () => {
      const preset = getPresetById(audioId)!;
      const glRes = compileGraph(preset.graph, 'webgl2');
      expect(glRes.ok).toBe(true);
      expect(glRes.passes.some((p) => p.usesAudio)).toBe(true);
      expect(glRes.combinedSource).toContain('uniform float uAudioBass;');
      expect(glRes.combinedSource).toContain('uniform float uAudioMid;');
      expect(glRes.combinedSource).toContain('uniform float uAudioTreble;');
      expect(glRes.combinedSource).toContain('uniform float uAudioLevel;');

      const stRes = compileGraph(preset.graph, 'shadertoy');
      expect(stRes.ok).toBe(true);
      expect(stRes.combinedSource).toContain('float uAudioBass =');
    });
  }
});
