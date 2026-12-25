import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Group,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  Maximize2,
  Plus,
  Redo2,
  Share2,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { PRESETS } from '@/core/presets';
import { canRedo, canUndo } from '@/core/history';
import { useStudioStore } from '@/store/useStudioStore';

export const TopBar: React.FC = () => {
  const history = useStudioStore((s) => s.history);
  const activePresetId = useStudioStore((s) => s.activePresetId);
  const graphName = useStudioStore((s) => s.graph.name);
  const compileResult = useStudioStore((s) => s.compileResult);
  const runtimeDiagnostics = useStudioStore((s) => s.runtimeDiagnostics);
  const telemetry = useStudioStore((s) => s.telemetry);
  const selectedNodeIds = useStudioStore((s) => s.selectedNodeIds);
  const thumbnailsEnabled = useStudioStore((s) => s.thumbnailsEnabled);

  const loadPreset = useStudioStore((s) => s.loadPreset);
  const openPalette = useStudioStore((s) => s.openPalette);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const autoLayout = useStudioStore((s) => s.autoLayout);
  const fitView = useStudioStore((s) => s.fitView);
  const setInspectorTab = useStudioStore((s) => s.setInspectorTab);
  const shareLink = useStudioStore((s) => s.shareLink);
  const setExportOpen = useStudioStore((s) => s.setExportOpen);
  const setShortcutsOpen = useStudioStore((s) => s.setShortcutsOpen);
  const setGalleryOpen = useStudioStore((s) => s.setGalleryOpen);
  const setThumbnailsEnabled = useStudioStore((s) => s.setThumbnailsEnabled);
  const createGroupFromSelection = useStudioStore((s) => s.createGroupFromSelection);

  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!presetMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [presetMenuOpen]);

  const groupedPresets = useMemo(() => {
    const groups = new Map<string, typeof PRESETS>();
    for (const preset of PRESETS) {
      const list = groups.get(preset.category) ?? [];
      list.push(preset);
      groups.set(preset.category, list);
    }
    return Array.from(groups.entries());
  }, []);

  const currentPreset = PRESETS.find((p) => p.id === activePresetId);
  const undoEnabled = canUndo(history);
  const redoEnabled = canRedo(history);

  const allDiagnostics = useMemo(
    () => [...compileResult.diagnostics, ...runtimeDiagnostics],
    [compileResult.diagnostics, runtimeDiagnostics]
  );
  const errorCount = allDiagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = allDiagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-400/12 bg-[#0b0f17]/95 px-3 backdrop-blur-md">
      {/* Left: Brand + Preset Selector */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-sky-400/25 bg-gradient-to-br from-sky-500/20 via-indigo-500/15 to-emerald-500/20 shadow-[0_0_16px_rgba(56,189,248,0.18)]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="M12 2.5L20.5 7.5V16.5L12 21.5L3.5 16.5V7.5L12 2.5Z"
                stroke="#38bdf8"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path
                d="M12 2.5V12M12 12L20.5 7.5M12 12L3.5 7.5"
                stroke="#34d399"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.85"
              />
              <path
                d="M12 12V21.5"
                stroke="#c084fc"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.9"
              />
            </svg>
          </div>
          <h1 className="text-[13px] font-semibold tracking-tight text-slate-100">
            ShaderLoom
          </h1>
          <span className="hidden rounded-md border border-sky-400/25 bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-300 sm:inline-flex">
            v2.0.0
          </span>
        </div>

        <div className="h-5 w-px bg-slate-400/15" />

        {/* Preset dropdown */}
        <div ref={menuRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setPresetMenuOpen((o) => !o)}
            aria-expanded={presetMenuOpen}
            aria-haspopup="true"
            className="flex h-8 max-w-[165px] items-center gap-1.5 rounded-lg border border-slate-400/15 bg-[#121824] px-2.5 text-xs font-medium text-slate-200 transition hover:border-slate-400/30 hover:bg-[#171f2f] xl:max-w-[210px]"
            title="Switch shader preset"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" aria-hidden="true" />
            <span className="truncate">
              {currentPreset ? currentPreset.name : `${graphName} *`}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          </button>

          {presetMenuOpen && (
            <div className="absolute top-full left-0 z-50 mt-1.5 max-h-[380px] w-72 overflow-y-auto rounded-xl border border-slate-400/20 bg-[#0e121a] p-1.5 shadow-2xl">
              {groupedPresets.map(([category, presets]) => (
                <div key={category} className="mb-1.5 last:mb-0">
                  <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                    {category}
                  </div>
                  {presets.map((preset) => {
                    const isActive = preset.id === activePresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          loadPreset(preset.id);
                          setPresetMenuOpen(false);
                        }}
                        className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left transition ${
                          isActive
                            ? 'bg-sky-500/15 text-sky-200'
                            : 'text-slate-200 hover:bg-slate-400/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium">{preset.name}</span>
                          {isActive && (
                            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                          )}
                        </div>
                        <span className="line-clamp-1 text-[10px] text-slate-400">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setGalleryOpen(true)}
          title="Open Preset Gallery (G)"
          aria-label="Gallery"
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-fuchsia-400/25 bg-fuchsia-500/10 px-2.5 text-xs font-medium text-fuchsia-200 transition hover:border-fuchsia-400/50 hover:bg-fuchsia-500/20"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Gallery</span>
        </button>
      </div>

      {/* Center: Editing tools */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => openPalette(null)}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-xs font-medium text-sky-200 transition hover:border-sky-400/60 hover:bg-sky-500/25"
          title="Add Node (Tab, Space, or Ctrl+K)"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Node</span>
        </button>

        <div className="flex items-center rounded-lg border border-slate-400/15 bg-[#121824] p-0.5">
          <button
            type="button"
            onClick={undo}
            disabled={!undoEnabled}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition hover:bg-slate-400/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!redoEnabled}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition hover:bg-slate-400/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center rounded-lg border border-slate-400/15 bg-[#121824] p-0.5">
          <button
            type="button"
            onClick={autoLayout}
            title="Auto-Layout Graph"
            aria-label="Auto-layout graph"
            className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-300 transition hover:bg-slate-400/15 hover:text-white"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Layout</span>
          </button>
          <button
            type="button"
            onClick={() => fitView()}
            title="Fit View (F)"
            aria-label="Fit view"
            className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-300 transition hover:bg-slate-400/15 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Fit</span>
          </button>
          <div className="mx-0.5 h-4 w-px bg-slate-400/15" />
          <button
            type="button"
            onClick={() => setThumbnailsEnabled(!thumbnailsEnabled)}
            title={
              thumbnailsEnabled
                ? 'Hide live node preview thumbnails'
                : 'Show live node preview thumbnails'
            }
            aria-label="Thumbs: toggle node preview thumbnails"
            aria-pressed={thumbnailsEnabled}
            className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition ${
              thumbnailsEnabled
                ? 'bg-sky-500/20 text-sky-200'
                : 'text-slate-400 hover:bg-slate-400/15 hover:text-white'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Thumbs</span>
          </button>
          <button
            type="button"
            onClick={createGroupFromSelection}
            disabled={selectedNodeIds.length < 2}
            title={
              selectedNodeIds.length >= 2
                ? `Group ${selectedNodeIds.length} selected nodes (Ctrl+G)`
                : 'Select 2 or more nodes to group (Ctrl+G)'
            }
            aria-label="Group selected nodes"
            className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-300 transition hover:bg-slate-400/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Group className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Group</span>
          </button>
        </div>
      </div>

      {/* Right: Live status + Share + Export + Shortcuts */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setInspectorTab('diagnostics')}
          title="Open Diagnostics"
          className={`flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-medium transition ${
            errorCount > 0
              ? 'border-rose-400/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
              : warningCount > 0
                ? 'border-amber-400/35 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                : 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              errorCount > 0
                ? 'bg-rose-400'
                : warningCount > 0
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
            }`}
          />
          {errorCount > 0 ? (
            <span>
              {errorCount} error{errorCount === 1 ? '' : 's'}
            </span>
          ) : (
            <span>
              OK · {compileResult.stats.passCount}p ·{' '}
              {telemetry.fps > 0 ? `${Math.round(telemetry.fps)} fps` : '-- fps'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={shareLink}
          title="Copy shareable URL link"
          aria-label="Share link"
          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-400/15 bg-[#121824] px-2.5 text-xs font-medium text-slate-200 transition hover:border-slate-400/30 hover:bg-[#171f2f]"
        >
          <Share2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span className="hidden lg:inline">Share</span>
        </button>

        <button
          type="button"
          onClick={() => setExportOpen(true)}
          title="Export PNG, PBR pack, HTML, GLSL, or project file"
          className="flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 text-xs font-medium text-emerald-200 transition hover:border-emerald-400/55 hover:bg-emerald-500/25"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export</span>
        </button>

        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-400/15 bg-[#121824] text-slate-300 transition hover:border-slate-400/30 hover:bg-[#171f2f] hover:text-white"
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
