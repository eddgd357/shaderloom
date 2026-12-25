import React, { useMemo, useRef, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import type { ColorRampStop } from '@/core/types';

interface ColorRampEditorProps {
  stops: ColorRampStop[];
  onChange: (nextStops: ColorRampStop[]) => void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function rgbToHex(rgb: [number, number, number]): string {
  const toHex = (c: number) =>
    Math.round(clamp01(c) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 1,
    Number.isFinite(g) ? g : 1,
    Number.isFinite(b) ? b : 1,
  ];
}

function sampleRamp(stops: ColorRampStop[], pos: number): [number, number, number] {
  const sorted = stops.toSorted((a, b) => a.position - b.position);
  if (sorted.length === 0) return [1, 1, 1];
  if (pos <= sorted[0].position) return [...sorted[0].color];
  if (pos >= sorted[sorted.length - 1].position) return [...sorted[sorted.length - 1].color];

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (pos >= a.position && pos <= b.position) {
      const span = Math.max(1e-5, b.position - a.position);
      const t = (pos - a.position) / span;
      return [
        a.color[0] + (b.color[0] - a.color[0]) * t,
        a.color[1] + (b.color[1] - a.color[1]) * t,
        a.color[2] + (b.color[2] - a.color[2]) * t,
      ];
    }
  }
  return [...sorted[0].color];
}

export const ColorRampEditor: React.FC<ColorRampEditorProps> = ({ stops, onChange }) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const safeStops = useMemo<ColorRampStop[]>(() => {
    if (Array.isArray(stops) && stops.length >= 2) {
      return stops;
    }
    return [
      { position: 0, color: [0.05, 0.08, 0.14] },
      { position: 1, color: [0.22, 0.74, 0.97] },
    ];
  }, [stops]);

  const sortedEntries = useMemo(
    () =>
      safeStops
        .map((stop, originalIndex) => ({ stop, originalIndex }))
        .sort((a, b) => a.stop.position - b.stop.position),
    [safeStops]
  );

  const gradientCss = useMemo(() => {
    const parts = sortedEntries.map(({ stop }) => {
      const hex = rgbToHex(stop.color);
      return `${hex} ${(clamp01(stop.position) * 100).toFixed(1)}%`;
    });
    return `linear-gradient(to right, ${parts.join(', ')})`;
  }, [sortedEntries]);

  const activeIdx = Math.min(selectedIndex, safeStops.length - 1);
  const activeStop = safeStops[activeIdx] ?? safeStops[0];

  const getRelativePos = (clientX: number): number => {
    const el = barRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return clamp01((clientX - rect.left) / Math.max(1, rect.width));
  };

  const handleBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).dataset.stopHandle === 'true') return;
    const pos = getRelativePos(e.clientX);
    const color = sampleRamp(safeStops, pos);
    const next = [...safeStops, { position: Number(pos.toFixed(3)), color }];
    onChange(next);
    setSelectedIndex(next.length - 1);
  };

  const handleStopPointerDown = (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedIndex(idx);
    setDraggingIndex(idx);
  };

  const handleStopPointerMove = (e: React.PointerEvent<HTMLButtonElement>, idx: number) => {
    if (draggingIndex !== idx) return;
    const pos = Number(getRelativePos(e.clientX).toFixed(3));
    const next = safeStops.map((s, i) => (i === idx ? { ...s, position: pos } : s));
    onChange(next);
  };

  const handleStopPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingIndex !== null) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDraggingIndex(null);
    }
  };

  const handleColorChange = (hex: string) => {
    const rgb = hexToRgb(hex);
    const next = safeStops.map((s, i) => (i === activeIdx ? { ...s, color: rgb } : s));
    onChange(next);
  };

  const handlePosInput = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const next = safeStops.map((s, i) =>
      i === activeIdx ? { ...s, position: Number(clamp01(parsed).toFixed(3)) } : s
    );
    onChange(next);
  };

  const handleAddMidStop = () => {
    const pos = 0.5;
    const color = sampleRamp(safeStops, pos);
    const next = [...safeStops, { position: pos, color }];
    onChange(next);
    setSelectedIndex(next.length - 1);
  };

  const handleRemoveStop = () => {
    if (safeStops.length <= 2) return;
    const next = safeStops.filter((_, i) => i !== activeIdx);
    onChange(next);
    setSelectedIndex(Math.max(0, activeIdx - 1));
  };

  return (
    <div className="space-y-2.5">
      <div className="relative pt-1 pb-2.5">
        <div
          ref={barRef}
          onClick={handleBarClick}
          title="Click anywhere on the ramp to add a color stop"
          className="relative h-6 w-full cursor-crosshair rounded-md border border-slate-400/25 shadow-inner"
          style={{ background: gradientCss }}
        >
          {safeStops.map((stop, idx) => {
            const isSelected = idx === activeIdx;
            const hex = rgbToHex(stop.color);
            return (
              <button
                key={idx}
                type="button"
                data-stop-handle="true"
                aria-label={`Color stop ${idx + 1} at ${(stop.position * 100).toFixed(0)}%`}
                aria-pressed={isSelected}
                onPointerDown={(e) => handleStopPointerDown(e, idx)}
                onPointerMove={(e) => handleStopPointerMove(e, idx)}
                onPointerUp={handleStopPointerUp}
                onPointerCancel={handleStopPointerUp}
                style={{ left: `${clamp01(stop.position) * 100}%` }}
                className={`absolute top-full -translate-x-1/2 -translate-y-1.5 flex h-4 w-3.5 cursor-ew-resize items-center justify-center rounded-sm border transition-transform ${
                  isSelected
                    ? 'z-20 scale-110 border-sky-300 shadow-[0_0_0_2px_rgba(56,189,248,0.4)]'
                    : 'z-10 border-slate-300/70 hover:scale-105'
                }`}
                title={`Stop ${idx + 1} · ${(stop.position * 100).toFixed(0)}%`}
              >
                <span
                  className="block h-full w-full rounded-[2px]"
                  style={{ backgroundColor: hex }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {activeStop && (
        <div className="flex items-center gap-2 rounded-lg border border-slate-400/15 bg-[#090d14] px-2 py-1.5">
          <label className="relative h-6 w-7 shrink-0 cursor-pointer overflow-hidden rounded border border-slate-400/25">
            <input
              type="color"
              value={rgbToHex(activeStop.color)}
              onChange={(e) => handleColorChange(e.target.value)}
              className="absolute -inset-2 h-10 w-10 cursor-pointer opacity-0"
            />
            <span
              className="block h-full w-full"
              style={{ backgroundColor: rgbToHex(activeStop.color) }}
            />
          </label>
          <span className="font-mono text-[11px] uppercase text-slate-300">
            {rgbToHex(activeStop.color)}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-[10px] text-slate-500">Pos</span>
            <input
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={Number(activeStop.position.toFixed(2))}
              onChange={(e) => handlePosInput(e.target.value)}
              className="w-14 rounded border border-slate-400/20 bg-[#111621] px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-200 outline-none focus:border-sky-400/70"
            />
            <button
              type="button"
              onClick={handleAddMidStop}
              title="Add stop"
              aria-label="Add color stop"
              className="flex h-6 w-6 items-center justify-center rounded border border-slate-400/15 bg-[#141a25] text-slate-300 transition hover:border-sky-400/40 hover:text-sky-300"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleRemoveStop}
              disabled={safeStops.length <= 2}
              title={safeStops.length <= 2 ? 'At least 2 stops are required' : 'Remove stop'}
              aria-label="Remove color stop"
              className="flex h-6 w-6 items-center justify-center rounded border border-slate-400/15 bg-[#141a25] text-slate-300 transition hover:border-rose-400/40 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
