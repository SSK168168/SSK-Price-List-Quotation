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
      <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-[#16325C] dark:text-sky-400 flex items-center justify-center mx-auto">
        <Info className="w-6 h-6" />
      </div>
    ),
    success: (
      <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
        <CheckCircle2 className="w-6 h-6" />
      </div>
    ),
    error: (
      <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
        <XCircle className="w-6 h-6" />
      </div>
    ),
    warning: (
      <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
        <AlertTriangle className="w-6 h-6" />
      </div>
    ),
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialog-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm max-h-full overflow-y-auto overflow-x-hidden scroll-touch shadow-2xl p-5 sm:p-6 text-center space-y-4 animate-modal-enter">
        {iconMap[dialog.variant]}
        <div className="space-y-1.5 min-w-0">
          <h3
            id="dialog-title"
            className="text-base font-bold text-slate-900 dark:text-slate-100 break-words"
          >
            {dialog.title}
          </h3>
          {dialog.message && (
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed break-words">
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
              className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-400"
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
            className={`min-h-[42px] px-5 py-2 rounded-lg text-xs font-semibold text-white transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 ${
              dialog.mode === 'confirm'
                ? 'bg-rose-600 hover:bg-rose-700 focus:ring-rose-500'
                : 'bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 focus:ring-sky-400'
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
