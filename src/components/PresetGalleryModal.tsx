import React, { useId, useMemo, useRef, useState } from 'react';
import { Layers, Search, Sparkles, X } from 'lucide-react';
import type { PresetDefinition } from '@/core/types';
import { PRESETS } from '@/core/presets';
import { getNodeDefinition } from '@/core/nodes/registry';
import { useStudioStore } from '@/store/useStudioStore';
import { ModalDialog } from './ModalDialog';

interface PresetBadgeMeta {
  pbr: boolean;
  is3d: boolean;
  audio: boolean;
  multiPass: boolean;
  passCount: number;
}

// Curated procedural gradient palettes matching each shader preset's visual mood
const PRESET_GRADIENTS: Record<string, string> = {
  'bioluminescent-voronoi':
    'radial-gradient(circle at 28% 36%, #22d3ee 0%, transparent 46%), radial-gradient(circle at 72% 68%, #6366f1 0%, transparent 50%), radial-gradient(circle at 50% 50%, #0f172a 0%, #050814 100%)',
  'aurora-flow':
    'radial-gradient(ellipse at 20% 25%, #34d399 0%, transparent 52%), radial-gradient(ellipse at 78% 38%, #22d3ee 0%, transparent 48%), radial-gradient(ellipse at 52% 85%, #8b5cf6 0%, #06101f 100%)',
  'basalt-pbr':
    'radial-gradient(circle at 30% 30%, #475569 0%, transparent 52%), radial-gradient(circle at 70% 70%, #f59e0b55 0%, transparent 45%), linear-gradient(135deg, #1e293b 0%, #0f172a 60%, #090b10 100%)',
  'cyber-crt':
    'radial-gradient(circle at 25% 35%, #ec4899 0%, transparent 48%), radial-gradient(circle at 75% 60%, #06b6d4 0%, transparent 52%), linear-gradient(180deg, #120726 0%, #070b14 100%)',
  'sdf-mandala':
    'conic-gradient(from 45deg at 50% 50%, #0ea5e9, #a855f7, #f43f5e, #fbbf24, #0ea5e9)',
  'volcanic-lava':
    'radial-gradient(circle at 38% 45%, #fb923c 0%, transparent 45%), radial-gradient(circle at 68% 62%, #dc2626 0%, transparent 52%), linear-gradient(160deg, #1c1008 0%, #0a0605 100%)',
  'halftone-wave':
    'radial-gradient(circle at 30% 40%, #facc15 0%, transparent 44%), radial-gradient(circle at 74% 55%, #ec4899 0%, transparent 48%), linear-gradient(135deg, #1e1b4b 0%, #0b0e1d 100%)',
  'marble-tiles':
    'radial-gradient(circle at 25% 25%, #e2e8f066 0%, transparent 48%), radial-gradient(circle at 75% 75%, #94a3b855 0%, transparent 48%), linear-gradient(120deg, #334155 0%, #1e293b 50%, #0f172a 100%)',
  'mandelbulb-fractal':
    'radial-gradient(circle at 50% 42%, #f472b6 0%, transparent 42%), radial-gradient(circle at 26% 72%, #7c3aed 0%, transparent 50%), radial-gradient(circle at 80% 25%, #38bdf8 0%, #09061a 100%)',
  'metaball-lava':
    'radial-gradient(circle at 34% 48%, #fb7185 0%, transparent 42%), radial-gradient(circle at 64% 42%, #f59e0b 0%, transparent 46%), linear-gradient(145deg, #1f0a1f 0%, #09050c 100%)',
  'crystal-torus':
    'radial-gradient(circle at 35% 30%, #67e8f9 0%, transparent 45%), radial-gradient(circle at 68% 68%, #c084fc 0%, transparent 50%), linear-gradient(135deg, #0b1630 0%, #070a14 100%)',
  'alien-canyon':
    'radial-gradient(ellipse at 50% 18%, #fbbf24 0%, transparent 46%), radial-gradient(ellipse at 25% 75%, #b45309 0%, transparent 55%), linear-gradient(180deg, #3b1c32 0%, #1b0f18 65%, #0b060a 100%)',
  'audio-spectrum':
    'linear-gradient(120deg, #0891b2 0%, #2563eb 38%, #9333ea 72%, #ec4899 100%)',
  'audio-orb':
    'radial-gradient(circle at 50% 50%, #22d3ee 0%, #6366f1 36%, #311042 70%, #07060f 100%)',
  'neon-grid':
    'radial-gradient(ellipse at 50% 60%, #e879f9 0%, transparent 48%), linear-gradient(180deg, #0b0820 0%, #1e1040 55%, #061b29 100%)',
  'obsidian-chrome':
    'radial-gradient(circle at 30% 25%, #e2e8f0 0%, transparent 38%), radial-gradient(circle at 72% 72%, #38bdf8 0%, transparent 45%), linear-gradient(135deg, #1f2937 0%, #090d14 70%, #030508 100%)',
};

