import type {
  CompileResult,
  CompileTarget,
  PbrChannel,
  ShaderGraph,
} from '../core/types';
import type { WebGL2Engine } from '../renderer/WebGL2Engine';
import { generateStandaloneHtml } from './htmlExporter';
import { recordCanvasVideo } from './videoExporter';
import { createZip, type ZipEntry } from './zipWriter';

const PBR_BAKE_CHANNELS: ReadonlyArray<Exclude<PbrChannel, 'final'>> = [
  'albedo',
  'normal',
  'roughness',
  'height',
];

const UTF8_ENCODER = new TextEncoder();

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '');
  return cleaned || 'shaderloom-export';
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function downloadText(
  content: string,
  filename: string,
  mime = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mime });
  downloadBlob(blob, filename);
}

export async function exportPngSnapshot(
  engine: WebGL2Engine,
  name: string,
  size: number,
  channel: PbrChannel = 'final'
): Promise<void> {
  const safeName = sanitizeFilename(name);
  const resolution = Math.max(1, Math.round(size));
  const blob = await engine.renderToBlob(resolution, resolution, channel);
  const suffix = channel === 'final' ? '' : `-${channel}`;
  downloadBlob(blob, `${safeName}${suffix}-${resolution}x${resolution}.png`);
}

export async function exportPbrZipPack(
  engine: WebGL2Engine,
  compileResult: CompileResult,
  name: string,
  size: number
): Promise<string[]> {
  const safeName = sanitizeFilename(name);
  const resolution = Math.max(1, Math.round(size));
  const entries: ZipEntry[] = [];
  const channelFiles: Record<string, string> = {};

  const finalFilename = `${safeName}_final.png`;
  const finalBlob = await engine.renderToBlob(resolution, resolution, 'final');
  entries.push({
    name: finalFilename,
    data: new Uint8Array(await finalBlob.arrayBuffer()),
  });
  channelFiles.final = finalFilename;

  for (const channel of PBR_BAKE_CHANNELS) {
    const passIndex = compileResult.pbrOutputs[channel];
    if (passIndex === undefined) {
      continue;
    }
    const channelFilename = `${safeName}_${channel}.png`;
    const blob = await engine.renderToBlob(resolution, resolution, channel);
    entries.push({
      name: channelFilename,
      data: new Uint8Array(await blob.arrayBuffer()),
    });
    channelFiles[channel] = channelFilename;
  }

  const manifest = {
    generator: 'ShaderLoom',
    version: 1,
    name,
    target: compileResult.target,
    resolution: {
      width: resolution,
      height: resolution,
    },
    exportedAt: new Date().toISOString(),
    channels: channelFiles,
    stats: compileResult.stats,
  };

  entries.push({
    name: 'manifest.json',
    data: UTF8_ENCODER.encode(JSON.stringify(manifest, null, 2)),
  });

  const zipBytes = createZip(entries);
  const zipBuffer = new Uint8Array(zipBytes);
  const zipBlob = new Blob([zipBuffer], { type: 'application/zip' });
  downloadBlob(zipBlob, `${safeName}_pbr_${resolution}x${resolution}.zip`);

  return entries.map((entry) => entry.name);
}

export function exportStandaloneHtml(
  compileResult: CompileResult,
  name: string
): void {
  const safeName = sanitizeFilename(name);
  const html = generateStandaloneHtml(compileResult, name);
  downloadText(html, `${safeName}.html`, 'text/html;charset=utf-8');
}

export function exportGlslSource(
  compileResult: CompileResult,
  name: string,
  target: CompileTarget
): void {
  const safeName = sanitizeFilename(name);
  const filename = `${safeName}-${target}.glsl`;
  downloadText(compileResult.combinedSource, filename, 'text/plain;charset=utf-8');
}

export function exportProjectJson(graph: ShaderGraph): void {
  const safeName = sanitizeFilename(graph.name);
  const json = JSON.stringify(graph, null, 2);
  downloadText(json, `${safeName}.shaderloom.json`, 'application/json;charset=utf-8');
}

export async function exportVideoRecording(
  canvas: HTMLCanvasElement,
  name: string,
  durationSeconds: number,
  onProgress?: (pct: number) => void
): Promise<void> {
  const safeName = sanitizeFilename(name);
  const blob = await recordCanvasVideo(canvas, durationSeconds, onProgress);
  const roundedSeconds = Math.max(1, Math.round(durationSeconds));
  downloadBlob(blob, `${safeName}-${roundedSeconds}s.webm`);
}
