import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { PbrChannel } from '@/core/types';
import { WebGL2Engine } from '@/renderer/WebGL2Engine';
import { type AspectMode, useStudioStore } from '@/store/useStudioStore';

const CHANNELS: Array<{ id: PbrChannel; label: string }> = [
  { id: 'final', label: 'Final' },
  { id: 'albedo', label: 'Albedo' },
  { id: 'normal', label: 'Normal' },
  { id: 'roughness', label: 'Roughness' },
  { id: 'height', label: 'Height' },
];

const ASPECT_OPTIONS: Array<{ id: AspectMode; label: string }> = [
  { id: 'fill', label: 'Fill' },
  { id: '1:1', label: '1:1' },
  { id: '16:9', label: '16:9' },
];

interface PreviewViewportProps {
  onEngineReady: (engine: WebGL2Engine | null) => void;
}

export const PreviewViewport: React.FC<PreviewViewportProps> = ({ onEngineReady }) => {
  const compileResult = useStudioStore((s) => s.compileResult);
  const activeChannel = useStudioStore((s) => s.activeChannel);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const aspectMode = useStudioStore((s) => s.aspectMode);
  const telemetry = useStudioStore((s) => s.telemetry);
  const uploadedImages = useStudioStore((s) => s.uploadedImages);
  const contextLost = useStudioStore((s) => s.contextLost);

  const setActiveChannel = useStudioStore((s) => s.setActiveChannel);
  const setPlaying = useStudioStore((s) => s.setPlaying);
  const setAspectMode = useStudioStore((s) => s.setAspectMode);
  const setRuntimeDiagnostics = useStudioStore((s) => s.setRuntimeDiagnostics);
  const setTelemetry = useStudioStore((s) => s.setTelemetry);
  const setContextLost = useStudioStore((s) => s.setContextLost);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WebGL2Engine | null>(null);
  const uploadedRef = useRef<Record<string, string>>({});

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Initialize WebGL2Engine once on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new WebGL2Engine(canvas, {
      onDiagnostics: (diags) => setRuntimeDiagnostics(diags),
      onTelemetry: (stats) => setTelemetry(stats),
      onContextLost: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;
    onEngineReady(engine);

    const state = useStudioStore.getState();
    engine.setCompileResult(state.compileResult);
    engine.setPlaying(state.isPlaying);
    engine.setChannel(state.activeChannel);

    return () => {
      engine.dispose();
      engineRef.current = null;
      onEngineReady(null);
      uploadedRef.current = {};
    };
  }, [onEngineReady, setRuntimeDiagnostics, setTelemetry, setContextLost]);

  // Push compile updates immediately
  useEffect(() => {
    engineRef.current?.setCompileResult(compileResult);
  }, [compileResult]);

  // Sync play/pause
  useEffect(() => {
    engineRef.current?.setPlaying(isPlaying);
  }, [isPlaying]);

  // Sync PBR channel
  useEffect(() => {
    engineRef.current?.setChannel(activeChannel);
  }, [activeChannel]);

  // Forward uploaded images into engine textures
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    for (const [nodeId, info] of Object.entries(uploadedImages)) {
      if (uploadedRef.current[nodeId] === info.dataUrl) continue;
      uploadedRef.current[nodeId] = info.dataUrl;
      const img = new Image();
      img.onload = () => {
        engineRef.current?.uploadImageTexture(nodeId, img);
      };
      img.src = info.dataUrl;
    }
  }, [uploadedImages]);

  // Fullscreen change listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in headless or embedded views
    }
  };

  const handleResetTime = () => {
    engineRef.current?.resetTime();
  };

  const frameClass =
    aspectMode === '1:1'
      ? 'aspect-square h-full max-w-full'
      : aspectMode === '16:9'
        ? 'aspect-video w-full max-h-full'
        : 'h-full w-full';

  return (
    <section
      ref={containerRef}
      className="flex h-full min-h-0 flex-col bg-[#080a0f]"
    >
      {/* Preview Controls & PBR Channel Strip */}
      <div className="shrink-0 border-b border-slate-400/12 bg-[#0d1119]">
        {/* Row 1: Label + Aspect + Playback */}
        <div className="flex h-8 items-center justify-between gap-2 px-2.5">
          <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Live Preview
          </span>

          <div className="flex shrink-0 items-center gap-1">
            <div className="flex items-center rounded-md border border-slate-400/15 bg-[#090c13] p-0.5">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAspectMode(opt.id)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                    aspectMode === opt.id
                      ? 'bg-slate-400/20 text-slate-100'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPlaying(!isPlaying)}
              title={isPlaying ? 'Pause shader animation' : 'Play shader animation'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#121824] text-slate-300 transition hover:border-slate-400/35 hover:text-white"
            >
              {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            </button>

            <button
              type="button"
              onClick={handleResetTime}
              title="Reset shader time to 0"
              aria-label="Reset time"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#121824] text-slate-300 transition hover:border-slate-400/35 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
              aria-label="Toggle fullscreen"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#121824] text-slate-300 transition hover:border-slate-400/35 hover:text-white"
            >
              {isFullscreen ? (
                <Minimize className="h-3 w-3" />
              ) : (
                <Maximize className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Full-width PBR Channel Tabs */}
        <div className="flex h-8 items-center gap-1 border-t border-slate-400/10 bg-[#0b0f17] px-2">
          {CHANNELS.map((ch) => {
            const connected =
              ch.id === 'final' || compileResult.pbrOutputs[ch.id] !== undefined;
            const active = activeChannel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                disabled={!connected}
                onClick={() => setActiveChannel(ch.id)}
                title={
                  connected
                    ? `Preview ${ch.label} channel`
                    : 'Wire into Main Output to enable'
                }
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                    : connected
                      ? 'text-slate-300 hover:bg-slate-400/10 hover:text-white'
                      : 'cursor-not-allowed text-slate-600'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    active
                      ? 'bg-sky-400'
                      : connected
                        ? 'bg-emerald-400/80'
                        : 'bg-slate-700'
                  }`}
                />
                <span className="truncate">{ch.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live WebGL2 Canvas Frame */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#05070a] p-2">
        <div
          className={`relative flex items-center justify-center overflow-hidden rounded-lg border border-slate-400/15 bg-[#090b10] shadow-inner ${frameClass}`}
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
          />

          {/* Context lost overlay */}
          {contextLost && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#090b10]/90 p-4 text-center backdrop-blur-sm">
              <AlertTriangle className="h-6 w-6 text-amber-400" />
              <p className="text-xs font-semibold text-slate-100">
                WebGL2 GPU Context Lost
              </p>
              <p className="max-w-xs text-[11px] text-slate-400">
                Your browser paused graphics rendering temporarily. Recovery will resume automatically when available.
              </p>
            </div>
          )}

          {/* Subtle translucent bottom HUD */}
          <div className="pointer-events-none absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur-md">
              <span className={telemetry.fps >= 45 ? 'text-emerald-300' : 'text-amber-300'}>
                {telemetry.fps > 0 ? `${Math.round(telemetry.fps)} FPS` : '-- FPS'}
              </span>
              <span className="text-slate-600">·</span>
              <span>{telemetry.frameMs > 0 ? `${telemetry.frameMs.toFixed(1)} ms` : '-- ms'}</span>
              <span className="text-slate-600">·</span>
              <span>
                {telemetry.width > 0 ? `${telemetry.width}×${telemetry.height}` : '--'}
              </span>
            </div>
            <div className="rounded-full border border-white/10 bg-black/55 px-2.5 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-md">
              {compileResult.stats.passCount}p · {compileResult.stats.activeNodes}/
              {compileResult.stats.totalNodes} nodes
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
