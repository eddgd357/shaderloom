import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { WebGL2Engine } from '@/renderer/WebGL2Engine';
import { TopBar } from '@/components/TopBar';
import { CanvasEditor } from '@/components/CanvasEditor';
import { PreviewViewport } from '@/components/PreviewViewport';
import { InspectorPanel } from '@/components/InspectorPanel';
import { NodePaletteModal } from '@/components/NodePaletteModal';
import { ExportModal } from '@/components/ExportModal';
import { PresetGalleryModal } from '@/components/PresetGalleryModal';
import { ShortcutsModal } from '@/components/ShortcutsModal';
import { ToastContainer } from '@/components/ToastContainer';

export const App: React.FC = () => {
  const [engine, setEngine] = useState<WebGL2Engine | null>(null);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [rightWidth, setRightWidth] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1400 ? 460 : 420
  );
  const [previewRatio, setPreviewRatio] = useState<number>(0.54);

  const rightColRef = useRef<HTMLDivElement | null>(null);
  const resizingHRef = useRef(false);
  const resizingVRef = useRef(false);

  const handleEngineReady = useCallback(
    (instance: WebGL2Engine | null, canvas: HTMLCanvasElement | null) => {
      setEngine(instance);
      setPreviewCanvas(canvas);
    },
    []
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (resizingHRef.current) {
        const nextWidth = window.innerWidth - e.clientX;
        setRightWidth(Math.max(360, Math.min(620, nextWidth)));
      }
      if (resizingVRef.current && rightColRef.current) {
        const rect = rightColRef.current.getBoundingClientRect();
        const ratio = (e.clientY - rect.top) / Math.max(1, rect.height);
        setPreviewRatio(Math.max(0.32, Math.min(0.74, ratio)));
      }
    };

    const onPointerUp = () => {
      resizingHRef.current = false;
      resizingVRef.current = false;
      document.body.style.cursor = '';
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#090b10] text-slate-100">
      <TopBar />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left / Center Infinite Node Graph Canvas */}
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <CanvasEditor />
        </div>

        {/* Horizontal Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize preview and inspector sidebar"
          onPointerDown={() => {
            resizingHRef.current = true;
            document.body.style.cursor = 'col-resize';
          }}
          className="group relative z-20 w-1 shrink-0 cursor-col-resize bg-[#0b0f17] select-none transition-colors hover:bg-sky-500/45"
        >
          <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-slate-400/15 group-hover:bg-sky-400/80" />
        </div>

        {/* Right Column: Live WebGL2 Preview + Inspector */}
        <aside
          ref={rightColRef}
          aria-label="Preview and Inspector"
          style={{ width: `${rightWidth}px` }}
          className="flex min-h-0 shrink-0 flex-col overflow-hidden bg-[#0d1118]"
        >
          {/* Preview Viewport (~54% height default) */}
          <div
            style={{ height: `${previewRatio * 100}%` }}
            className="min-h-0 shrink-0 overflow-hidden"
          >
            <PreviewViewport onEngineReady={handleEngineReady} />
          </div>

          {/* Vertical Resize Handle */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize preview viewport and inspector panel"
            onPointerDown={() => {
              resizingVRef.current = true;
              document.body.style.cursor = 'row-resize';
            }}
            className="group relative z-20 h-1 shrink-0 cursor-row-resize bg-[#0b0f17] select-none transition-colors hover:bg-sky-500/45"
          >
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-slate-400/15 group-hover:bg-sky-400/80" />
          </div>

          {/* Inspector Panel (~46% height default) */}
          <div className="min-h-0 flex-1 overflow-hidden">
            <InspectorPanel />
          </div>
        </aside>
      </main>

      {/* Modals & Toasts */}
      <NodePaletteModal />
      <PresetGalleryModal />
      <ExportModal engine={engine} canvas={previewCanvas} />
      <ShortcutsModal />
      <ToastContainer />
    </div>
  );
};

export default App;
