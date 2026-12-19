import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toJpeg, toPng } from 'html-to-image';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FolderOpen,
  Save,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  buildExportFilename,
  dataUrlToBlob,
  detectSavePickerCapabilities,
  saveImageWithPrompt,
  type ImageExportFormat,
  type SaveExportMode,
  type ShowDirectoryPickerFn,
  type ShowSaveFilePickerFn,
} from '../shared/exportImage';

interface SaveImageModalProps {
  open: boolean;
  defaultFilename: string;
  exportElementRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onAlert: (
    title: string,
    message: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
}

export const SaveImageModal: React.FC<SaveImageModalProps> = ({
  open,
  defaultFilename,
  exportElementRef,
  onClose,
  onAlert,
}) => {
  const { t } = useLanguage();
  const [filename, setFilename] = useState(defaultFilename || 'QT');
  const [format, setFormat] = useState<ImageExportFormat>('jpeg');
  const [exporting, setExporting] = useState(false);
  const [blockedReason, setBlockedReason] = useState<
    'iframe-restricted' | 'unsupported' | null
  >(null);

  const capabilities = useMemo(() => detectSavePickerCapabilities(), [open]);

  const canOfferNewTabPopout = useMemo(() => {
    if (typeof window === 'undefined' || !capabilities.isInIframe) return false;
    const host = window.location.hostname || '';
    // Google Apps Script sandbox URLs cannot be opened directly outside the script.google.com wrapper
    if (host.includes('googleusercontent.com')) return false;
    return /^https?:$/.test(window.location.protocol);
  }, [capabilities.isInIframe]);

  useEffect(() => {
    if (open) {
      setFilename(defaultFilename || 'QT');
      setBlockedReason(null);
    }
  }, [open, defaultFilename]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, exporting, onClose]);

  if (!open) return null;

  const triggerBrowserDownload = (blob: Blob, downloadName: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = downloadName;
    link.href = blobUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  };

  const renderElementBlob = async (): Promise<Blob> => {
    const target = exportElementRef.current;
    if (!target) {
      throw new Error(t('ไม่พบต้นฉบับเอกสาร', 'Quotation preview element not found'));
    }
    const options = {
      quality: 0.94,
      pixelRatio: 2,
      backgroundColor: '#ffffff',
    };
    let dataUrl: string;
    try {
      dataUrl =
        format === 'png'
          ? await toPng(target, options)
          : await toJpeg(target, options);
    } catch {
      const safeOptions = { ...options, skipFonts: true };
      dataUrl =
        format === 'png'
          ? await toPng(target, safeOptions)
          : await toJpeg(target, safeOptions);
    }
    return dataUrlToBlob(dataUrl);
  };

