#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { compileGraph } from '../src/core/compiler/glslCompiler';
import { NODE_REGISTRY, listNodesByCategory } from '../src/core/nodes/registry';
import { PRESETS, getPresetById } from '../src/core/presets';
import { deserializeGraph, serializeGraph } from '../src/core/serialization';
import {
  CATEGORY_META,
  type CompileDiagnostic,
  type CompileResult,
  type CompileTarget,
  type NodeCategory,
  type NodeDefinition,
  type PbrChannel,
  type ShaderGraph,
} from '../src/core/types';

const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_USAGE = 2;

const CLI_VERSION = '2.0.0';
const DEFAULT_BENCHMARK_ITERATIONS = 50;
const MIN_BENCHMARK_ITERATIONS = 1;
const MAX_BENCHMARK_ITERATIONS = 5000;
const BENCHMARK_WARMUP_ITERATIONS = 2;

const VALID_CATEGORIES = Object.keys(CATEGORY_META) as NodeCategory[];
const VALID_TARGETS: CompileTarget[] = ['webgl2', 'shadertoy'];
const PBR_CHANNELS: Array<Exclude<PbrChannel, 'final'>> = [
  'albedo',
  'normal',
  'roughness',
  'height',
];

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eqIndex = token.indexOf('=');
      if (eqIndex !== -1) {
        flags.set(token.slice(2, eqIndex), token.slice(eqIndex + 1));
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          flags.set(key, next);
          i++;
        } else {
          flags.set(key, true);
        }
      }
      continue;
    }
    if (token === '-h') {
      flags.set('help', true);
      continue;
    }
    positionals.push(token);
  }

  return { positionals, flags };
}

function assertAllowedFlags(
  flags: Map<string, string | boolean>,
  allowed: string[],
  command: string
): boolean {
  const allowedSet = new Set(allowed);
  for (const key of flags.keys()) {
    if (!allowedSet.has(key)) {
      console.error(`Error: Unknown option "--${key}" for command "${command}".`);
      return false;
    }
  }
  return true;
}

function getStringFlag(
  flags: Map<string, string | boolean>,
  name: string
): { present: boolean; value?: string; invalid?: boolean } {
  if (!flags.has(name)) {
    return { present: false };
  }
  const raw = flags.get(name);
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { present: true, invalid: true };
  }
  return { present: true, value: raw };
}

function isJsonFlag(flags: Map<string, string | boolean>): boolean {
  return flags.get('json') === true;
}

function printJson(data: unknown): void {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

function formatHelp(): string {
  return [
    `ShaderLoom Headless CLI v${CLI_VERSION}`,
    '',
    'Usage:',
    '  shaderloom <command> [options]',
    '',
    'Commands:',
    '  help                                          Show this help message',
    '  list-nodes [--category <cat>] [--json]        List registered procedural nodes',
    '  presets [--export <id> --out <file>] [--json] List built-in presets or export one',
    '  validate <file.shaderloom.json> [--json]      Validate a shader graph file',
    '  inspect <file.shaderloom.json> [--json]       Show stats, passes, uniforms, and PBR outputs',
    '  compile <file.shaderloom.json> [options]      Compile a graph to GLSL',
    '    --target <webgl2|shadertoy>                 Compilation target (default: webgl2)',
    '    --out <file.glsl>                           Write compiled shader source to a file',
    '    --json                                      Emit structured JSON output',
    '  benchmark <file.shaderloom.json> [options]    Measure compileGraph() throughput & latency',
    `    --iterations <n>                            Timed iterations (${MIN_BENCHMARK_ITERATIONS}..${MAX_BENCHMARK_ITERATIONS}, default: ${DEFAULT_BENCHMARK_ITERATIONS})`,
    '    --target <webgl2|shadertoy>                 Compilation target (default: webgl2)',
    '    --json                                      Emit structured JSON output',
    '',
    `Categories: ${VALID_CATEGORIES.join(', ')}`,
    '',
    'Exit Codes:',
    '  0  Success',
    '  1  Validation, compilation, or runtime error',
    '  2  Invalid command or arguments',
  ].join('\n');
}

function loadGraphFromFile(filePath: string): { graph?: ShaderGraph; resolvedPath: string; error?: string } {
  const resolvedPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolvedPath)) {
    return { resolvedPath, error: `File not found: ${filePath}` };
  }
  let raw: string;
  try {
    raw = fs.readFileSync(resolvedPath, 'utf8');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { resolvedPath, error: `Failed to read "${filePath}": ${message}` };
  }
  try {
    const graph = deserializeGraph(raw);
    return { graph, resolvedPath };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { resolvedPath, error: `Invalid shader graph in "${filePath}": ${message}` };
  }
}