const FALLBACK_PALETTES: string[] = [
  'radial-gradient(circle at 30% 35%, #38bdf8 0%, transparent 48%), radial-gradient(circle at 75% 65%, #8b5cf6 0%, #090c18 100%)',
  'radial-gradient(circle at 28% 30%, #34d399 0%, transparent 48%), radial-gradient(circle at 72% 70%, #0ea5e9 0%, #07121b 100%)',
  'radial-gradient(circle at 35% 35%, #fb7185 0%, transparent 48%), radial-gradient(circle at 70% 65%, #f59e0b 0%, #140a0e 100%)',
  'radial-gradient(circle at 25% 40%, #c084fc 0%, transparent 48%), radial-gradient(circle at 75% 60%, #22d3ee 0%, #0d081c 100%)',
  'radial-gradient(circle at 40% 30%, #2dd4bf 0%, transparent 48%), radial-gradient(circle at 65% 75%, #f472b6 0%, #0a1019 100%)',
];

function getPresetGradient(preset: PresetDefinition): string {
  const exact = PRESET_GRADIENTS[preset.id];
  if (exact) return exact;

  // Match by loose keyword if v2.0 uses slightly different preset IDs
  const key = `${preset.id} ${preset.name} ${preset.category}`.toLowerCase();
  if (key.includes('fractal') || key.includes('mandel')) return PRESET_GRADIENTS['mandelbulb-fractal'];
  if (key.includes('lava') || key.includes('volcan') || key.includes('magma')) return PRESET_GRADIENTS['volcanic-lava'];
  if (key.includes('canyon') || key.includes('desert') || key.includes('dune') || key.includes('terrain')) return PRESET_GRADIENTS['alien-canyon'];
  if (key.includes('metaball') || key.includes('plasma') || key.includes('liquid')) return PRESET_GRADIENTS['metaball-lava'];
  if (key.includes('crystal') || key.includes('glass') || key.includes('torus') || key.includes('gem')) return PRESET_GRADIENTS['crystal-torus'];
  if (key.includes('audio') || key.includes('sound') || key.includes('music') || key.includes('spectrum') || key.includes('beat')) return PRESET_GRADIENTS['audio-spectrum'];
  if (key.includes('cyber') || key.includes('neon') || key.includes('crt') || key.includes('synthwave')) return PRESET_GRADIENTS['cyber-crt'];
  if (key.includes('aurora') || key.includes('nebula') || key.includes('cosmos')) return PRESET_GRADIENTS['aurora-flow'];
  if (key.includes('marble') || key.includes('tile') || key.includes('stone') || key.includes('concrete')) return PRESET_GRADIENTS['marble-tiles'];
  if (key.includes('basalt') || key.includes('rock') || key.includes('metal') || key.includes('rust')) return PRESET_GRADIENTS['basalt-pbr'];

  let hash = 0;
  for (let i = 0; i < preset.id.length; i += 1) {
    hash = (hash * 31 + preset.id.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
}

function getPresetBadges(preset: PresetDefinition): PresetBadgeMeta {
  const outputIds = new Set(
    preset.graph.nodes.filter((n) => n.type === 'mainOutput').map((n) => n.id)
  );
  const pbr =
    preset.graph.edges.some(
      (e) =>
        outputIds.has(e.target) &&
        (e.targetPort === 'albedo' ||
          e.targetPort === 'normal' ||
          e.targetPort === 'roughness' ||
          e.targetPort === 'height')
    ) || preset.category.toLowerCase().includes('pbr');

  let is3d = preset.category.toLowerCase().includes('3d') || preset.category.toLowerCase().includes('ray');
  let audio = preset.category.toLowerCase().includes('audio');
  let passNodeCount = 0;

  for (const node of preset.graph.nodes) {
    const def = getNodeDefinition(node.type);
    if (!def) continue;
    if (def.category === 'raymarch') is3d = true;
    if (def.category === 'audio') audio = true;
    if (def.requiresPass) passNodeCount += 1;
  }

  return {
    pbr,
    is3d,
    audio,
    multiPass: passNodeCount > 0,
    passCount: 1 + passNodeCount,
  };
}

export const PresetGalleryModal: React.FC = () => {
  const open = useStudioStore((s) => s.galleryOpen);
  const setOpen = useStudioStore((s) => s.setGalleryOpen);
  const activePresetId = useStudioStore((s) => s.activePresetId);
  const loadPreset = useStudioStore((s) => s.loadPreset);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = ['All'];
    for (const p of PRESETS) {
      if (!seen.has(p.category)) {
        seen.add(p.category);
        list.push(p.category);
      }
    }
    return list;
  }, []);

  const enriched = useMemo(
    () =>
      PRESETS.map((preset) => ({
        preset,
        gradient: getPresetGradient(preset),
        badges: getPresetBadges(preset),
      })),
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched.filter(({ preset, badges }) => {
      if (selectedCategory !== 'All' && preset.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const tagText = [
        badges.pbr ? 'pbr material' : '',
        badges.is3d ? '3d raymarch' : '',
        badges.audio ? 'audio reactive' : '',
        badges.multiPass ? 'multi-pass fbo' : '',
      ].join(' ');
      return `${preset.name} ${preset.category} ${preset.description} ${tagText}`
        .toLowerCase()
        .includes(q);
    });
  }, [enriched, query, selectedCategory]);

  return (
    <ModalDialog
      open={open}
      onClose={() => setOpen(false)}
      ariaLabelledBy={titleId}
      initialFocusRef={searchInputRef}
      className="max-h-[88vh] w-[calc(100vw-2rem)] max-w-6xl rounded-2xl border border-slate-400/20 bg-[#0b0f17] shadow-2xl"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-400/12 bg-[#0e131e] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-400/30 bg-gradient-to-br from-sky-500/20 via-indigo-500/15 to-fuchsia-500/20 text-sky-300">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-sm font-semibold text-slate-100">
              Preset Gallery
            </h1>
            <p className="text-[11px] text-slate-400">
              {PRESETS.length} procedural shaders, PBR materials, 3D raymarchers &amp; audio
              visualizers
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpen(false)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-400/10 hover:text-slate-100"
          aria-label="Close preset gallery"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Search & Category Chips */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-400/10 bg-[#090d14] px-5 py-3">
        <div className="relative min-w-[210px] max-w-xs flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search presets or tags (PBR, 3D, Audio)..."
            aria-label="Search presets"
            autoFocus
            className="h-8 w-full rounded-lg border border-slate-400/15 bg-[#121824] pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-400/60"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter presets by category">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                    : 'border-slate-400/15 bg-[#121824] text-slate-400 hover:border-slate-300/30 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Preset Cards Grid */}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-400/15 py-14 text-center">
            <p className="text-sm font-medium text-slate-300">No matching presets</p>
            <p className="mt-1 text-xs text-slate-500">
              Try another keyword or reset the category filter.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map(({ preset, gradient, badges }) => {
              const isActive = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    loadPreset(preset.id);
                    setOpen(false);
                  }}
                  className={`group flex flex-col overflow-hidden rounded-xl border text-left transition ${
                    isActive
                      ? 'border-sky-400/70 bg-[#131b29] ring-1 ring-sky-400/40'
                      : 'border-slate-400/15 bg-[#111621] hover:-translate-y-0.5 hover:border-sky-400/45 hover:bg-[#151c2b] hover:shadow-xl'
                  }`}
                >
                  {/* Procedural gradient preview header */}
                  <div
                    className="relative h-28 w-full overflow-hidden border-b border-slate-400/10"
                    style={{ background: gradient }}
                  >
                    {/* Subtle sheen & dot grid overlay */}
                    <div
                      className="absolute inset-0 opacity-25 transition-opacity group-hover:opacity-40"
                      style={{
                        backgroundImage:
                          'radial-gradient(rgba(255,255,255,0.45) 1px, transparent 1px)',
                        backgroundSize: '14px 14px',
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b0f17]/85 via-transparent to-black/15" />

                    {isActive && (
                      <span className="absolute top-2 right-2 rounded-full border border-sky-300/50 bg-sky-500/80 px-2 py-0.5 text-[9px] font-semibold tracking-wide text-white uppercase shadow">
                        Active
                      </span>
                    )}

                    <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
                      <span className="rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-sm">
                        {preset.category}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[10px] text-slate-200 backdrop-blur-sm">
                        <Layers className="h-2.5 w-2.5 text-sky-300" aria-hidden="true" />
                        {preset.graph.nodes.length}n · {preset.graph.edges.length}e
                      </span>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                    <div className="space-y-1">
                      <h2 className="text-[13px] font-semibold tracking-tight text-slate-100 group-hover:text-sky-200">
                        {preset.name}
                      </h2>
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                        {preset.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {badges.pbr && (
                        <span className="rounded border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-px font-mono text-[9px] font-semibold text-emerald-300">
                          PBR
                        </span>
                      )}
                      {badges.is3d && (
                        <span className="rounded border border-fuchsia-400/30 bg-fuchsia-500/15 px-1.5 py-px font-mono text-[9px] font-semibold text-fuchsia-300">
                          3D
                        </span>
                      )}
                      {badges.audio && (
                        <span className="rounded border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-px font-mono text-[9px] font-semibold text-cyan-300">
                          Audio
                        </span>
                      )}
                      {badges.multiPass && (
                        <span className="rounded border border-rose-400/30 bg-rose-500/15 px-1.5 py-px font-mono text-[9px] font-semibold text-rose-300">
                          Multi-Pass ({badges.passCount})
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center justify-between border-t border-slate-400/12 bg-[#0b0f17] px-5 py-2.5 text-[11px] text-slate-500">
        <span>
          Showing <span className="font-mono text-slate-300">{filtered.length}</span> of{' '}
          <span className="font-mono text-slate-300">{PRESETS.length}</span> presets · Press{' '}
          <kbd className="rounded border border-slate-400/20 px-1 font-mono text-slate-300">
            G
          </kbd>{' '}
          anytime to reopen
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md bg-slate-400/10 px-3 py-1 font-medium text-slate-200 transition hover:bg-slate-400/20"
        >
          Close
        </button>
      </div>
    </ModalDialog>
  );
};
