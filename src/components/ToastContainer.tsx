import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useStudioStore, type ToastKind } from '@/store/useStudioStore';

const STYLE_MAP: Record<
  ToastKind,
  { border: string; icon: React.ReactNode; bg: string }
> = {
  info: {
    border: 'border-sky-400/30',
    bg: 'bg-[#0e1522]/95',
    icon: <Info className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />,
  },
  success: {
    border: 'border-emerald-400/30',
    bg: 'bg-[#0d1917]/95',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />,
  },
  warning: {
    border: 'border-amber-400/35',
    bg: 'bg-[#1c160b]/95',
    icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />,
  },
  error: {
    border: 'border-rose-400/35',
    bg: 'bg-[#1f1014]/95',
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />,
  },
};

function supportsNativePopover(): boolean {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
}

export const ToastContainer: React.FC = () => {
  const toasts = useStudioStore((s) => s.toasts);
  const removeToast = useStudioStore((s) => s.removeToast);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const dismissRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const announcedIdsRef = useRef<Set<string>>(new Set());
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const hasPopover = supportsNativePopover();

  // Promote/demote native popover="manual" top-layer stack as toasts appear or clear
  useEffect(() => {
    if (!hasPopover) return;
    const el = popoverRef.current;
    if (!el) return;

    try {
      const isOpen = el.matches(':popover-open');
      if (toasts.length > 0 && !isOpen) {
        el.showPopover();
      } else if (toasts.length === 0 && isOpen) {
        el.hidePopover();
      }
    } catch {
      // Ignore if element is detached or popover state transitions concurrently
    }
  }, [toasts.length, hasPopover]);

  // Announce newly added toasts via ariaNotify() when available, with pre-mounted live-region fallback
  useEffect(() => {
    const activeIds = new Set(toasts.map((t) => t.id));
    for (const id of announcedIdsRef.current) {
      if (!activeIds.has(id)) {
        announcedIdsRef.current.delete(id);
      }
    }

    const added = toasts.filter((t) => !announcedIdsRef.current.has(t.id));
    if (added.length === 0) return;

    for (const t of added) {
      announcedIdsRef.current.add(t.id);
    }

    const doc = document as Document & { ariaNotify?: (msg: string) => void };
    if (typeof doc.ariaNotify === 'function') {
      for (const t of added) {
        doc.ariaNotify(t.message);
      }
      return;
    }

    const combined = added.map((t) => t.message).join('. ');
    setLiveAnnouncement('');
    const rafId = window.requestAnimationFrame(() => {
      setLiveAnnouncement(combined);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [toasts]);

  const handleDismiss = (id: string, index: number) => {
    const remaining = toasts.filter((t) => t.id !== id);
    removeToast(id);

    if (remaining.length > 0) {
      const nextToast = remaining[Math.min(index, remaining.length - 1)];
      window.requestAnimationFrame(() => {
        dismissRefs.current.get(nextToast.id)?.focus();
      });
    }
  };

  return (
    <div role="region" aria-label="Notifications">
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <div
        ref={popoverRef}
        {...(hasPopover ? ({ popover: 'manual' } as Record<string, string>) : {})}
        className={
          hasPopover
            ? 'mwg-toast-region'
            : toasts.length > 0
              ? 'pointer-events-none fixed right-4 bottom-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2'
              : 'hidden'
        }
      >
        {toasts.map((toast, index) => {
          const s = STYLE_MAP[toast.kind];
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex w-fit max-w-[min(360px,calc(100vw-2rem))] items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-md break-words motion-safe:transition-all motion-reduce:transition-none ${s.border} ${s.bg}`}
            >
              <span className="mt-0.5 shrink-0">{s.icon}</span>
              <span className="min-w-0 flex-1 leading-snug break-words">{toast.message}</span>
              <button
                ref={(el) => {
                  if (el) {
                    dismissRefs.current.set(toast.id, el);
                  } else {
                    dismissRefs.current.delete(toast.id);
                  }
                }}
                type="button"
                onClick={() => handleDismiss(toast.id, index)}
                className="ml-1 shrink-0 rounded p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
