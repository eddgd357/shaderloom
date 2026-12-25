import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  CopyPlus,
  ImagePlus,
  LocateFixed,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  PORT_COLORS,
  type CompileTarget,
  type ParamSpec,
} from '@/core/types';
import { getNodeDefinition } from '@/core/nodes/registry';
import { type InspectorTab, useStudioStore } from '@/store/useStudioStore';
import { ColorRampEditor } from './ColorRampEditor';

function rgbToHex(rgb: unknown): string {
  if (!Array.isArray(rgb) || rgb.length < 3) return '#ffffff';
  const toHex = (c: number) =>
    Math.round(Math.max(0, Math.min(1, Number(c) || 0)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

// Lightweight pure-React GLSL ES 3.00 tokenizer (no external libs, no dangerouslySetInnerHTML)
const GLSL_KEYWORDS = new Set([
  'const',
  'uniform',
  'in',
  'out',
  'inout',
  'layout',
  'precision',
  'highp',
  'mediump',
  'lowp',
  'return',
  'if',
  'else',
  'for',
  'while',
  'do',
  'break',
  'continue',
  'discard',
  'struct',
  'true',
  'false',
]);

const GLSL_TYPES = new Set([
  'void',
  'bool',
  'int',
  'uint',
  'float',
  'vec2',
  'vec3',
  'vec4',
  'ivec2',
  'ivec3',
  'ivec4',
  'uvec2',
  'uvec3',
  'uvec4',
  'bvec2',
  'bvec3',
  'bvec4',
  'mat2',
  'mat3',
  'mat4',
  'sampler2D',
  'samplerCube',
]);

const GLSL_BUILTINS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'pow',
  'exp',
  'log',
  'sqrt',
  'inversesqrt',
  'abs',
  'sign',
  'floor',
  'ceil',
  'fract',
  'mod',
  'min',
  'max',
  'clamp',
  'mix',
  'step',
  'smoothstep',
  'length',
  'distance',
  'dot',
  'cross',
  'normalize',
  'reflect',
  'refract',
  'texture',
  'textureSize',
  'dFdx',
  'dFdy',
  'fwidth',
  'main',
  'mainImage',
]);

const GLSL_VARS = new Set([
  'gl_FragCoord',
  'gl_Position',
  'vUv',
  'uTime',
  'uResolution',
  'uMouse',
  'iTime',
  'iResolution',
  'iMouse',
  'fragColor',
  'fragCoord',
  'slOut',
]);

const TOKEN_REGEX =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|\b\d+(?:\.\d+)?(?:e[+-]?\d+)?f?\b|\b[A-Za-z_]\w*\b)/;

