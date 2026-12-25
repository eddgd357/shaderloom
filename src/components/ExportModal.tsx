import React, { useId, useRef, useState } from 'react';
import {
  Camera,
  Code2,
  Download,
  FileCode,
  FileJson,
  Film,
  Layers,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { PbrChannel } from '@/core/types';
import { compileGraph } from '@/core/compiler/glslCompiler';
import { deserializeGraph } from '@/core/serialization';
import type { WebGL2Engine } from '@/renderer/WebGL2Engine';
import {
  exportGlslSource,
  exportPbrZipPack,
  exportPngSnapshot,
  exportProjectJson,
  exportStandaloneHtml,
  exportVideoRecording,
} from '@/export/exportManager';
import { isVideoRecordingSupported } from '@/export/videoExporter';
import { useStudioStore } from '@/store/useStudioStore';
import { ModalDialog } from './ModalDialog';

interface ExportModalProps {
  engine: WebGL2Engine | null;
  canvas?: HTMLCanvasElement | null;
}

const SIZES = [512, 1024, 2048] as const;
const VIDEO_DURATIONS = [3, 5, 8] as const;
const PBR_MAPS: Array<{ id: Exclude<PbrChannel, 'final'>; label: string }> = [
  { id: 'albedo', label: 'Albedo' },
  { id: 'normal', label: 'Normal' },
  { id: 'roughness', label: 'Roughness' },
  { id: 'height', label: 'Height' },
];

export const ExportModal: React.FC<ExportModalProps> = ({ engine, canvas = null }) => {
  const open = useStudioStore((s) => s.exportOpen);
  const setOpen = useStudioStore((s) => s.setExportOpen);
  const graph = useStudioStore((s) => s.graph);
  const compileResult = useStudioStore((s) => s.compileResult);
  const activeChannel = useStudioStore((s) => s.activeChannel);
  const importGraph = useStudioStore((s) => s.importGraph);
  const addToast = useStudioStore((s) => s.addToast);

  const [pngSize, setPngSize] = useState<number>(1024);
  const [pbrSize, setPbrSize] = useState<number>(1024);
  const [videoDuration, setVideoDuration] = useState<number>(5);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  const videoSupported = isVideoRecordingSupported();

  const safeName =
    (graph.name || 'shaderloom-material')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'shaderloom';

  const runTask = async (
    taskId: string,
    fn: () => Promise<unknown> | unknown,
    successMsg: string
  ) => {
    setBusyTask(taskId);
    try {
      await fn();
      addToast(successMsg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      addToast(msg, 'error');
    } finally {
      setBusyTask(null);
    }
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const parsed = deserializeGraph(text);
        importGraph(parsed, file.name);
        setOpen(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not import project file.';
        addToast(msg, 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => setOpen(false)}
      ariaLabelledBy={titleId}
      initialFocusRef={closeBtnRef}
      className="max-h-[86vh] w-[calc(100vw-2rem)] max-w-2xl rounded-2xl border border-slate-400/20 bg-[#0e121a] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-400/12 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <Download className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-sm font-semibold text-slate-100">
              Export Studio Output
            </h1>
            <p className="text-[11px] text-slate-400">
              Download textures, standalone runners, shader code, or project backups
            </p>
          </div>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          autoFocus
          onClick={() => setOpen(false)}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-400/10 hover:text-slate-100"
          aria-label="Close export dialog"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2">
        {/* 1. PNG Snapshot */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-400/15 bg-[#121824] p-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-slate-100">PNG Snapshot</h2>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Render the active channel (
              <span className="font-medium text-sky-300 capitalize">{activeChannel}</span>) at
              crisp studio resolution.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1" role="group" aria-label="PNG resolution">
              {SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={pngSize === sz}
                  onClick={() => setPngSize(sz)}
                  className={`flex-1 rounded-md border py-1 font-mono text-[10px] font-medium transition ${
                    pngSize === sz
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                      : 'border-slate-400/15 bg-[#090d14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!engine || busyTask !== null}
              onClick={() => {
                if (!engine) return;
                runTask(
                  'png',
                  () => exportPngSnapshot(engine, safeName, pngSize, activeChannel),
                  `Saved ${pngSize}×${pngSize} PNG snapshot.`
                );
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 ring-1 ring-sky-400/40 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyTask === 'png' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Export PNG
            </button>
          </div>
        </div>

        {/* 2. PBR Texture Pack ZIP */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-400/15 bg-[#121824] p-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-slate-100">
                PBR Texture Pack (.zip)
              </h2>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Bundles Final + wired PBR maps and a{' '}
              <code className="font-mono text-slate-300">manifest.json</code> inside one ZIP
              archive.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {PBR_MAPS.map((m) => {
                const wired = compileResult.pbrOutputs[m.id] !== undefined;
                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      wired
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-400/10 text-slate-500'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        wired ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                    {m.label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1" role="group" aria-label="PBR texture size">
              {SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={pbrSize === sz}
                  onClick={() => setPbrSize(sz)}
                  className={`flex-1 rounded-md border py-1 font-mono text-[10px] font-medium transition ${
                    pbrSize === sz
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-400/15 bg-[#090d14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!engine || busyTask !== null}
              onClick={() => {
                if (!engine) return;
                runTask(
                  'pbr',
                  () => exportPbrZipPack(engine, compileResult, safeName, pbrSize),
                  `Exported ${pbrSize}px PBR texture pack ZIP.`
                );
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-200 ring-1 ring-emerald-400/40 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyTask === 'pbr' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Export PBR Pack
            </button>
          </div>
        </div>

        {/* 3. Standalone Offline HTML Runner */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-400/15 bg-[#121824] p-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <FileCode className="h-4 w-4 text-violet-400" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-slate-100">
                Standalone Offline HTML
              </h2>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Single self-contained WebGL2 HTML page that plays your animated shader directly in
              any browser.
            </p>
          </div>
          <button
            type="button"
            disabled={busyTask !== null}
            onClick={() =>
              runTask(
                'html',
                () => exportStandaloneHtml(compileResult, safeName),
                'Downloaded standalone HTML shader runner.'
              )
            }
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-500/20 px-3 py-1.5 text-xs font-medium text-violet-200 ring-1 ring-violet-400/40 transition hover:bg-violet-500/30 disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .html Runner
          </button>
        </div>

        {/* 4. GLSL Source Export */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-400/15 bg-[#121824] p-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-slate-100">
                GLSL Shader Source (.glsl)
              </h2>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Download clean generated fragment code targeting WebGL2 ES 3.00 or Shadertoy.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busyTask !== null}
              onClick={() =>
                runTask(
                  'glsl-wgl2',
                  () => exportGlslSource(compileResult, safeName, 'webgl2'),
                  'Downloaded WebGL2 ES 3.00 shader source.'
                )
              }
              className="flex items-center justify-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-45"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              WebGL2
            </button>
            <button
              type="button"
              disabled={busyTask !== null}
              onClick={() =>
                runTask(
                  'glsl-st',
                  () => {
                    const stResult = compileGraph(graph, 'shadertoy');
                    exportGlslSource(stResult, safeName, 'shadertoy');
                  },
                  'Downloaded Shadertoy-ready shader source.'
                )
              }
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-400/20 bg-[#090d14] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-amber-400/40 hover:text-amber-200 disabled:opacity-45"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              Shadertoy
            </button>
          </div>
        </div>

        {/* 5. Animated Video Loop (.webm) */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-400/15 bg-[#121824] p-4 sm:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                <h2 className="text-xs font-semibold text-slate-100">
                  Animated Video Loop (.webm)
                </h2>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                {videoSupported
                  ? 'Record a real-time animated WebM clip directly from the live preview canvas.'
                  : 'Video recording is not supported in this browser. Try Chrome, Edge, or Firefox.'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Video duration">
                {VIDEO_DURATIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={videoDuration === sec}
                    disabled={!videoSupported || busyTask !== null}
                    onClick={() => setVideoDuration(sec)}
                    className={`rounded-md border px-2 py-1 font-mono text-[10px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      videoDuration === sec
                        ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-400/15 bg-[#090d14] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!videoSupported || !canvas || busyTask !== null}
                onClick={() => {
                  if (!canvas) return;
                  setVideoProgress(0);
                  runTask(
                    'video',
                    async () => {
                      await exportVideoRecording(canvas, safeName, videoDuration, (pct) =>
                        setVideoProgress(Math.max(0, Math.min(100, pct)))
                      );
                      setVideoProgress(0);
                    },
                    `Saved ${videoDuration}s WebM video loop.`
                  );
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-200 ring-1 ring-cyan-400/40 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyTask === 'video' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {busyTask === 'video'
                  ? `Recording ${Math.round(videoProgress)}%`
                  : 'Record Video'}
              </button>
            </div>
          </div>

          {busyTask === 'video' && (
            <div className="space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#090d14]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-fuchsia-500 transition-[width] duration-100"
                  style={{ width: `${Math.round(videoProgress)}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[10px] text-slate-400">
                <span>Capturing live frames...</span>
                <span>{Math.round(videoProgress)}%</span>
              </div>
            </div>
          )}
        </div>

        {/* 6. Project Graph Export & Import */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-400/15 bg-[#121824] p-4 sm:col-span-2 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileJson className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-slate-100">
                Project Graph (.shaderloom.json)
              </h2>
            </div>
            <p className="text-[11px] text-slate-400">
              Save your full editable node graph locally or import an existing project file.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.shaderloom.json"
              className="hidden"
              onChange={(e) => {
                handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-[#090d14] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-300/40 hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import
            </button>
            <button
              type="button"
              onClick={() =>
                runTask(
                  'json',
                  () => exportProjectJson(graph),
                  'Saved .shaderloom.json project file.'
                )
              }
              className="flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export JSON
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
