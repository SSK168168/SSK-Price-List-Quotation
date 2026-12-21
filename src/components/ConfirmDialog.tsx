import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { isImeComposingEvent, shouldHandleEscapeKey } from '../shared/keyboardNav';

export interface DialogState {
  open: boolean;
  mode: 'alert' | 'confirm';
  variant: 'info' | 'success' | 'error' | 'warning';
  title: string;
  message: string;
  onConfirm?: () => void;
}

interface ConfirmDialogProps {
  dialog: DialogState;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  const { t } = useLanguage();
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!dialog.open) return;
    if (dialog.mode === 'confirm') {
      cancelBtnRef.current?.focus();
    } else {
      confirmBtnRef.current?.focus();
    }
    const handleKey = (e: KeyboardEvent) => {
      if (isImeComposingEvent(e)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter') {
        if (dialog.mode === 'alert') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        } else if (dialog.mode === 'confirm') {
          if (document.activeElement === cancelBtnRef.current) {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else if (document.activeElement === confirmBtnRef.current) {
            e.preventDefault();
            e.stopPropagation();
            const cb = dialog.onConfirm;
            onClose();
            if (cb) cb();
          }
        }
      } else if (
        dialog.mode === 'confirm' &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab')
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement === cancelBtnRef.current) {
          confirmBtnRef.current?.focus();
        } else {
          cancelBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [dialog, onClose]);

  if (!dialog.open) return null;

  const iconMap = {
    info: (
      <div className="w-12 h-12 rounded-full bg-[#007AFF]/[0.12] dark:bg-[#0A84FF]/[0.18] text-[#007AFF] dark:text-[#0A84FF] flex items-center justify-center mx-auto">
        <Info className="w-6 h-6" />
      </div>
    ),
    success: (
      <div className="w-12 h-12 rounded-full bg-[#34C759]/[0.12] dark:bg-[#30D158]/[0.18] text-[#34C759] dark:text-[#30D158] flex items-center justify-center mx-auto">
        <CheckCircle2 className="w-6 h-6" />
      </div>
    ),
    error: (
      <div className="w-12 h-12 rounded-full bg-[#FF3B30]/[0.12] dark:bg-[#FF453A]/[0.18] text-[#FF3B30] dark:text-[#FF453A] flex items-center justify-center mx-auto">
        <XCircle className="w-6 h-6" />
      </div>
    ),
    warning: (
      <div className="w-12 h-12 rounded-full bg-[#FF9500]/[0.12] dark:bg-[#FF9F0A]/[0.18] text-[#FF9500] dark:text-[#FF9F0A] flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6" />
      </div>
    ),
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
    >
      <div className="macos-sheet w-full max-w-sm max-h-full overflow-y-auto overflow-x-hidden scroll-touch p-6 text-center space-y-4 animate-modal-enter">
        {iconMap[dialog.variant]}
        <div className="space-y-1.5 min-w-0">
          <h3
            id="dialog-title"
            className="text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] break-words"
          >
            {dialog.title}
          </h3>
          {dialog.message && (
            <p className="text-sm text-[var(--macos-text-secondary)] leading-relaxed break-words">
              {dialog.message}
            </p>
          )}
        </div>
        <div className="flex items-center justify-center gap-2.5 pt-1">
          {dialog.mode === 'confirm' && (
            <button
              ref={cancelBtnRef}
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors focus:outline-none focus-visible:ring-[3px] focus-visible:ring-[#007AFF]/35 dark:focus-visible:ring-[#0A84FF]/40"
            >
              {t('ยกเลิก', 'Cancel')}
            </button>
          )}
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={() => {
              const cb = dialog.onConfirm;
              onClose();
              if (dialog.mode === 'confirm' && cb) cb();
            }}
            className={`min-h-[42px] px-5 py-2 rounded-full text-xs font-semibold text-white transition-colors shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] focus:outline-none focus-visible:ring-[3px] ${
              dialog.mode === 'confirm'
                ? 'bg-[#FF3B30] hover:bg-[#E0342B] dark:bg-[#FF453A] dark:hover:bg-[#FF6961] focus-visible:ring-[#FF3B30]/40 dark:focus-visible:ring-[#FF453A]/45'
                : 'bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] focus-visible:ring-[#007AFF]/40 dark:focus-visible:ring-[#0A84FF]/45'
            }`}
          >
            {dialog.mode === 'confirm' ? t('ยืนยัน', 'Confirm') : t('ตกลง', 'OK')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