function writeTextFile(filePath: string, content: string): { resolvedPath: string; error?: string } {
  const resolvedPath = path.resolve(process.cwd(), filePath);
  try {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    fs.writeFileSync(resolvedPath, content, 'utf8');
    return { resolvedPath };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { resolvedPath, error: `Failed to write "${filePath}": ${message}` };
  }
}

function formatDiagnostics(diagnostics: CompileDiagnostic[]): string[] {
  return diagnostics.map((diag) => {
    const tag = diag.severity === 'error' ? 'ERROR' : 'WARN ';
    const locationParts: string[] = [];
    if (diag.nodeId) locationParts.push(`node:${diag.nodeId}`);
    if (diag.edgeId) locationParts.push(`edge:${diag.edgeId}`);
    if (diag.line !== undefined) locationParts.push(`line:${diag.line}`);
    const suffix = locationParts.length > 0 ? ` (${locationParts.join(', ')})` : '';
    return `  [${tag}] ${diag.message}${suffix}`;
  });
}

function collectNodes(category?: NodeCategory): NodeDefinition[] {
  if (category) {
    return listNodesByCategory(category);
  }
  return Object.values(NODE_REGISTRY);
}

function serializeNodeSummary(node: NodeDefinition) {
  return {
    type: node.type,
    label: node.label,
    category: node.category,
    description: node.description,
    requiresPass: Boolean(node.requiresPass),
    inputs: node.inputs.map((p) => ({ id: p.id, label: p.label, type: p.type })),
    outputs: node.outputs.map((p) => ({ id: p.id, label: p.label, type: p.type })),
    params: node.params.map((p) => ({ id: p.id, label: p.label, type: p.type })),
  };
}

function handleListNodes(positionals: string[], flags: Map<string, string | boolean>): number {
  if (!assertAllowedFlags(flags, ['category', 'json'], 'list-nodes')) {
    return EXIT_USAGE;
  }
  if (positionals.length > 0) {
    console.error(`Error: Unexpected argument "${positionals[0]}" for "list-nodes".`);
    return EXIT_USAGE;
  }

  const catFlag = getStringFlag(flags, 'category');
  if (catFlag.invalid) {
    console.error(`Error: "--category" requires a value (${VALID_CATEGORIES.join(', ')}).`);
    return EXIT_USAGE;
  }

  let category: NodeCategory | undefined;
  if (catFlag.present && catFlag.value) {
    if (!VALID_CATEGORIES.includes(catFlag.value as NodeCategory)) {
      console.error(
        `Error: Unknown category "${catFlag.value}". Valid categories: ${VALID_CATEGORIES.join(', ')}.`
      );
      return EXIT_USAGE;
    }
    category = catFlag.value as NodeCategory;
  }

  const nodes = collectNodes(category);
  if (isJsonFlag(flags)) {
    printJson({
      count: nodes.length,
      category: category ?? null,
      nodes: nodes.map(serializeNodeSummary),
    });
    return EXIT_OK;
  }

  if (nodes.length === 0) {
    console.log('No nodes found.');
    return EXIT_OK;
  }

  const groupedByCat = new Map<NodeCategory, NodeDefinition[]>();
  for (const node of nodes) {
    const existing = groupedByCat.get(node.category) ?? [];
    existing.push(node);
    groupedByCat.set(node.category, existing);
  }

  const lines: string[] = [];
  for (const cat of VALID_CATEGORIES) {
    const list = groupedByCat.get(cat);
    if (!list || list.length === 0) continue;
    const meta = CATEGORY_META[cat];
    lines.push(`${meta.label} (${cat}) - ${list.length}`);
    for (const node of list) {
      const passTag = node.requiresPass ? ' [multi-pass]' : '';
      lines.push(`  ${node.type.padEnd(20)} ${node.label}${passTag} — ${node.description}`);
    }
    lines.push('');
  }
  lines.push(`Total nodes: ${nodes.length}`);
  console.log(lines.join('\n'));
  return EXIT_OK;
}

