import React, { useId, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { ModalDialog } from './ModalDialog';

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; desc: string }>;
}> = [
  {
    title: 'Node Canvas',
    items: [
      { keys: ['Space', 'Tab', 'Ctrl+K'], desc: 'Open Quick-Add node palette' },
      { keys: ['Double Click'], desc: 'Spawn a node at cursor position' },
      { keys: ['Drag Empty'], desc: 'Pan the infinite canvas' },
      { keys: ['Shift', 'Drag'], desc: 'Marquee box select multiple nodes' },
      { keys: ['Wheel'], desc: 'Zoom centered on cursor' },
      { keys: ['F'], desc: 'Fit entire shader graph in view' },
      { keys: ['G'], desc: 'Open Preset Gallery' },
    ],
  },
  {
    title: 'Editing & Wiring',
    items: [
      { keys: ['Drag Port'], desc: 'Connect output port to compatible input' },
      { keys: ['Click Wire'], desc: 'Select connection to remove it' },
      { keys: ['Delete', 'Backspace'], desc: 'Delete selected nodes or wire' },
      { keys: ['Ctrl+D'], desc: 'Duplicate selected nodes & internal wires' },
      { keys: ['Ctrl+G'], desc: 'Group selected nodes into a frame' },
      { keys: ['Ctrl+Z'], desc: 'Undo last edit' },
      { keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], desc: 'Redo undone edit' },
      { keys: ['3D Drag / Wheel'], desc: 'Orbit & zoom 3D preview camera' },
      { keys: ['Esc'], desc: 'Close modal or cancel wire drag' },
    ],
  },
];

export const ShortcutsModal: React.FC = () => {
  const open = useStudioStore((s) => s.shortcutsOpen);
  const setOpen = useStudioStore((s) => s.setShortcutsOpen);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  return (
    <ModalDialog
      open={open}
      onClose={() => setOpen(false)}
      ariaLabelledBy={titleId}
      initialFocusRef={closeBtnRef}
      className="max-h-[86vh] w-[calc(100vw-2rem)] max-w-xl rounded-2xl border border-slate-400/20 bg-[#0e121a] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-400/12 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <Keyboard className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="text-sm font-semibold text-slate-100">
              Keyboard Shortcuts
            </h1>
            <p className="text-[11px] text-slate-400">Fast graph authoring controls</p>
          </div>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          autoFocus
          onClick={() => setOpen(false)}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-400/10 hover:text-slate-100"
          aria-label="Close keyboard shortcuts"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid gap-5 overflow-y-auto p-5 sm:grid-cols-2">
        {SHORTCUT_GROUPS.map((group) => (
          <div key={group.title} className="space-y-2.5">
            <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {group.title}
            </h2>
            <div className="space-y-2">
              {group.items.map((item) => (
                <div
                  key={item.desc}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-400/10 bg-[#141a25]/60 px-2.5 py-2"
                >
                  <span className="text-xs text-slate-300">{item.desc}</span>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="rounded border border-slate-400/25 bg-[#090b10] px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-300"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-slate-400/12 px-5 py-3 text-[11px] text-slate-500">
        <span>Shortcuts pause automatically while typing in inputs.</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md bg-slate-400/10 px-3 py-1 font-medium text-slate-200 transition hover:bg-slate-400/20"
        >
          Done
        </button>
      </div>
    </ModalDialog>
  );
};