  const handleSave = async (mode: SaveExportMode) => {
    if (!exportElementRef.current) return;
    const finalFileName = buildExportFilename(
      filename,
      format,
      defaultFilename || 'QT'
    );
    const win = window as Window & {
      showDirectoryPicker?: ShowDirectoryPickerFn;
      showSaveFilePicker?: ShowSaveFilePickerFn;
    };

    setExporting(true);
    setBlockedReason(null);
    try {
      const result = await saveImageWithPrompt({
        filename: finalFileName,
        format,
        mode,
        showDirectoryPicker: win.showDirectoryPicker,
        showSaveFilePicker: win.showSaveFilePicker,
        getBlob: renderElementBlob,
        triggerDownload: triggerBrowserDownload,
      });

      if (result.status === 'cancelled') {
        return;
      }

      if (result.status === 'blocked') {
        // Fallback directly to browser download so user never hits a dead end
        const blob = await renderElementBlob();
        triggerBrowserDownload(blob, finalFileName);
        onClose();
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          t(`บันทึกรูปภาพ ${finalFileName} เรียบร้อยแล้ว`, `Saved ${finalFileName} successfully`),
          'success'
        );
        return;
      }

      onClose();
      if (result.method === 'directory-picker') {
        onAlert(
          t('บันทึกสำเร็จ', 'Saved Successfully'),
          t(
            `บันทึกไฟล์ ${result.fileName} ลงในโฟลเดอร์ "${result.folderName}" เรียบร้อยแล้ว`,
            `Saved ${result.fileName} into folder "${result.folderName}" successfully`
          ),
          'success'
        );
      } else if (result.method === 'save-picker') {
        onAlert(
          t('บันทึกสำเร็จ', 'Saved Successfully'),
          t(
            `บันทึกไฟล์ ${result.fileName} ไปยังตำแหน่งที่เลือกเรียบร้อยแล้ว`,
            `Saved ${result.fileName} to your chosen folder successfully`
          ),
          'success'
        );
      } else {
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          t(
            `บันทึกรูปภาพ ${result.fileName} เรียบร้อยแล้ว`,
            `Saved ${result.fileName} successfully`
          ),
          'success'
        );
      }
    } catch (err) {
      try {
        const blob = await renderElementBlob();
        triggerBrowserDownload(blob, finalFileName);
        onClose();
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          t(`บันทึกรูปภาพ ${finalFileName} เรียบร้อยแล้ว`, `Saved ${finalFileName} successfully`),
          'success'
        );
      } catch (dlErr) {
        onAlert(
          t('ข้อผิดพลาด', 'Error'),
          t(
            `ไม่สามารถบันทึกรูปภาพได้: ${dlErr instanceof Error ? dlErr.message : String(dlErr)}`,
            `Unable to export image: ${dlErr instanceof Error ? dlErr.message : String(dlErr)}`
          ),
          'error'
        );
      }
    } finally {
      setExporting(false);
    }
  };

  const finalPreviewName = buildExportFilename(
    filename,
    format,
    defaultFilename || 'QT'
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('บันทึกรูปภาพ', 'Save Quotation Image')}
    >
      <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden max-h-full flex flex-col animate-modal-enter">
        <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FolderOpen className="w-4 h-4 text-[#16325C] dark:text-sky-400 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {t('บันทึกรูปภาพ', 'Save Image')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            aria-label={t('ปิดหน้าต่างบันทึกรูปภาพ', 'Close Save Image dialog')}
            className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave('save-as');
          }}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden scroll-touch p-4 sm:p-5 space-y-4">
          <div>
            <label
              htmlFor="qt-export-filename"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {t('ชื่อไฟล์ (File Name)', 'File Name')}
            </label>
            <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111B] overflow-hidden focus-within:border-[#16325C] dark:focus-within:border-sky-400">
              <input
                id="qt-export-filename"
                type="text"
                autoFocus
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder={defaultFilename || 'QT'}
                className="flex-1 min-w-0 min-h-[42px] bg-transparent px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
              />
              <span className="px-3 py-2 text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 border-l border-slate-200 dark:border-slate-700 shrink-0">
                .{format === 'png' ? 'png' : 'jpg'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t('ไฟล์ที่จะบันทึก:', 'Output file:')}{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {finalPreviewName}
              </strong>
            </p>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('รูปแบบไฟล์รูปภาพ (Format)', 'Image Format')}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'jpeg' as const,
                    label: 'JPEG (.jpg)',
                    desc: t('ขนาดกะทัดรัด คมชัด', 'Compact & sharp'),
                  },
                  {
                    id: 'png' as const,
                    label: 'PNG (.png)',
                    desc: t('ความละเอียดสูงสุด', 'Lossless quality'),
                  },
                ] as const
              ).map((opt) => {
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    aria-pressed={active}
                    className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'border-[#16325C] dark:border-sky-500 bg-[#16325C]/5 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`text-xs font-bold ${
                        active
                          ? 'text-[#16325C] dark:text-sky-300'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {blockedReason && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 p-3 space-y-2 text-[11px] text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {blockedReason === 'iframe-restricted'
                    ? t(
                        'หน้าต่างพรีวิว (Iframe) จำกัดการเปิดหน้าต่างเลือกโฟลเดอร์ของเบราว์เซอร์',
                        'This embedded frame restricts the browser folder picker.'
                      )
                    : t(
                        'เบราว์เซอร์หรืออุปกรณ์นี้ยังไม่รองรับหน้าต่างเลือกโฟลเดอร์โดยตรง',
                        'This browser or device does not support the direct folder picker.'
                      )}
                </span>
              </div>
              <p className="leading-relaxed text-amber-800 dark:text-amber-300">
                {t(
                  'วิธีให้ถามเลือกโฟลเดอร์ทุกครั้ง: (1) เปิดหน้าเว็บในแท็บใหม่แบบเต็มหน้าจอ หรือ (2) เปิดการตั้งค่าเบราว์เซอร์ > Downloads > เปิด "ถามตำแหน่งที่ตั้งในการบันทึกไฟล์ทุกครั้ง" แล้วกดดาวน์โหลด',
                  'To choose a folder on every save: open the app in a full browser tab, or enable "Ask where to save each file before downloading" in browser settings.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {canOfferNewTabPopout && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16325C] hover:bg-[#1E4278] text-white font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t('เปิดแท็บใหม่เพื่อเลือกโฟลเดอร์', 'Open in New Tab')}</span>
                  </a>
                )}
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleSave('download')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-400 dark:border-amber-600 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100/70 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('ดาวน์โหลดไฟล์เลย', 'Download Now')}</span>
                </button>
              </div>
            </div>
          )}

          </div>

          <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 order-3 sm:order-1 disabled:opacity-50 whitespace-nowrap"
            >
              {t('ยกเลิก', 'Cancel')}
            </button>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 order-1 sm:order-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleSave('download')}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors order-2 sm:order-1 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{t('ดาวน์โหลดเลย', 'Download')}</span>
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#16325C] hover:bg-[#1E4278] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 text-white transition-colors order-1 sm:order-2 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {exporting
                    ? t('กำลังบันทึก...', 'Saving...')
                    : 'Save'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
