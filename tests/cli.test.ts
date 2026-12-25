import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CLI_ENTRY = path.join(PROJECT_ROOT, 'dist-cli', 'cli', 'index.js');

let tmpDir = '';
let validPresetFile = '';
let pbrPresetFile = '';
let cycleGraphFile = '';
let brokenJsonFile = '';
let shadertoyOutFile = '';

function runCli(args: string[]) {
  return spawnSync(process.execPath, [CLI_ENTRY, ...args], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
}

beforeAll(() => {
  expect(fs.existsSync(CLI_ENTRY), `Missing built CLI at ${CLI_ENTRY}`).toBe(true);
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shaderloom-cli-test-'));
  validPresetFile = path.join(tmpDir, 'voronoi.shaderloom.json');
  pbrPresetFile = path.join(tmpDir, 'basalt.shaderloom.json');
  cycleGraphFile = path.join(tmpDir, 'cycle.shaderloom.json');
  brokenJsonFile = path.join(tmpDir, 'broken.shaderloom.json');
  shadertoyOutFile = path.join(tmpDir, 'output-shadertoy.glsl');

  const cycleGraph = {
    version: 1,
    id: 'cycle-test',
    name: 'Cycle Test',
    nodes: [
      { id: 'a', type: 'mathOp', position: { x: 0, y: 0 }, params: { op: 'add' } },
      { id: 'b', type: 'mathOp', position: { x: 260, y: 0 }, params: { op: 'mul' } },
      { id: 'out', type: 'mainOutput', position: { x: 520, y: 0 }, params: {} },
    ],
    edges: [
      { id: 'e1', source: 'a', sourcePort: 'value', target: 'b', targetPort: 'a' },
      { id: 'e2', source: 'b', sourcePort: 'value', target: 'a', targetPort: 'a' },
      { id: 'e3', source: 'b', sourcePort: 'value', target: 'out', targetPort: 'color' },
    ],
  };
  fs.writeFileSync(cycleGraphFile, JSON.stringify(cycleGraph, null, 2), 'utf8');
  fs.writeFileSync(brokenJsonFile, '{ invalid json :::', 'utf8');
});

afterAll(() => {
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

describe('ShaderLoom built CLI', () => {
  it('prints help text and exits 0', () => {
    const res = runCli(['help']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('ShaderLoom Headless CLI');
    expect(res.stdout).toContain('list-nodes');
    expect(res.stdout).toContain('compile');
    expect(res.stdout).toContain('benchmark');
  });

  it('lists all 57 nodes via list-nodes --json', () => {
    const res = runCli(['list-nodes', '--json']);
    expect(res.status).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      count: number;
      category: string | null;
      nodes: Array<{ type: string; category: string }>;
    };
    expect(payload.count).toBe(57);
    expect(payload.category).toBeNull();
    expect(payload.nodes).toHaveLength(57);
    const types = payload.nodes.map((n) => n.type);
    expect(types).toContain('raymarchSphere');
    expect(types).toContain('audioWave');
    expect(types).toContain('customGlsl');
  });

  it('filters nodes via list-nodes --category effects', () => {
    const textRes = runCli(['list-nodes', '--category', 'effects']);
    expect(textRes.status).toBe(0);
    expect(textRes.stdout).toContain('Effects & PBR (effects)');
    expect(textRes.stdout).toContain('heightToNormal');
    expect(textRes.stdout).toContain('crtEffect');

    const jsonRes = runCli(['list-nodes', '--category', 'effects', '--json']);
    expect(jsonRes.status).toBe(0);
    const payload = JSON.parse(jsonRes.stdout) as {
      count: number;
      category: string;
      nodes: Array<{ type: string; category: string }>;
    };
    expect(payload.category).toBe('effects');
    expect(payload.count).toBe(9);
    expect(payload.nodes.every((n) => n.category === 'effects')).toBe(true);
  });

  it('lists all 16 presets via presets --json', () => {
    const res = runCli(['presets', '--json']);
    expect(res.status).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      count: number;
      presets: Array<{ id: string }>;
    };
    expect(payload.count).toBe(16);
    const ids = payload.presets.map((p) => p.id);
    expect(ids).toContain('bioluminescent-voronoi');
    expect(ids).toContain('obsidian-basalt-pbr');
    expect(ids).toContain('marble-mosaic-pbr');
    expect(ids).toContain('scifi-hex-armor-pbr');
    expect(ids).toContain('mossy-cobblestone-pbr');
    expect(ids).toContain('liquid-chrome-metaballs');
    expect(ids).toContain('audio-cyber-pulse');
  });

  it('exports presets via presets --export and returns exit 1 on unknown preset ID', () => {
    const exp1 = runCli(['presets', '--export', 'bioluminescent-voronoi', '--out', validPresetFile]);
    expect(exp1.status).toBe(0);
    expect(fs.existsSync(validPresetFile)).toBe(true);

    const exp2 = runCli([
      'presets',
      '--export',
      'obsidian-basalt-pbr',
      '--out',
      pbrPresetFile,
      '--json',
    ]);
    expect(exp2.status).toBe(0);
    const payload = JSON.parse(exp2.stdout) as { ok: boolean; presetId: string };
    expect(payload.ok).toBe(true);
    expect(payload.presetId).toBe('obsidian-basalt-pbr');
    expect(fs.existsSync(pbrPresetFile)).toBe(true);

    const missing = runCli([
      'presets',
      '--export',
      'does-not-exist',
      '--out',
      path.join(tmpDir, 'nope.json'),
    ]);
    expect(missing.status).toBe(1);
  });

  it('validates graphs: exit 0 on valid preset, exit 1 on cycle, broken JSON, or missing file', () => {
    const okRes = runCli(['validate', validPresetFile]);
    expect(okRes.status).toBe(0);
    expect(okRes.stdout).toContain('OK:');

    const okJson = runCli(['validate', validPresetFile, '--json']);
    expect(okJson.status).toBe(0);
    const okPayload = JSON.parse(okJson.stdout) as { ok: boolean; errorCount: number };
    expect(okPayload.ok).toBe(true);
    expect(okPayload.errorCount).toBe(0);

    const cycleRes = runCli(['validate', cycleGraphFile, '--json']);
    expect(cycleRes.status).toBe(1);
    const cyclePayload = JSON.parse(cycleRes.stdout) as {
      ok: boolean;
      errorCount: number;
      diagnostics: Array<{ message: string }>;
    };
    expect(cyclePayload.ok).toBe(false);
    expect(cyclePayload.errorCount).toBeGreaterThanOrEqual(1);
    expect(cyclePayload.diagnostics.some((d) => /cycle/i.test(d.message))).toBe(true);

    const brokenRes = runCli(['validate', brokenJsonFile]);
    expect(brokenRes.status).toBe(1);

    const missingRes = runCli(['validate', path.join(tmpDir, 'missing.json')]);
    expect(missingRes.status).toBe(1);
  });

  it('inspects PBR preset stats, passes, and PBR channel mappings via inspect --json', () => {
    const res = runCli(['inspect', pbrPresetFile, '--json']);
    expect(res.status).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      ok: boolean;
      id: string;
      stats: { totalNodes: number; activeNodes: number; passCount: number };
      pbrOutputs: Record<string, number>;
      passes: Array<{ index: number; channel: string }>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.id).toBe('preset-obsidian-basalt-pbr');
    expect(payload.stats.activeNodes).toBe(payload.stats.totalNodes);
    expect(payload.pbrOutputs).toHaveProperty('albedo');
    expect(payload.pbrOutputs).toHaveProperty('normal');
    expect(payload.pbrOutputs).toHaveProperty('roughness');
    expect(payload.pbrOutputs).toHaveProperty('height');
    expect(payload.passes.length).toBe(payload.stats.passCount);
  });

  it('compiles to webgl2 stdout and to shadertoy file via --out', () => {
    const glRes = runCli(['compile', validPresetFile, '--target', 'webgl2']);
    expect(glRes.status).toBe(0);
    expect(glRes.stdout).toContain('#version 300 es');
    expect(glRes.stdout).toContain('precision highp float;');

    const stRes = runCli([
      'compile',
      validPresetFile,
      '--target',
      'shadertoy',
      '--out',
      shadertoyOutFile,
    ]);
    expect(stRes.status).toBe(0);
    expect(fs.existsSync(shadertoyOutFile)).toBe(true);
    const shadertoySource = fs.readFileSync(shadertoyOutFile, 'utf8');
    expect(shadertoySource).toContain('void mainImage(out vec4 fragColor, in vec2 fragCoord)');
    expect(shadertoySource).toContain('iTime');

    const failCompile = runCli(['compile', cycleGraphFile, '--target', 'webgl2']);
    expect(failCompile.status).toBe(1);
  });

  it('benchmarks compilation latency and throughput via benchmark --iterations 5 --json', () => {
    const res = runCli(['benchmark', validPresetFile, '--iterations', '5', '--json']);
    expect(res.status).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      ok: boolean;
      iterations: number;
      target: string;
      minMs: number;
      avgMs: number;
      p50Ms: number;
      p95Ms: number;
      maxMs: number;
      compilesPerSec: number;
    };
    expect(payload.ok).toBe(true);
    expect(payload.iterations).toBe(5);
    expect(payload.target).toBe('webgl2');
    for (const metric of [
      payload.minMs,
      payload.avgMs,
      payload.p50Ms,
      payload.p95Ms,
      payload.maxMs,
      payload.compilesPerSec,
    ]) {
      expect(typeof metric).toBe('number');
      expect(Number.isFinite(metric)).toBe(true);
      expect(metric).toBeGreaterThanOrEqual(0);
    }
    expect(payload.minMs).toBeLessThanOrEqual(payload.p50Ms);
    expect(payload.p50Ms).toBeLessThanOrEqual(payload.p95Ms);
    expect(payload.p95Ms).toBeLessThanOrEqual(payload.maxMs);
    expect(payload.minMs).toBeLessThanOrEqual(payload.avgMs);
    expect(payload.avgMs).toBeLessThanOrEqual(payload.maxMs);
    expect(payload.compilesPerSec).toBeGreaterThan(0);

    const textRes = runCli([
      'benchmark',
      validPresetFile,
      '--iterations',
      '3',
      '--target',
      'shadertoy',
    ]);
    expect(textRes.status).toBe(0);
    expect(textRes.stdout).toContain('Latency (ms):');
    expect(textRes.stdout).toContain('compiles/sec');

    const cycleRes = runCli(['benchmark', cycleGraphFile, '--iterations', '2', '--json']);
    expect(cycleRes.status).toBe(1);
  });

  it('exits with code 2 on invalid commands, flags, categories, targets, iterations, or missing arguments', () => {
    expect(runCli([]).status).toBe(2);
    expect(runCli(['unknown-command']).status).toBe(2);
    expect(runCli(['list-nodes', '--bogus']).status).toBe(2);
    expect(runCli(['list-nodes', '--category', 'invalid-cat']).status).toBe(2);
    expect(runCli(['validate']).status).toBe(2);
    expect(runCli(['inspect']).status).toBe(2);
    expect(runCli(['compile']).status).toBe(2);
    expect(runCli(['compile', validPresetFile, '--target', 'vulkan']).status).toBe(2);
    expect(runCli(['presets', '--export', 'bioluminescent-voronoi']).status).toBe(2);
    expect(runCli(['presets', '--out', path.join(tmpDir, 'x.json')]).status).toBe(2);
    expect(runCli(['benchmark']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--iterations', '0']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--iterations', '5001']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--iterations', '-1']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--iterations', 'abc']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--iterations', '2.5']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--iterations']).status).toBe(2);
    expect(runCli(['benchmark', validPresetFile, '--target', 'dx12']).status).toBe(2);
  });
});
