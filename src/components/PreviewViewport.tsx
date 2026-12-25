import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Focus,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
} from 'lucide-react';
import type { EnvironmentPreset, PbrChannel, PreviewMode } from '@/core/types';
import { WebGL2Engine } from '@/renderer/WebGL2Engine';
import { AudioReactiveEngine } from '@/audio/AudioReactiveEngine';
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

const PREVIEW_MODES: Array<{ id: PreviewMode; label: string }> = [
  { id: '2d', label: '2D' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'cube', label: 'Cube' },
  { id: 'torus', label: 'Torus' },
  { id: 'plane', label: 'Plane' },
];

const ENV_PRESETS: Array<{ id: EnvironmentPreset; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'cyber', label: 'Cyber' },
  { id: 'obsidian', label: 'Obsidian' },
];

const AUDIO_MODES: Array<{ id: 'off' | 'synth' | 'mic'; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'synth', label: 'Synth' },
  { id: 'mic', label: 'Mic' },
];

const SPECTRUM_BAR_COUNT = 12;

interface PreviewViewportProps {
  onEngineReady: (engine: WebGL2Engine | null, canvas: HTMLCanvasElement | null) => void;
}

export const PreviewViewport: React.FC<PreviewViewportProps> = ({ onEngineReady }) => {
  const compileResult = useStudioStore((s) => s.compileResult);
  const activeChannel = useStudioStore((s) => s.activeChannel);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const aspectMode = useStudioStore((s) => s.aspectMode);
  const telemetry = useStudioStore((s) => s.telemetry);
  const uploadedImages = useStudioStore((s) => s.uploadedImages);
  const contextLost = useStudioStore((s) => s.contextLost);
  const previewMode = useStudioStore((s) => s.previewMode);
  const environment = useStudioStore((s) => s.environment);
  const autoRotate = useStudioStore((s) => s.autoRotate);
  const displacementScale = useStudioStore((s) => s.displacementScale);
  const audioMode = useStudioStore((s) => s.audioMode);

  const setActiveChannel = useStudioStore((s) => s.setActiveChannel);
  const setPlaying = useStudioStore((s) => s.setPlaying);
  const setAspectMode = useStudioStore((s) => s.setAspectMode);
  const setRuntimeDiagnostics = useStudioStore((s) => s.setRuntimeDiagnostics);
  const setTelemetry = useStudioStore((s) => s.setTelemetry);
  const setContextLost = useStudioStore((s) => s.setContextLost);
  const setPreviewMode = useStudioStore((s) => s.setPreviewMode);
  const setEnvironment = useStudioStore((s) => s.setEnvironment);
  const setAutoRotate = useStudioStore((s) => s.setAutoRotate);
  const setDisplacementScale = useStudioStore((s) => s.setDisplacementScale);
  const setAudioMode = useStudioStore((s) => s.setAudioMode);
  const setAudioBands = useStudioStore((s) => s.setAudioBands);
  const addToast = useStudioStore((s) => s.addToast);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WebGL2Engine | null>(null);
  const audioEngineRef = useRef<AudioReactiveEngine | null>(null);
  const spectrumBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const uploadedRef = useRef<Record<string, string>>({});
  const orbitDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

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
    onEngineReady(engine, canvas);

    const state = useStudioStore.getState();
    engine.setCompileResult(state.compileResult);
    engine.setPlaying(state.isPlaying);
    engine.setChannel(state.activeChannel);
    engine.setPreviewMode(state.previewMode);
    engine.setEnvironment(state.environment);
    engine.setAutoRotate(state.autoRotate);
    engine.setDisplacementScale(state.displacementScale);

    return () => {
      engine.dispose();
      engineRef.current = null;
      onEngineReady(null, null);
      uploadedRef.current = {};
    };
  }, [onEngineReady, setRuntimeDiagnostics, setTelemetry, setContextLost]);

  // Initialize AudioReactiveEngine once on mount
  useEffect(() => {
    const audio = new AudioReactiveEngine();
    audioEngineRef.current = audio;
    return () => {
      audio.dispose();
      audioEngineRef.current = null;
    };
  }, []);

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

  // Sync 3D preview controls
  useEffect(() => {
    engineRef.current?.setPreviewMode(previewMode);
  }, [previewMode]);

  useEffect(() => {
    engineRef.current?.setEnvironment(environment);
  }, [environment]);

  useEffect(() => {
    engineRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  useEffect(() => {
    engineRef.current?.setDisplacementScale(displacementScale);
  }, [displacementScale]);

  // Sync Audio mode & pump live bands into WebGL2Engine + 12-bar DOM meter
  useEffect(() => {
    const audio = audioEngineRef.current;
    if (!audio) return;

    let cancelled = false;
    let rafId = 0;
    let lastStoreSync = 0;

    const zeroMeter = () => {
      for (let i = 0; i < SPECTRUM_BAR_COUNT; i += 1) {
        const el = spectrumBarRefs.current[i];
        if (el) {
          el.style.height = '18%';
          el.style.opacity = '0.35';
        }
      }
    };

    const startPump = () => {
      const tick = (now: number) => {
        if (cancelled) return;
        const bands = audio.getBands();
        engineRef.current?.setAudioBands(bands);

        const bins = bands.bins;
        for (let i = 0; i < SPECTRUM_BAR_COUNT; i += 1) {
          const el = spectrumBarRefs.current[i];
          if (!el) continue;
          const srcIdx =
            bins.length > 0
              ? Math.min(bins.length - 1, Math.floor((i / SPECTRUM_BAR_COUNT) * bins.length))
              : -1;
          const raw = srcIdx >= 0 ? bins[srcIdx] : 0;
          const v = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
          el.style.height = `${Math.round(16 + v * 84)}%`;
          el.style.opacity = `${(0.45 + v * 0.55).toFixed(2)}`;
        }

        if (now - lastStoreSync >= 140) {
          lastStoreSync = now;
          setAudioBands(bands);
        }

        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    };

    audio
      .setMode(audioMode)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          addToast(
            result.error || 'Could not start audio input. Switched back to Off.',
            'warning'
          );
          setAudioMode('off');
          zeroMeter();
          return;
        }
        if (audioMode === 'off') {
          const idleBands = {
            bass: 0,
            mid: 0,
            treble: 0,
            level: 0,
            bins: new Array<number>(SPECTRUM_BAR_COUNT).fill(0),
          };
          engineRef.current?.setAudioBands(idleBands);
          setAudioBands(idleBands);
          zeroMeter();
        } else {
          startPump();
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Could not start audio input. Switched back to Off.';
        addToast(message, 'warning');
        setAudioMode('off');
        zeroMeter();
      });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [audioMode, setAudioBands, setAudioMode, addToast]);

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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (previewMode === '2d' || e.button !== 0) return;
    orbitDragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!orbitDragRef.current.active || previewMode === '2d') return;
    const dx = e.clientX - orbitDragRef.current.lastX;
    const dy = e.clientY - orbitDragRef.current.lastY;
    orbitDragRef.current.lastX = e.clientX;
    orbitDragRef.current.lastY = e.clientY;
    engineRef.current?.orbitCamera(dx * 0.0085, dy * 0.0085);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!orbitDragRef.current.active) return;
    orbitDragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (previewMode === '2d') return;
    e.preventDefault();
    engineRef.current?.zoomCamera(e.deltaY * 0.0022);
  };

  const handleSelectPreviewMode = (mode: PreviewMode) => {
    setPreviewMode(mode);
    if (mode !== '2d' && activeChannel !== 'final') {
      setActiveChannel('final');
    }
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
      {/* Preview Controls, PBR Channel Strip & 3D/Audio Strip */}
      <div className="shrink-0 border-b border-slate-400/12 bg-[#0d1119]">
        {/* Row 1: Label + Aspect + Playback */}
        <div className="flex h-8 items-center justify-between gap-2 px-2.5">
          <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Live Preview
          </span>

          <div className="flex shrink-0 items-center gap-1">
            <div className="flex items-center rounded-md border border-slate-400/15 bg-[#090c13] p-0.5" role="group" aria-label="Preview aspect ratio">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={aspectMode === opt.id}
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
              {isPlaying ? (
                <Pause className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleResetTime}
              title="Reset shader time to 0"
              aria-label="Reset time"
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#121824] text-slate-300 transition hover:border-slate-400/35 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
              aria-label="Toggle fullscreen"
              aria-pressed={isFullscreen}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#121824] text-slate-300 transition hover:border-slate-400/35 hover:text-white"
            >
              {isFullscreen ? (
                <Minimize className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Maximize className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Full-width PBR Channel Tabs */}
        <div
          className="flex h-8 items-center gap-1 border-t border-slate-400/10 bg-[#0b0f17] px-2"
          role="group"
          aria-label="PBR output channel"
        >
          {CHANNELS.map((ch) => {
            const connected =
              ch.id === 'final' || compileResult.pbrOutputs[ch.id] !== undefined;
            const active = activeChannel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                disabled={!connected}
                aria-pressed={active}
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
                  aria-hidden="true"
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

        {/* Row 3: Compact 3D Mesh & Audio Reactive Strip */}
        <div className="flex h-8 items-center justify-between gap-2 overflow-x-auto border-t border-slate-400/10 bg-[#090d14] px-2">
          {/* 2D / 3D Mesh Mode */}
          <div
            className="flex shrink-0 items-center rounded-md border border-slate-400/15 bg-[#06090e] p-0.5"
            role="group"
            aria-label="Preview geometry mode"
          >
            {PREVIEW_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={previewMode === m.id}
                onClick={() => handleSelectPreviewMode(m.id)}
                title={
                  m.id === '2d'
                    ? '2D flat shader preview'
                    : `Preview material on 3D ${m.label}`
                }
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                  previewMode === m.id
                    ? 'bg-fuchsia-500/25 text-fuchsia-200 ring-1 ring-fuchsia-400/40'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Audio Reactive Pill + 12-Bar Live Spectrum Meter */}
          <div className="flex shrink-0 items-center gap-1.5">
            <div
              className="flex items-center gap-0.5 rounded-md border border-slate-400/15 bg-[#06090e] p-0.5"
              role="group"
              aria-label="Audio reactive source"
            >
              <Volume2
                aria-hidden="true"
                className={`mx-0.5 h-3 w-3 shrink-0 ${
                  audioMode === 'off' ? 'text-slate-600' : 'text-cyan-400'
                }`}
              />
              {AUDIO_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={audioMode === mode.id}
                  onClick={() => setAudioMode(mode.id)}
                  title={
                    mode.id === 'off'
                      ? 'Disable audio reactivity'
                      : mode.id === 'synth'
                        ? 'Built-in procedural beat synth'
                        : 'Live microphone audio input'
                  }
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                    audioMode === mode.id
                      ? mode.id === 'off'
                        ? 'bg-slate-400/20 text-slate-200'
                        : 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/40'
                      : 'text-slate-500 hover:text-slate-200'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {/* 12-bar live mini spectrum meter */}
            <div
              className="flex h-5 w-[44px] shrink-0 items-end justify-between gap-[1px] rounded border border-slate-400/12 bg-[#06090e] px-1 py-0.5"
              title="Live audio spectrum"
            >
              {Array.from({ length: SPECTRUM_BAR_COUNT }).map((_, i) => (
                <span
                  key={i}
                  ref={(el) => {
                    spectrumBarRefs.current[i] = el;
                  }}
                  style={{ height: '18%', opacity: 0.35 }}
                  className="block w-[2px] rounded-t-[1px] bg-gradient-to-t from-cyan-500 via-sky-400 to-fuchsia-400 transition-[height] duration-75"
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live WebGL2 Canvas Frame */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#05070a] p-2">
        <div
          className={`relative flex items-center justify-center overflow-hidden rounded-lg border border-slate-400/15 bg-[#090b10] shadow-inner ${frameClass}`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onWheel={handleCanvasWheel}
            className={`block h-full w-full ${
              previewMode !== '2d' ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
          />

          {/* Floating 3D Material Controls Pill */}
          {previewMode !== '2d' && (
            <div className="pointer-events-auto absolute top-2 left-2 flex flex-wrap items-center gap-1.5 rounded-full border border-white/12 bg-black/60 px-2.5 py-1 backdrop-blur-md">
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as EnvironmentPreset)}
                aria-label="3D environment lighting"
                className="bg-transparent text-[10px] font-medium text-slate-200 outline-none"
              >
                {ENV_PRESETS.map((env) => (
                  <option
                    key={env.id}
                    value={env.id}
                    className="bg-[#0e121a] text-slate-100"
                  >
                    {env.label}
                  </option>
                ))}
              </select>

              <span className="h-3 w-px bg-white/15" />

              <button
                type="button"
                onClick={() => setAutoRotate(!autoRotate)}
                title={autoRotate ? 'Pause 3D auto-rotate' : 'Enable 3D auto-rotate'}
                aria-label="Toggle auto-rotate"
                aria-pressed={autoRotate}
                className={`flex h-5 w-5 items-center justify-center rounded-full transition ${
                  autoRotate
                    ? 'bg-fuchsia-500/30 text-fuchsia-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
              </button>

              <span className="h-3 w-px bg-white/15" />

              <label
                className="flex items-center gap-1.5 text-[10px] text-slate-300"
                title={`Height displacement: ${displacementScale.toFixed(3)}`}
              >
                <span className="text-slate-400">Disp</span>
                <input
                  type="range"
                  min={0}
                  max={0.25}
                  step={0.005}
                  value={displacementScale}
                  aria-label="Height displacement"
                  onChange={(e) => setDisplacementScale(Number(e.target.value))}
                  className="sl-slider w-14 cursor-pointer"
                />
              </label>

              <span className="h-3 w-px bg-white/15" />

              <button
                type="button"
                onClick={() => engineRef.current?.resetCamera()}
                title="Reset 3D camera view"
                aria-label="Reset camera"
                className="flex h-5 w-5 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Focus className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Context lost overlay */}
          {contextLost && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#090b10]/90 p-4 text-center backdrop-blur-sm">
              <AlertTriangle className="h-6 w-6 text-amber-400" aria-hidden="true" />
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
