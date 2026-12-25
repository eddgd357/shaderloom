import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { CATEGORY_META, type NodeCategory, type NodeDefinition } from '@/core/types';
import { NODE_REGISTRY } from '@/core/nodes/registry';
import { useStudioStore } from '@/store/useStudioStore';
import { ModalDialog } from './ModalDialog';

const CATEGORY_ORDER: NodeCategory[] = [
  'inputs',
  'noise',
  'sdf',
  'math',
  'color',
  'effects',
  'output',
];

function fuzzyScore(query: string, def: NodeDefinition): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const hay = `${def.label} ${def.type} ${CATEGORY_META[def.category].label} ${def.description}`.toLowerCase();
  const labelLower = def.label.toLowerCase();

  if (labelLower === q) return 100;
  if (labelLower.startsWith(q)) return 80;
  if (labelLower.includes(q)) return 60;
  if (hay.includes(q)) return 40;

  // Subsequence fuzzy check
  let qi = 0;
  for (let i = 0; i < labelLower.length && qi < q.length; i += 1) {
    if (labelLower[i] === q[qi]) qi += 1;
  }
  if (qi === q.length) return 20;

  return 0;
}

export const NodePaletteModal: React.FC = () => {
  const open = useStudioStore((s) => s.paletteOpen);
  const palettePos = useStudioStore((s) => s.palettePos);
  const closePalette = useStudioStore((s) => s.closePalette);
  const addNode = useStudioStore((s) => s.addNode);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<NodeCategory | 'all'>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const titleId = useId();

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedCategory('all');
      setActiveIndex(0);
    }
  }, [open]);

  const allNodes = useMemo(() => Object.values(NODE_REGISTRY), []);

  const filtered = useMemo(() => {
    return allNodes
      .filter((def) => selectedCategory === 'all' || def.category === selectedCategory)
      .map((def) => ({ def, score: fuzzyScore(query, def) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const catDiff =
          CATEGORY_ORDER.indexOf(a.def.category) -
          CATEGORY_ORDER.indexOf(b.def.category);
        if (catDiff !== 0) return catDiff;
        return a.def.label.localeCompare(b.def.label);
      })
      .map((item) => item.def);
  }, [allNodes, query, selectedCategory]);

  const grouped = useMemo(() => {
    const map = new Map<NodeCategory, NodeDefinition[]>();
    for (const def of filtered) {
      const list = map.get(def.category) ?? [];
      list.push(def);
      map.set(def.category, list);
    }
    return CATEGORY_ORDER.filter((cat) => map.has(cat)).map((cat) => ({
      category: cat,
      meta: CATEGORY_META[cat],
      nodes: map.get(cat)!,
    }));
  }, [filtered]);

  const flatList = useMemo(() => grouped.flatMap((g) => g.nodes), [grouped]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, selectedCategory]);

  useEffect(() => {
    if (open) {
      itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const spawn = (type: string) => {
    addNode(type, palettePos ?? undefined);
    closePalette();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatList.length === 0 ? 0 : (prev + 1) % flatList.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatList.length === 0 ? 0 : (prev - 1 + flatList.length) % flatList.length
      );
    } else if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      const target = flatList[activeIndex];
      if (target) spawn(target.type);
    }
  };

  let flatCursor = -1;

  return (
    <ModalDialog
      open={open}
      onClose={closePalette}
      ariaLabelledBy={titleId}
      initialFocusRef={inputRef}
      onKeyDown={handleKeyDown}
      className="mwg-dialog--top max-h-[76vh] w-[calc(100vw-2rem)] max-w-2xl rounded-2xl border border-slate-400/20 bg-[#0e121a] shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
    >
      <h1 id={titleId} className="visually-hidden">
        Add Shader Node
      </h1>

      {/* Search header */}
      <div className="flex items-center gap-2.5 border-b border-slate-400/12 px-4 py-3">
        <Search className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search nodes by name, category, or effect (e.g. Simplex, Sobel, Bloom)..."
          aria-label="Search shader nodes"
          className="w-full rounded-md bg-transparent text-sm text-slate-100 placeholder-slate-500"
        />
        <button
          type="button"
          onClick={closePalette}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-400/15 hover:text-slate-100"
          aria-label="Close node palette"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Category chips */}
      <div
        className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-400/10 bg-[#0b0f17] px-3 py-2"
        role="group"
        aria-label="Filter nodes by category"
      >
        <button
          type="button"
          aria-pressed={selectedCategory === 'all'}
          onClick={() => setSelectedCategory('all')}
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
            selectedCategory === 'all'
              ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
              : 'border-slate-400/15 bg-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          All ({allNodes.length})
        </button>
        {CATEGORY_ORDER.map((cat) => {
          const meta = CATEGORY_META[cat];
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedCategory(cat)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                active
                  ? 'border-slate-300/40 bg-slate-400/15 text-white'
                  : 'border-slate-400/12 bg-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: meta.accent }}
              />
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto p-2">
        {grouped.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Sparkles className="mb-2 h-6 w-6 text-slate-600" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-300">No matching nodes</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Try another keyword or clear the category filter.
            </p>
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.category} className="mb-2.5 last:mb-0">
              <div className="flex items-center gap-1.5 px-2.5 py-1">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: group.meta.accent }}
                />
                <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  {group.meta.label}
                </span>
              </div>
              <div className="space-y-0.5">
                {group.nodes.map((def) => {
                  flatCursor += 1;
                  const idx = flatCursor;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={def.type}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => spawn(def.type)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition ${
                        isActive
                          ? 'bg-sky-500/15 ring-1 ring-sky-400/35'
                          : 'hover:bg-slate-400/10'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            {def.label}
                          </span>
                          {def.requiresPass && (
                            <span className="rounded border border-rose-400/30 bg-rose-500/15 px-1.5 py-px font-mono text-[9px] font-semibold text-rose-300">
                              FBO
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          {def.description}
                        </p>
                      </div>
                      <span
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          color: group.meta.accent,
                          backgroundColor: `${group.meta.accent}18`,
                        }}
                      >
                        {group.meta.label.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer hints */}
      <div className="flex items-center justify-between border-t border-slate-400/10 bg-[#0b0f17] px-4 py-2 text-[10px] text-slate-500">
        <div className="flex items-center gap-3">
          <span>
            <kbd className="rounded border border-slate-400/20 px-1 py-0.5 font-mono text-slate-400">
              ↑↓
            </kbd>{' '}
            Navigate
          </span>
          <span>
            <kbd className="rounded border border-slate-400/20 px-1 py-0.5 font-mono text-slate-400">
              Enter
            </kbd>{' '}
            Spawn node
          </span>
          <span>
            <kbd className="rounded border border-slate-400/20 px-1 py-0.5 font-mono text-slate-400">
              Esc
            </kbd>{' '}
            Close
          </span>
        </div>
        <span>{flatList.length} available</span>
      </div>
    </ModalDialog>
  );
};