function handlePresets(positionals: string[], flags: Map<string, string | boolean>): number {
  if (!assertAllowedFlags(flags, ['export', 'out', 'json'], 'presets')) {
    return EXIT_USAGE;
  }
  if (positionals.length > 0) {
    console.error(`Error: Unexpected argument "${positionals[0]}" for "presets".`);
    return EXIT_USAGE;
  }

  const exportFlag = getStringFlag(flags, 'export');
  const outFlag = getStringFlag(flags, 'out');
  const json = isJsonFlag(flags);

  if (exportFlag.invalid) {
    console.error('Error: "--export" requires a preset ID.');
    return EXIT_USAGE;
  }
  if (outFlag.invalid) {
    console.error('Error: "--out" requires an output file path.');
    return EXIT_USAGE;
  }
  if (outFlag.present && !exportFlag.present) {
    console.error('Error: "--out" can only be used together with "--export <presetId>".');
    return EXIT_USAGE;
  }

  if (exportFlag.present && exportFlag.value) {
    if (!outFlag.present || !outFlag.value) {
      console.error('Error: "--export <presetId>" requires "--out <file>".');
      return EXIT_USAGE;
    }
    const preset = getPresetById(exportFlag.value);
    if (!preset) {
      const msg = `Preset not found: "${exportFlag.value}". Run "shaderloom presets" to list available IDs.`;
      if (json) {
        printJson({ ok: false, error: msg });
      } else {
        console.error(`Error: ${msg}`);
      }
      return EXIT_ERROR;
    }

    const serialized = serializeGraph(preset.graph);
    const writeRes = writeTextFile(outFlag.value, serialized);
    if (writeRes.error) {
      if (json) {
        printJson({ ok: false, error: writeRes.error });
      } else {
        console.error(`Error: ${writeRes.error}`);
      }
      return EXIT_ERROR;
    }

    if (json) {
      printJson({
        ok: true,
        presetId: preset.id,
        name: preset.name,
        outputPath: outFlag.value,
        nodeCount: preset.graph.nodes.length,
        edgeCount: preset.graph.edges.length,
      });
    } else {
      console.log(
        `Exported preset "${preset.name}" (${preset.id}) to ${outFlag.value} (${preset.graph.nodes.length} nodes, ${preset.graph.edges.length} edges).`
      );
    }
    return EXIT_OK;
  }

  if (json) {
    printJson({
      count: PRESETS.length,
      presets: PRESETS.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        description: p.description,
        nodeCount: p.graph.nodes.length,
        edgeCount: p.graph.edges.length,
      })),
    });
    return EXIT_OK;
  }

  const lines: string[] = [`Built-in Presets (${PRESETS.length}):`];
  for (const preset of PRESETS) {
    lines.push(
      `  ${preset.id.padEnd(26)} ${preset.name} [${preset.category}] — ${preset.description}`
    );
  }
  console.log(lines.join('\n'));
  return EXIT_OK;
}

