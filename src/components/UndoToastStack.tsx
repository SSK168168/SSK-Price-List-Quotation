import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { resolveUndoToastText, UndoToastItem } from '../shared/undoHelpers';

interface UndoToastStackProps {
  toasts: UndoToastItem[];
  onDismiss: (id: string) => void;
}

export const UndoToastStack: React.FC<UndoToastStackProps> = ({ toasts, onDismiss }) => {
  const { lang, t } = useLanguage();
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-[calc(4.75rem+var(--safe-area-bottom))] md:bottom-[max(1.5rem,var(--safe-area-bottom))] left-1/2 -translate-x-1/2 z-[85] flex flex-col gap-2 w-[min(92vw,520px)] pointer-events-none no-print"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const isBusy = busyId === toast.id;
        const resolved = resolveUndoToastText(toast, lang);
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto relative overflow-hidden rounded-2xl bg-[#242428]/92 dark:bg-[#242428]/95 backdrop-blur-2xl text-white border border-[var(--macos-hairline)] shadow-[inset_0_0.5px_0_rgba(255,255,255,0.12),0_12px_32px_rgba(0,0,0,0.35)] px-4 py-2.5 flex items-center gap-3 animate-toast-enter"
          >
            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-[13px] font-medium text-[#F5F5F7] leading-snug line-clamp-2">
                {resolved.message}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={async () => {
                if (isBusy) return;
                setBusyId(toast.id);
                try {
                  await toast.onUndo();
                } finally {
                  setBusyId(null);
                  onDismiss(toast.id);
                }
              }}
              className="shrink-0 min-h-[34px] px-3.5 py-1.5 rounded-full bg-[#0A84FF]/22 hover:bg-[#0A84FF]/32 active:scale-[0.97] text-[#409CFF] font-semibold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0A84FF]/40"
            >
              <RotateCcw size={13} className={isBusy ? 'animate-spin' : ''} />
              {resolved.actionLabel}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (isBusy) return;
                // Proceed immediately with the latest command (dismiss without undoing)
                onDismiss(toast.id);
              }}
              aria-label={t('ปิดและดำเนินการตามคำสั่งล่าสุด', 'Dismiss and keep latest change')}
              title={t('ปิดและดำเนินการทันที', 'Dismiss and keep change')}
              className="shrink-0 min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-full text-[#98989D] hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0A84FF]/40"
            >
              <X size={14} />
            </button>
            <span
              className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0A84FF] origin-left animate-undo-progress"
              style={{ animationDuration: `${toast.durationMs}ms` }}
            />
          </div>
        );
      })}
    </div>
  );
};
