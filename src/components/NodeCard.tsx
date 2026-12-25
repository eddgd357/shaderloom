import React, { useMemo } from 'react';
import { AlertCircle, AlertTriangle } from 'lucide-react';
import {
  CATEGORY_META,
  PORT_COLORS,
  type GraphNode,
  type ParamSpec,
  type PortType,
} from '@/core/types';
import { getNodeDefinition } from '@/core/nodes/registry';

export const NODE_CARD_WIDTH = 228;

interface NodeCardProps {
  node: GraphNode;
  selected: boolean;
  diagnosticSeverity: 'error' | 'warning' | null;
  focusedPulse: boolean;
  thumbnailsEnabled?: boolean;
  thumbnailUrl?: string;
  connectedInputPorts: Set<string>;
  connectedOutputPorts: Set<string>;
  activeDragSide: 'input' | 'output' | null;
  getPortCompatState: (
    nodeId: string,
    portId: string,
    portType: PortType,
    side: 'input' | 'output'
  ) => 'origin' | 'compatible' | 'incompatible' | null;
  registerPortElement: (
    key: string,
    el: HTMLDivElement | null
  ) => void;
  onNodePointerDown: (e: React.PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onPortPointerDown: (
    e: React.PointerEvent<HTMLDivElement>,
    nodeId: string,
    portId: string,
    portType: PortType,
    side: 'input' | 'output'
  ) => void;
  onPortPointerEnter: (
    nodeId: string,
    portId: string,
    portType: PortType,
    side: 'input' | 'output'
  ) => void;
  onPortPointerLeave: (nodeId: string, portId: string, side: 'input' | 'output') => void;
  onParamChange: (nodeId: string, paramId: string, value: unknown) => void;
}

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

function pickInlineParams(params: ParamSpec[]): ParamSpec[] {
  return params
    .filter((p) => p.type === 'float' || p.type === 'int' || p.type === 'color' || p.type === 'select' || p.type === 'boolean')
    .slice(0, 2);
}

export const NodeCard: React.FC<NodeCardProps> = React.memo(
  ({
    node,
    selected,
    diagnosticSeverity,
    focusedPulse,
    thumbnailsEnabled = false,
    thumbnailUrl,
    connectedInputPorts,
    connectedOutputPorts,
    activeDragSide,
    getPortCompatState,
    registerPortElement,
    onNodePointerDown,
    onPortPointerDown,
    onPortPointerEnter,
    onPortPointerLeave,
    onParamChange,
  }) => {
    const def = getNodeDefinition(node.type);
    const meta = def ? CATEGORY_META[def.category] : CATEGORY_META.inputs;
    const inlineParams = useMemo(
      () => (def ? pickInlineParams(def.params) : []),
      [def]
    );

    const maxPorts = def ? Math.max(def.inputs.length, def.outputs.length) : 0;

    const borderClass =
      diagnosticSeverity === 'error'
        ? 'border-rose-500/80 shadow-[0_0_0_1px_rgba(244,63,94,0.45),0_12px_30px_rgba(0,0,0,0.6)]'
        : selected
          ? 'border-sky-400/80 shadow-[0_0_0_1px_rgba(56,189,248,0.45),0_14px_34px_rgba(0,0,0,0.65)]'
          : diagnosticSeverity === 'warning'
            ? 'border-amber-400/70 shadow-[0_10px_28px_rgba(0,0,0,0.55)]'
            : 'border-slate-400/18 hover:border-slate-300/30 shadow-[0_10px_26px_rgba(0,0,0,0.5)]';

    return (
      <div
        data-node-id={node.id}
        onPointerDown={(e) => onNodePointerDown(e, node.id)}
        style={{
          transform: `translate3d(${node.position.x}px, ${node.position.y}px, 0)`,
          width: `${NODE_CARD_WIDTH}px`,
        }}
        className={`absolute top-0 left-0 rounded-xl border bg-[#111621]/95 backdrop-blur-md transition-[border-color,box-shadow] select-none ${borderClass} ${
          focusedPulse ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-[#080a0f]' : ''
        }`}
      >
        {/* Header */}
        <div
          className="flex cursor-grab items-center justify-between gap-2 rounded-t-[11px] border-b border-slate-400/12 px-2.5 py-2 active:cursor-grabbing"
          style={{
            background: `linear-gradient(180deg, ${meta.accent}24 0%, ${meta.accent}08 100%)`,
          }}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: meta.accent,
                boxShadow: `0 0 8px ${meta.accent}99`,
              }}
            />
            <span className="truncate text-[12px] font-semibold tracking-tight text-slate-100">
              {node.label || def?.label || node.type}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {def?.requiresPass && (
              <span
                className="rounded border border-rose-400/35 bg-rose-500/15 px-1 py-px font-mono text-[9px] font-semibold text-rose-300"
                title="Dedicated offscreen render pass (FBO)"
              >
                FBO
              </span>
            )}
            {diagnosticSeverity === 'error' && (
              <AlertCircle className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            )}
            {diagnosticSeverity === 'warning' && (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            )}
          </div>
        </div>

        {/* Live node preview thumbnail (fixed height prevents port offset jitter) */}
        {thumbnailsEnabled && (
          <div className="border-b border-slate-400/10 bg-[#070a10] px-2 py-1.5">
            <div className="relative h-[68px] w-full overflow-hidden rounded-md border border-slate-400/15 bg-[#05070c]">
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt=""
                  draggable={false}
                  className="block h-full w-full object-cover"
                />
              ) : (
                <div
                  className="flex h-full w-full items-center justify-center opacity-50"
                  style={{
                    backgroundImage:
                      'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)',
                    backgroundSize: '10px 10px',
                  }}
                >
                  <span className="font-mono text-[9px] tracking-wider text-slate-500 uppercase">
                    Preview
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Ports */}
        {def && maxPorts > 0 && (
          <div className="space-y-1.5 py-2">
            {Array.from({ length: maxPorts }).map((_, rowIdx) => {
              const inp = def.inputs[rowIdx];
              const out = def.outputs[rowIdx];

              const inpCompat = inp
                ? getPortCompatState(node.id, inp.id, inp.type, 'input')
                : null;
              const outCompat = out
                ? getPortCompatState(node.id, out.id, out.type, 'output')
                : null;

              const inpColor = inp ? PORT_COLORS[inp.type] : '';
              const outColor = out ? PORT_COLORS[out.type] : '';

              const inpConnected = inp ? connectedInputPorts.has(inp.id) : false;
              const outConnected = out ? connectedOutputPorts.has(out.id) : false;

              return (
                <div
                  key={rowIdx}
                  className="relative flex min-h-[20px] items-center justify-between gap-2 px-2.5 text-[11px]"
                >
                  {/* Input port */}
                  {inp ? (
                    <div
                      className={`group flex min-w-0 items-center gap-1.5 ${
                        activeDragSide === 'output' && inpCompat === 'incompatible'
                          ? 'opacity-35'
                          : ''
                      }`}
                    >
                      <div
                        ref={(el) =>
                          registerPortElement(`${node.id}:input:${inp.id}`, el)
                        }
                        data-port-anchor="true"
                        onPointerDown={(e) =>
                          onPortPointerDown(e, node.id, inp.id, inp.type, 'input')
                        }
                        onPointerEnter={() =>
                          onPortPointerEnter(node.id, inp.id, inp.type, 'input')
                        }
                        onPointerLeave={() =>
                          onPortPointerLeave(node.id, inp.id, 'input')
                        }
                        title={`${inp.label} (${inp.type})`}
                        className={`relative -ml-[17px] flex h-3.5 w-3.5 shrink-0 cursor-crosshair items-center justify-center rounded-full border-2 transition-transform hover:scale-125 ${
                          inpCompat === 'compatible'
                            ? 'scale-125 ring-2 ring-emerald-400/70'
                            : inpCompat === 'origin'
                              ? 'scale-110 ring-2 ring-sky-400/70'
                              : ''
                        }`}
                        style={{
                          borderColor: inpColor,
                          backgroundColor: inpConnected ? inpColor : '#0b0f17',
                        }}
                      />
                      <span className="truncate text-slate-300">{inp.label}</span>
                    </div>
                  ) : (
                    <div />
                  )}

                  {/* Output port */}
                  {out ? (
                    <div
                      className={`group ml-auto flex min-w-0 items-center justify-end gap-1.5 ${
                        activeDragSide === 'input' && outCompat === 'incompatible'
                          ? 'opacity-35'
                          : ''
                      }`}
                    >
                      <span className="truncate text-slate-300">{out.label}</span>
                      <div
                        ref={(el) =>
                          registerPortElement(`${node.id}:output:${out.id}`, el)
                        }
                        data-port-anchor="true"
                        onPointerDown={(e) =>
                          onPortPointerDown(e, node.id, out.id, out.type, 'output')
                        }
                        onPointerEnter={() =>
                          onPortPointerEnter(node.id, out.id, out.type, 'output')
                        }
                        onPointerLeave={() =>
                          onPortPointerLeave(node.id, out.id, 'output')
                        }
                        title={`${out.label} (${out.type})`}
                        className={`relative -mr-[17px] flex h-3.5 w-3.5 shrink-0 cursor-crosshair items-center justify-center rounded-full border-2 transition-transform hover:scale-125 ${
                          outCompat === 'compatible'
                            ? 'scale-125 ring-2 ring-emerald-400/70'
                            : outCompat === 'origin'
                              ? 'scale-110 ring-2 ring-sky-400/70'
                              : ''
                        }`}
                        style={{
                          borderColor: outColor,
                          backgroundColor: outConnected ? outColor : '#0b0f17',
                        }}
                      />
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Inline compact sculpting controls */}
        {inlineParams.length > 0 && (
          <div
            className="space-y-2 border-t border-slate-400/10 bg-[#0c1019]/75 px-2.5 py-2 rounded-b-[11px]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {inlineParams.map((param) => {
              const rawVal = node.params[param.id] ?? param.defaultValue;

              if (param.type === 'float' || param.type === 'int') {
                const num = Number(rawVal);
                const safeVal = Number.isFinite(num) ? num : param.defaultValue;
                return (
                  <div key={param.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="truncate text-slate-400">{param.label}</span>
                      <span className="font-mono text-slate-200">
                        {param.type === 'int'
                          ? Math.round(safeVal)
                          : safeVal.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={param.min}
                      max={param.max}
                      step={param.step}
                      value={safeVal}
                      aria-label={param.label}
                      onChange={(e) =>
                        onParamChange(
                          node.id,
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

              if (param.type === 'color') {
                const hex = rgbToHex(rawVal);
                return (
                  <div key={param.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] text-slate-400">
                      {param.label}
                    </span>
                    <label className="relative flex h-5 cursor-pointer items-center gap-1.5 overflow-hidden rounded border border-slate-400/20 bg-[#141a25] pr-1.5 pl-0.5">
                      <span
                        className="block h-3.5 w-5 rounded-[2px]"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="font-mono text-[9px] uppercase text-slate-300">
                        {hex}
                      </span>
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) =>
                          onParamChange(node.id, param.id, hexToRgb(e.target.value))
                        }
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                );
              }

              if (param.type === 'select') {
                return (
                  <div key={param.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] text-slate-400">
                      {param.label}
                    </span>
                    <select
                      value={String(rawVal)}
                      aria-label={param.label}
                      onChange={(e) => {
                        const match = param.options.find(
                          (o) => String(o.value) === e.target.value
                        );
                        onParamChange(
                          node.id,
                          param.id,
                          match ? match.value : e.target.value
                        );
                      }}
                      className="max-w-[116px] rounded border border-slate-400/20 bg-[#141a25] px-1.5 py-0.5 text-[10px] text-slate-200 outline-none focus:border-sky-400/60"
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

              if (param.type === 'boolean') {
                const checked = Boolean(rawVal);
                return (
                  <div key={param.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] text-slate-400">
                      {param.label}
                    </span>
                    <button
                      type="button"
                      aria-label={param.label}
                      aria-pressed={checked}
                      onClick={() => onParamChange(node.id, param.id, !checked)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                        checked
                          ? 'bg-sky-500/25 text-sky-300 ring-1 ring-sky-400/40'
                          : 'bg-slate-400/10 text-slate-400'
                      }`}
                    >
                      {checked ? 'On' : 'Off'}
                    </button>
                  </div>
                );
              }

              return null;
            })}
          </div>
        )}
      </div>
    );
  }
);

NodeCard.displayName = 'NodeCard';