function renderHighlightedLine(line: string, lineKey: number): React.ReactNode {
  if (line.trimStart().startsWith('#')) {
    return (
      <span key={lineKey} className="text-fuchsia-300">
        {line}
      </span>
    );
  }

  const parts = line.split(TOKEN_REGEX);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('//') || part.startsWith('/*')) {
      return (
        <span key={idx} className="text-slate-500 italic">
          {part}
        </span>
      );
    }
    if (/^\d/.test(part)) {
      return (
        <span key={idx} className="text-amber-300">
          {part}
        </span>
      );
    }
    if (GLSL_KEYWORDS.has(part)) {
      return (
        <span key={idx} className="text-rose-300">
          {part}
        </span>
      );
    }
    if (GLSL_TYPES.has(part)) {
      return (
        <span key={idx} className="text-sky-300">
          {part}
        </span>
      );
    }
    if (GLSL_BUILTINS.has(part)) {
      return (
        <span key={idx} className="text-emerald-300">
          {part}
        </span>
      );
    }
    if (GLSL_VARS.has(part) || part.startsWith('u_pass_')) {
      return (
        <span key={idx} className="text-violet-300">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const InspectorPanel: React.FC = () => {
  const graph = useStudioStore((s) => s.graph);
  const selectedNodeIds = useStudioStore((s) => s.selectedNodeIds);
  const compileResult = useStudioStore((s) => s.compileResult);
  const shadertoySource = useStudioStore((s) => s.shadertoySource);
  const runtimeDiagnostics = useStudioStore((s) => s.runtimeDiagnostics);
  const inspectorTab = useStudioStore((s) => s.inspectorTab);
  const codeTarget = useStudioStore((s) => s.codeTarget);
  const activePresetId = useStudioStore((s) => s.activePresetId);
  const uploadedImages = useStudioStore((s) => s.uploadedImages);

  const setInspectorTab = useStudioStore((s) => s.setInspectorTab);
  const setCodeTarget = useStudioStore((s) => s.setCodeTarget);
  const updateNodeParam = useStudioStore((s) => s.updateNodeParam);
  const renameNode = useStudioStore((s) => s.renameNode);
  const duplicateSelected = useStudioStore((s) => s.duplicateSelected);
  const deleteSelected = useStudioStore((s) => s.deleteSelected);
  const selectNodes = useStudioStore((s) => s.selectNodes);
  const focusNode = useStudioStore((s) => s.focusNode);
  const registerImage = useStudioStore((s) => s.registerImage);
  const clearImage = useStudioStore((s) => s.clearImage);

  const [selectedPassIndex, setSelectedPassIndex] = useState<'combined' | number>('combined');
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allDiagnostics = useMemo(
    () => [...compileResult.diagnostics, ...runtimeDiagnostics],
    [compileResult.diagnostics, runtimeDiagnostics]
  );
  const errorCount = allDiagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = allDiagnostics.filter((d) => d.severity === 'warning').length;

  const selectedNode =
    selectedNodeIds.length === 1
      ? graph.nodes.find((n) => n.id === selectedNodeIds[0]) ?? null
      : null;
  const selectedDef = selectedNode ? getNodeDefinition(selectedNode.type) : null;

  const displayedCode = useMemo(() => {
    if (codeTarget === 'shadertoy') {
      return shadertoySource || compileResult.combinedSource;
    }
    if (
      typeof selectedPassIndex === 'number' &&
      compileResult.passes[selectedPassIndex]
    ) {
      return compileResult.passes[selectedPassIndex].fragmentSource;
    }
    return compileResult.combinedSource;
  }, [codeTarget, shadertoySource, selectedPassIndex, compileResult]);

  const diagnosticLineSet = useMemo(() => {
    const map = new Map<number, 'error' | 'warning'>();
    for (const d of allDiagnostics) {
      if (!d.line) continue;
      if (d.severity === 'error') map.set(d.line, 'error');
      else if (!map.has(d.line)) map.set(d.line, 'warning');
    }
    return map;
  }, [allDiagnostics]);

  const codeLines = useMemo(() => displayedCode.split('\n'), [displayedCode]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(displayedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleImageFile = (nodeId: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        registerImage(nodeId, file.name, reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const renderParamControl = (nodeId: string, param: ParamSpec, rawValue: unknown) => {
    const value = rawValue ?? param.defaultValue;

    switch (param.type) {
      case 'float':
      case 'int': {
        const num = Number(value);
        const safe = Number.isFinite(num) ? num : param.defaultValue;
        return (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-slate-300">
                {param.label}
              </label>
              <input
                type="number"
                min={param.min}
                max={param.max}
                step={param.step}
                value={param.type === 'int' ? Math.round(safe) : Number(safe.toFixed(3))}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  updateNodeParam(
                    nodeId,
                    param.id,
                    param.type === 'int' ? Math.round(v) : v
                  );
                }}
                className="w-16 rounded-md border border-slate-400/20 bg-[#090d14] px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-200 outline-none focus:border-sky-400/70"
              />
            </div>
            <input
              type="range"
              min={param.min}
              max={param.max}
              step={param.step}
              value={safe}
              onChange={(e) =>
                updateNodeParam(
                  nodeId,
                  param.id,
                  param.type === 'int'
                    ? Math.round(Number(e.target.value))
                    : Number(e.target.value)
                )
              }
              className="sl-slider block w-full cursor-pointer"
            />
          </div>
        );
      }

      case 'vec2': {
        const arr = Array.isArray(value) ? value : param.defaultValue;
        const labels = ['X', 'Y'];
        return (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1 rounded-md border border-slate-400/20 bg-[#090d14] px-2 py-1"
                >
                  <span className="font-mono text-[10px] font-semibold text-emerald-400">
                    {labels[idx]}
                  </span>
                  <input
                    type="number"
                    step={param.step ?? 0.05}
                    min={param.min}
                    max={param.max}
                    value={Number(Number(arr[idx] ?? 0).toFixed(3))}
                    onChange={(e) => {
                      const next = [...arr];
                      next[idx] = Number(e.target.value) || 0;
                      updateNodeParam(nodeId, param.id, next);
                    }}
                    className="w-full bg-transparent text-right font-mono text-[11px] text-slate-200 outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'vec3': {
        const arr = Array.isArray(value) ? value : param.defaultValue;
        const labels = ['X', 'Y', 'Z'];
        return (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1 rounded-md border border-slate-400/20 bg-[#090d14] px-1.5 py-1"
                >
                  <span className="font-mono text-[10px] font-semibold text-amber-400">
                    {labels[idx]}
                  </span>
                  <input
                    type="number"
                    step={param.step ?? 0.05}
                    min={param.min}
                    max={param.max}
                    value={Number(Number(arr[idx] ?? 0).toFixed(2))}
                    onChange={(e) => {
                      const next = [...arr];
                      next[idx] = Number(e.target.value) || 0;
                      updateNodeParam(nodeId, param.id, next);
                    }}
                    className="w-full bg-transparent text-right font-mono text-[11px] text-slate-200 outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'color': {
        const hex = rgbToHex(value);
        return (
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <label className="relative flex h-7 cursor-pointer items-center gap-2 rounded-lg border border-slate-400/20 bg-[#090d14] pr-2.5 pl-1">
              <span
                className="block h-5 w-7 rounded"
                style={{ backgroundColor: hex }}
              />
              <span className="font-mono text-[11px] uppercase text-slate-200">
                {hex}
              </span>
              <input
                type="color"
                value={hex}
                onChange={(e) =>
                  updateNodeParam(nodeId, param.id, hexToRgb(e.target.value))
                }
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
          </div>
        );
      }

      case 'select': {
        return (
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <select
              value={String(value)}
              onChange={(e) => {
                const match = param.options.find(
                  (o) => String(o.value) === e.target.value
                );
                updateNodeParam(nodeId, param.id, match ? match.value : e.target.value);
              }}
              className="rounded-lg border border-slate-400/20 bg-[#090d14] px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-sky-400/70"
            >
              {param.options.map((opt) => (
                <option key={String(opt.value)} value={String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        );
      }

      case 'boolean': {
        const checked = Boolean(value);
        return (
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <button
              type="button"
              aria-label={param.label}
              aria-pressed={checked}
              onClick={() => updateNodeParam(nodeId, param.id, !checked)}
              className={`relative h-5 w-9 rounded-full border transition ${
                checked
                  ? 'border-sky-400/50 bg-sky-500/30'
                  : 'border-slate-400/25 bg-[#090d14]'
              }`}
            >
              <span
                className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${
                  checked ? 'left-4.5 bg-sky-300' : 'left-0.5 bg-slate-500'
                }`}
              />
            </button>
          </div>
        );
      }

      case 'colorRamp': {
        return (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <ColorRampEditor
              stops={Array.isArray(value) ? value : param.defaultValue}
              onChange={(nextStops) => updateNodeParam(nodeId, param.id, nextStops)}
            />
          </div>
        );
      }

      case 'image': {
        const uploaded = uploadedImages[nodeId];
        return (
          <div className="space-y-2">
            <label className="text-[11px] font-medium text-slate-300">
              {param.label}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleImageFile(nodeId, e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {uploaded ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-400/20 bg-[#090d14] p-2">
                <img
                  src={uploaded.dataUrl}
                  alt={uploaded.name}
                  className="h-10 w-10 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium text-slate-200">
                    {uploaded.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[10px] text-sky-400 hover:underline"
                  >
                    Replace image
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => clearImage(nodeId)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-400/15 hover:text-rose-300"
                  title="Remove texture"
                  aria-label="Remove texture"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400/25 bg-[#090d14] px-3 py-3 text-xs font-medium text-slate-300 transition hover:border-sky-400/50 hover:text-sky-200"
              >
                <ImagePlus className="h-4 w-4 text-sky-400" />
                Upload Texture Image
              </button>
            )}
          </div>
        );
      }

      case 'code': {
        const codeText = typeof value === 'string' ? value : param.defaultValue;
        return (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-slate-300">
                {param.label}
              </label>
              <span className="rounded border border-sky-400/30 bg-sky-500/12 px-1.5 py-px font-mono text-[9px] font-semibold text-sky-300">
                Custom GLSL
              </span>
            </div>
            <textarea
              rows={7}
              value={codeText}
              placeholder={param.placeholder || 'vec3 result = vec3(uv, 0.5);'}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => updateNodeParam(nodeId, param.id, e.target.value)}
              className="sl-selectable w-full resize-y rounded-lg border border-slate-400/20 bg-[#070a10] p-2.5 font-mono text-[11px] leading-relaxed text-sky-100 placeholder-slate-600 outline-none focus:border-sky-400/70"
            />
            <p className="font-mono text-[10px] leading-snug text-slate-500">
              Available: <span className="text-violet-300">uv</span>,{' '}
              <span className="text-violet-300">a</span>,{' '}
              <span className="text-violet-300">b</span>,{' '}
              <span className="text-violet-300">uTime</span>,{' '}
              <span className="text-violet-300">uResolution</span>
            </p>
          </div>
        );
      }

      default:
        return null;
    }
  };

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
    { id: 'params', label: 'Parameters', icon: <Sliders className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'code', label: 'GLSL Code', icon: <Code2 className="h-3.5 w-3.5" aria-hidden="true" /> },
    {
      id: 'diagnostics',
      label: 'Diagnostics',
      icon:
        errorCount > 0 ? (
          <AlertCircle className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
        ) : warningCount > 0 ? (
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
        ),
    },
  ];

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#0d1118]">
      {/* Tabs header */}
      <div className="flex h-9 shrink-0 items-center border-b border-slate-400/12 bg-[#0b0f17] px-2">
        {tabs.map((tab) => {
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setInspectorTab(tab.id)}
              className={`relative flex h-full items-center gap-1.5 px-3 text-[11px] font-medium transition ${
                active ? 'text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.id === 'diagnostics' && (errorCount > 0 || warningCount > 0) && (
                <span
                  className={`rounded-full px-1.5 py-px font-mono text-[9px] font-semibold ${
                    errorCount > 0
                      ? 'bg-rose-500/25 text-rose-300'
                      : 'bg-amber-500/25 text-amber-300'
                  }`}
                >
                  {errorCount + warningCount}
                </span>
              )}
              {active && (
                <span className="absolute right-1.5 bottom-0 left-1.5 h-[2px] rounded-full bg-sky-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {inspectorTab === 'params' && (
          <div className="p-3.5">
            {selectedNode && selectedDef ? (
              <div className="space-y-4">
                {/* Node header */}
                <div className="space-y-2 border-b border-slate-400/12 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{
                        color: CATEGORY_META[selectedDef.category].accent,
                        backgroundColor: `${CATEGORY_META[selectedDef.category].accent}1f`,
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: CATEGORY_META[selectedDef.category].accent,
                        }}
                      />
                      {CATEGORY_META[selectedDef.category].label}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={duplicateSelected}
                        title="Duplicate node (Ctrl+D)"
                        aria-label="Duplicate node"
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#141a25] text-slate-300 transition hover:border-sky-400/40 hover:text-sky-300"
                      >
                        <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={deleteSelected}
                        title="Delete node (Delete)"
                        aria-label="Delete node"
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-400/15 bg-[#141a25] text-slate-300 transition hover:border-rose-400/40 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={selectedNode.label ?? ''}
                    placeholder={selectedDef.label}
                    onChange={(e) => renameNode(selectedNode.id, e.target.value)}
                    className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-slate-100 placeholder-slate-100 outline-none focus:border-slate-400/25 focus:bg-[#090d14]"
                  />

                  <p className="px-1 text-[11px] leading-relaxed text-slate-400">
                    {selectedDef.description}
                  </p>
                </div>

                {/* Controls */}
                {selectedDef.params.length > 0 ? (
                  <div className="space-y-3.5">
                    {selectedDef.params.map((param) => (
                      <div key={param.id} className="space-y-1">
                        {renderParamControl(
                          selectedNode.id,
                          param,
                          selectedNode.params[param.id]
                        )}
                        {param.description && (
                          <p className="text-[10px] text-slate-500">{param.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-400/12 bg-[#111621] p-3 text-center text-xs text-slate-400">
                    This node has no editable parameters.
                  </div>
                )}

                {/* Port summary */}
                {(selectedDef.inputs.length > 0 || selectedDef.outputs.length > 0) && (
                  <div className="space-y-2 border-t border-slate-400/12 pt-3">
                    <h4 className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                      Ports
                    </h4>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="space-y-1">
                        <span className="text-[10px] text-slate-500">Inputs</span>
                        {selectedDef.inputs.length === 0 ? (
                          <p className="text-slate-600">—</p>
                        ) : (
                          selectedDef.inputs.map((inp) => (
                            <div
                              key={inp.id}
                              className="flex items-center gap-1.5 text-slate-300"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: PORT_COLORS[inp.type] }}
                              />
                              <span className="truncate">{inp.label}</span>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] text-slate-500">Outputs</span>
                        {selectedDef.outputs.length === 0 ? (
                          <p className="text-slate-600">—</p>
                        ) : (
                          selectedDef.outputs.map((out) => (
                            <div
                              key={out.id}
                              className="flex items-center gap-1.5 text-slate-300"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: PORT_COLORS[out.type] }}
                              />
                              <span className="truncate">{out.label}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : selectedNodeIds.length > 1 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-100">
                      {selectedNodeIds.length} nodes selected
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Click a chip below to inspect a single node.
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={duplicateSelected}
                      className="rounded-lg border border-slate-400/20 bg-[#141a25] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400/40"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={deleteSelected}
                      className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedNodeIds.map((id) => {
                    const n = graph.nodes.find((x) => x.id === id);
                    if (!n) return null;
                    const d = getNodeDefinition(n.type);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => selectNodes([id])}
                        className="rounded-md border border-slate-400/15 bg-[#141a25] px-2 py-1 text-[11px] text-slate-200 hover:border-sky-400/50"
                      >
                        {n.label || d?.label || n.type}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-400/12 bg-[#111621] p-3.5">
                  <h3 className="text-xs font-semibold text-slate-100">{graph.name}</h3>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {activePresetId
                      ? 'Built-in shader preset. Select any node to tune its parameters.'
                      : 'Custom shader graph. Select any node to tune its parameters.'}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-lg border border-slate-400/10 bg-[#0a0e16] px-2.5 py-2">
                      <div className="font-mono text-sm font-semibold text-sky-300">
                        {graph.nodes.length}
                      </div>
                      <div className="text-[10px] text-slate-500">Nodes</div>
                    </div>
                    <div className="rounded-lg border border-slate-400/10 bg-[#0a0e16] px-2.5 py-2">
                      <div className="font-mono text-sm font-semibold text-emerald-300">
                        {graph.edges.length}
                      </div>
                      <div className="text-[10px] text-slate-500">Wires</div>
                    </div>
                    <div className="rounded-lg border border-slate-400/10 bg-[#0a0e16] px-2.5 py-2">
                      <div className="font-mono text-sm font-semibold text-violet-300">
                        {compileResult.stats.passCount}
                      </div>
                      <div className="text-[10px] text-slate-500">Passes</div>
                    </div>
                  </div>
                </div>
                <p className="text-center text-[11px] text-slate-500">
                  Tip: Double-click the canvas or press{' '}
                  <kbd className="rounded border border-slate-400/20 px-1 font-mono text-slate-300">
                    Tab
                  </kbd>{' '}
                  to spawn a new node.
                </p>
              </div>
            )}
          </div>
        )}

        {inspectorTab === 'code' && (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-400/12 bg-[#0b0f17] px-3 py-2">
              <div
                className="flex items-center rounded-md border border-slate-400/15 bg-[#090c13] p-0.5"
                role="group"
                aria-label="GLSL compilation target"
              >
                {(['webgl2', 'shadertoy'] as CompileTarget[]).map((target) => (
                  <button
                    key={target}
                    type="button"
                    aria-pressed={codeTarget === target}
                    onClick={() => {
                      setCodeTarget(target);
                      setSelectedPassIndex('combined');
                    }}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                      codeTarget === target
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {target === 'webgl2' ? 'WebGL2 ES 3.00' : 'Shadertoy'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-1 rounded-md border border-slate-400/15 bg-[#141a25] px-2 py-1 text-[10px] font-medium text-slate-200 transition hover:border-sky-400/40"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-slate-400" />
                    Copy
                  </>
                )}
              </button>
            </div>

            {codeTarget === 'webgl2' && compileResult.passes.length > 1 && (
              <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-400/10 bg-[#0a0e16] px-3 py-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedPassIndex('combined')}
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-medium transition ${
                    selectedPassIndex === 'combined'
                      ? 'bg-slate-400/20 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Combined
                </button>
                {compileResult.passes.map((pass) => (
                  <button
                    key={pass.id}
                    type="button"
                    onClick={() => setSelectedPassIndex(pass.index)}
                    className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] transition ${
                      selectedPassIndex === pass.index
                        ? 'bg-violet-500/25 text-violet-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Pass {pass.index}
                  </button>
                ))}
              </div>
            )}

            <div className="sl-selectable min-h-0 flex-1 overflow-auto bg-[#070a10] p-2 font-mono text-[11px] leading-[1.55]">
              <table className="w-full border-collapse">
                <tbody>
                  {codeLines.map((line, i) => {
                    const lineNo = i + 1;
                    const sev = diagnosticLineSet.get(lineNo);
                    return (
                      <tr
                        key={lineNo}
                        className={
                          sev === 'error'
                            ? 'bg-rose-500/15'
                            : sev === 'warning'
                              ? 'bg-amber-500/12'
                              : 'hover:bg-white/[0.02]'
                        }
                      >
                        <td className="w-9 pr-2.5 text-right align-top text-slate-600 select-none">
                          {lineNo}
                        </td>
                        <td className="whitespace-pre text-slate-200">
                          {renderHighlightedLine(line, lineNo)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {inspectorTab === 'diagnostics' && (
          <div className="space-y-2 p-3">
            {allDiagnostics.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-500/8 px-4 py-8 text-center">
                <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-400" />
                <p className="text-xs font-semibold text-emerald-200">
                  Zero issues detected
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Compiled cleanly across {compileResult.stats.passCount} GPU render pass
                  {compileResult.stats.passCount === 1 ? '' : 'es'} with{' '}
                  {compileResult.stats.uniformCount} uniforms.
                </p>
              </div>
            ) : (
              allDiagnostics.map((diag, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 ${
                    diag.severity === 'error'
                      ? 'border-rose-400/30 bg-rose-500/10'
                      : 'border-amber-400/30 bg-amber-500/10'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {diag.severity === 'error' ? (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs leading-snug text-slate-100">
                        {diag.message}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[10px]">
                        {diag.line !== undefined && (
                          <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-slate-300">
                            Line {diag.line}
                          </span>
                        )}
                        {diag.nodeId && (
                          <button
                            type="button"
                            onClick={() => focusNode(diag.nodeId!)}
                            className="inline-flex items-center gap-1 rounded border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 font-medium text-sky-200 transition hover:bg-sky-500/25"
                          >
                            <LocateFixed className="h-3 w-3" />
                            Focus Node
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
};