function handleValidate(positionals: string[], flags: Map<string, string | boolean>): number {
  if (!assertAllowedFlags(flags, ['json'], 'validate')) {
    return EXIT_USAGE;
  }
  if (positionals.length !== 1) {
    console.error('Error: "validate" requires exactly one <file.shaderloom.json> argument.');
    return EXIT_USAGE;
  }

  const filePath = positionals[0];
  const json = isJsonFlag(flags);
  const loaded = loadGraphFromFile(filePath);
  if (!loaded.graph) {
    if (json) {
      printJson({ ok: false, file: filePath, error: loaded.error });
    } else {
      console.error(`Error: ${loaded.error}`);
    }
    return EXIT_ERROR;
  }

  const result = compileGraph(loaded.graph, 'webgl2');
  const errorCount = result.diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = result.diagnostics.filter((d) => d.severity === 'warning').length;

  if (json) {
    printJson({
      ok: result.ok,
      file: filePath,
      name: loaded.graph.name,
      stats: result.stats,
      errorCount,
      warningCount,
      diagnostics: result.diagnostics,
    });
    return result.ok ? EXIT_OK : EXIT_ERROR;
  }

  if (result.ok) {
    console.log(
      `OK: "${loaded.graph.name}" is valid (${result.stats.activeNodes}/${result.stats.totalNodes} active nodes, ${result.stats.passCount} pass(es), ${warningCount} warning(s)).`
    );
  } else {
    console.error(
      `FAILED: "${loaded.graph.name}" has ${errorCount} error(s) and ${warningCount} warning(s).`
    );
  }
  if (result.diagnostics.length > 0) {
    const out = formatDiagnostics(result.diagnostics).join('\n');
    if (result.ok) {
      console.log(out);
    } else {
      console.error(out);
    }
  }
  return result.ok ? EXIT_OK : EXIT_ERROR;
}

function summarizePbrOutputs(result: CompileResult): Record<string, number> {
  const summary: Record<string, number> = {};
  for (const channel of PBR_CHANNELS) {
    const passIndex = result.pbrOutputs[channel];
    if (passIndex !== undefined) {
      summary[channel] = passIndex;
    }
  }
  return summary;
}

function handleInspect(positionals: string[], flags: Map<string, string | boolean>): number {
  if (!assertAllowedFlags(flags, ['json'], 'inspect')) {
    return EXIT_USAGE;
  }
  if (positionals.length !== 1) {
    console.error('Error: "inspect" requires exactly one <file.shaderloom.json> argument.');
    return EXIT_USAGE;
  }

  const filePath = positionals[0];
  const json = isJsonFlag(flags);
  const loaded = loadGraphFromFile(filePath);
  if (!loaded.graph) {
    if (json) {
      printJson({ ok: false, file: filePath, error: loaded.error });
    } else {
      console.error(`Error: ${loaded.error}`);
    }
    return EXIT_ERROR;
  }

  const result = compileGraph(loaded.graph, 'webgl2');
  const pbrOutputs = summarizePbrOutputs(result);
  const connectedPbrChannels = Object.keys(pbrOutputs);

  if (json) {
    printJson({
      ok: result.ok,
      file: filePath,
      id: loaded.graph.id,
      name: loaded.graph.name,
      description: loaded.graph.description ?? null,
      edgeCount: loaded.graph.edges.length,
      stats: result.stats,
      pbrOutputs,
      passes: result.passes.map((p) => ({
        index: p.index,
        id: p.id,
        label: p.label,
        nodeId: p.nodeId,
        channel: p.channel ?? 'final',
        wrapMode: p.wrapMode,
        uniformCount: p.uniforms.length,
        inputPasses: p.inputPasses,
      })),
      diagnostics: result.diagnostics,
    });
    return EXIT_OK;
  }

  const lines: string[] = [
    `Graph: ${loaded.graph.name} (${loaded.graph.id})`,
    `Status: ${result.ok ? 'valid' : 'errors detected'}`,
    `Nodes: ${result.stats.activeNodes} active / ${result.stats.totalNodes} total`,
    `Edges: ${loaded.graph.edges.length}`,
    `Passes: ${result.stats.passCount}`,
    `Uniforms: ${result.stats.uniformCount}`,
    `PBR Outputs: ${
      connectedPbrChannels.length > 0
        ? connectedPbrChannels.map((c) => `${c} (pass ${pbrOutputs[c]})`).join(', ')
        : 'none connected'
    }`,
  ];

  if (result.passes.length > 0) {
    lines.push('', 'Render Passes:');
    for (const pass of result.passes) {
      const channel = pass.channel ?? 'final';
      lines.push(
        `  [${pass.index}] ${pass.label} (channel: ${channel}, wrap: ${pass.wrapMode}, uniforms: ${pass.uniforms.length})`
      );
    }
  }

  if (result.diagnostics.length > 0) {
    lines.push('', 'Diagnostics:');
    lines.push(...formatDiagnostics(result.diagnostics));
  }

  console.log(lines.join('\n'));
  return EXIT_OK;
}

