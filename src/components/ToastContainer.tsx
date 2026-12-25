import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useStudioStore, type ToastKind } from '@/store/useStudioStore';

const STYLE_MAP: Record<
  ToastKind,
  { border: string; icon: React.ReactNode; bg: string }
> = {
  info: {
    border: 'border-sky-400/30',
    bg: 'bg-[#0e1522]/95',
    icon: <Info className="h-4 w-4 shrink-0 text-sky-400" />,
  },
  success: {
    border: 'border-emerald-400/30',
    bg: 'bg-[#0d1917]/95',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />,
  },
  warning: {
    border: 'border-amber-400/35',
    bg: 'bg-[#1c160b]/95',
    icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />,
  },
  error: {
    border: 'border-rose-400/35',
    bg: 'bg-[#1f1014]/95',
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />,
  },
};

export const ToastContainer: React.FC = () => {
  const toasts = useStudioStore((s) => s.toasts);
  const removeToast = useStudioStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((toast) => {
        const s = STYLE_MAP[toast.kind];
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-md transition-all ${s.border} ${s.bg}`}
            role="status"
          >
            {s.icon}
            <span className="leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="ml-1 rounded p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