function handleCompile(positionals: string[], flags: Map<string, string | boolean>): number {
  if (!assertAllowedFlags(flags, ['target', 'out', 'json'], 'compile')) {
    return EXIT_USAGE;
  }
  if (positionals.length !== 1) {
    console.error('Error: "compile" requires exactly one <file.shaderloom.json> argument.');
    return EXIT_USAGE;
  }

  const targetFlag = getStringFlag(flags, 'target');
  if (targetFlag.invalid) {
    console.error(`Error: "--target" requires a value (${VALID_TARGETS.join(' | ')}).`);
    return EXIT_USAGE;
  }
  const target: CompileTarget = (targetFlag.value ?? 'webgl2') as CompileTarget;
  if (!VALID_TARGETS.includes(target)) {
    console.error(
      `Error: Invalid target "${target}". Valid targets: ${VALID_TARGETS.join(', ')}.`
    );
    return EXIT_USAGE;
  }

  const outFlag = getStringFlag(flags, 'out');
  if (outFlag.invalid) {
    console.error('Error: "--out" requires an output file path.');
    return EXIT_USAGE;
  }

  const filePath = positionals[0];
  const json = isJsonFlag(flags);
  const loaded = loadGraphFromFile(filePath);
  if (!loaded.graph) {
    if (json) {
      printJson({ ok: false, file: filePath, target, error: loaded.error });
    } else {
      console.error(`Error: ${loaded.error}`);
    }
    return EXIT_ERROR;
  }

  const result = compileGraph(loaded.graph, target);
  if (!result.ok) {
    if (json) {
      printJson({
        ok: false,
        file: filePath,
        target,
        stats: result.stats,
        diagnostics: result.diagnostics,
      });
    } else {
      console.error(`Compilation failed for "${loaded.graph.name}" (target: ${target}):`);
      console.error(formatDiagnostics(result.diagnostics).join('\n'));
    }
    return EXIT_ERROR;
  }

  if (outFlag.present && outFlag.value) {
    const writeRes = writeTextFile(outFlag.value, result.combinedSource);
    if (writeRes.error) {
      if (json) {
        printJson({ ok: false, file: filePath, target, error: writeRes.error });
      } else {
        console.error(`Error: ${writeRes.error}`);
      }
      return EXIT_ERROR;
    }

    if (json) {
      printJson({
        ok: true,
        file: filePath,
        target,
        outputPath: outFlag.value,
        stats: result.stats,
        pbrOutputs: summarizePbrOutputs(result),
        diagnostics: result.diagnostics,
      });
    } else {
      console.log(
        `Compiled "${loaded.graph.name}" (${target}) -> ${outFlag.value} (${result.stats.passCount} pass(es), ${result.stats.activeNodes}/${result.stats.totalNodes} active nodes).`
      );
      if (result.diagnostics.length > 0) {
        console.log(formatDiagnostics(result.diagnostics).join('\n'));
      }
    }
    return EXIT_OK;
  }

  if (json) {
    printJson({
      ok: true,
      file: filePath,
      target,
      stats: result.stats,
      pbrOutputs: summarizePbrOutputs(result),
      diagnostics: result.diagnostics,
      source: result.combinedSource,
    });
    return EXIT_OK;
  }

  if (result.diagnostics.length > 0) {
    console.error(formatDiagnostics(result.diagnostics).join('\n'));
  }
  process.stdout.write(result.combinedSource);
  if (!result.combinedSource.endsWith('\n')) {
    process.stdout.write('\n');
  }
  return EXIT_OK;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

function roundMetric(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function handleBenchmark(positionals: string[], flags: Map<string, string | boolean>): number {
  if (!assertAllowedFlags(flags, ['iterations', 'target', 'json'], 'benchmark')) {
    return EXIT_USAGE;
  }
  if (positionals.length !== 1) {
    console.error('Error: "benchmark" requires exactly one <file.shaderloom.json> argument.');
    return EXIT_USAGE;
  }

  const iterFlag = getStringFlag(flags, 'iterations');
  if (iterFlag.invalid) {
    console.error(
      `Error: "--iterations" requires an integer between ${MIN_BENCHMARK_ITERATIONS} and ${MAX_BENCHMARK_ITERATIONS}.`
    );
    return EXIT_USAGE;
  }
  let iterations = DEFAULT_BENCHMARK_ITERATIONS;
  if (iterFlag.present && iterFlag.value !== undefined) {
    if (!/^\d+$/.test(iterFlag.value.trim())) {
      console.error(
        `Error: Invalid "--iterations" value "${iterFlag.value}". Expected an integer between ${MIN_BENCHMARK_ITERATIONS} and ${MAX_BENCHMARK_ITERATIONS}.`
      );
      return EXIT_USAGE;
    }
    const parsed = Number(iterFlag.value.trim());
    if (
      !Number.isSafeInteger(parsed) ||
      parsed < MIN_BENCHMARK_ITERATIONS ||
      parsed > MAX_BENCHMARK_ITERATIONS
    ) {
      console.error(
        `Error: "--iterations" must be between ${MIN_BENCHMARK_ITERATIONS} and ${MAX_BENCHMARK_ITERATIONS} (received ${iterFlag.value}).`
      );
      return EXIT_USAGE;
    }
    iterations = parsed;
  }

  const targetFlag = getStringFlag(flags, 'target');
  if (targetFlag.invalid) {
    console.error(`Error: "--target" requires a value (${VALID_TARGETS.join(' | ')}).`);
    return EXIT_USAGE;
  }
  const target: CompileTarget = (targetFlag.value ?? 'webgl2') as CompileTarget;
  if (!VALID_TARGETS.includes(target)) {
    console.error(
      `Error: Invalid target "${target}". Valid targets: ${VALID_TARGETS.join(', ')}.`
    );
    return EXIT_USAGE;
  }

  const filePath = positionals[0];
  const json = isJsonFlag(flags);
  const loaded = loadGraphFromFile(filePath);
  if (!loaded.graph) {
    if (json) {
      printJson({ ok: false, file: filePath, target, error: loaded.error });
    } else {
      console.error(`Error: ${loaded.error}`);
    }
    return EXIT_ERROR;
  }

  const graph = loaded.graph;

  // Warm up JIT/module caches before timing.
  let lastResult: CompileResult | undefined;
  for (let i = 0; i < BENCHMARK_WARMUP_ITERATIONS; i++) {
    const warmup = compileGraph(graph, target);
    if (!warmup.ok) {
      if (json) {
        printJson({
          ok: false,
          file: filePath,
          target,
          iterations,
          stats: warmup.stats,
          diagnostics: warmup.diagnostics,
        });
      } else {
        console.error(`Benchmark failed during validation for "${graph.name}" (target: ${target}):`);
        console.error(formatDiagnostics(warmup.diagnostics).join('\n'));
      }
      return EXIT_ERROR;
    }
    lastResult = warmup;
  }

  const samplesMs: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const startNs = process.hrtime.bigint();
    const res = compileGraph(graph, target);
    const endNs = process.hrtime.bigint();
    if (!res.ok) {
      if (json) {
        printJson({
          ok: false,
          file: filePath,
          target,
          iterations,
          stats: res.stats,
          diagnostics: res.diagnostics,
        });
      } else {
        console.error(`Benchmark compilation failed on iteration ${i + 1}:`);
        console.error(formatDiagnostics(res.diagnostics).join('\n'));
      }
      return EXIT_ERROR;
    }
    lastResult = res;
    samplesMs.push(Number(endNs - startNs) / 1_000_000);
  }

  const sorted = [...samplesMs].sort((a, b) => a - b);
  const totalMs = samplesMs.reduce((sum, value) => sum + value, 0);
  const avgRaw = totalMs / iterations;
  const minMs = roundMetric(sorted[0], 4);
  const avgMs = roundMetric(avgRaw, 4);
  const p50Ms = roundMetric(percentile(sorted, 50), 4);
  const p95Ms = roundMetric(percentile(sorted, 95), 4);
  const maxMs = roundMetric(sorted[sorted.length - 1], 4);
  const compilesPerSec = avgRaw > 0 ? roundMetric(1000 / avgRaw, 2) : 0;

  const stats = lastResult!.stats;
  if (json) {
    printJson({
      ok: true,
      file: filePath,
      name: graph.name,
      target,
      iterations,
      minMs,
      avgMs,
      p50Ms,
      p95Ms,
      maxMs,
      compilesPerSec,
      activeNodes: stats.activeNodes,
      totalNodes: stats.totalNodes,
      passCount: stats.passCount,
      uniformCount: stats.uniformCount,
    });
    return EXIT_OK;
  }

  const lines = [
    `Benchmark: ${graph.name} (${target}, ${iterations} iterations, ${BENCHMARK_WARMUP_ITERATIONS} warmup)`,
    `Graph: ${stats.activeNodes}/${stats.totalNodes} active nodes, ${stats.passCount} pass(es), ${stats.uniformCount} uniform(s)`,
    `Latency (ms): min=${minMs.toFixed(4)}  avg=${avgMs.toFixed(4)}  p50=${p50Ms.toFixed(4)}  p95=${p95Ms.toFixed(4)}  max=${maxMs.toFixed(4)}`,
    `Throughput: ${compilesPerSec.toFixed(2)} compiles/sec`,
  ];
  console.log(lines.join('\n'));
  return EXIT_OK;
}

function main(): number {
  const { positionals, flags } = parseArgs(process.argv.slice(2));

  if (flags.get('help') === true || positionals[0] === 'help') {
    console.log(formatHelp());
    return EXIT_OK;
  }

  const command = positionals[0];
  if (!command) {
    console.error('Error: Missing command.\n');
    console.error(formatHelp());
    return EXIT_USAGE;
  }

  const rest = positionals.slice(1);
  switch (command) {
    case 'list-nodes':
      return handleListNodes(rest, flags);
    case 'presets':
      return handlePresets(rest, flags);
    case 'validate':
      return handleValidate(rest, flags);
    case 'inspect':
      return handleInspect(rest, flags);
    case 'compile':
      return handleCompile(rest, flags);
    case 'benchmark':
      return handleBenchmark(rest, flags);
    default:
      console.error(`Error: Unknown command "${command}".\n`);
      console.error(formatHelp());
      return EXIT_USAGE;
  }
}

process.exitCode = main();
