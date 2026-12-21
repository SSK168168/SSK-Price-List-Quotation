import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toJpeg, toPng } from 'html-to-image';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FolderOpen,
  Save,
  Share2,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { createServerExportDownloadUrl } from '../services/api';
import {
  buildExportFilename,
  dataUrlToBlob,
  detectSavePickerCapabilities,
  getExportMimeType,
  saveImageWithPrompt,
  type ImageExportFormat,
  type SaveExportMode,
  type ShowDirectoryPickerFn,
  type ShowSaveFilePickerFn,
} from '../shared/exportImage';
import { isTopmostDialog, shouldHandleEscapeKey } from '../shared/keyboardNav';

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

const EXPORT_STYLE_PROPERTIES = [
  'display',
  'box-sizing',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'overflow',
  'overflow-x',
  'overflow-y',
  'visibility',
  'opacity',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'justify-content',
  'align-items',
  'align-self',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'table-layout',
  'border-collapse',
  'border-spacing',
  'vertical-align',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'background-color',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant-numeric',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration-line',
  'white-space',
  'word-break',
  'overflow-wrap',
  'object-fit',
  'transform',
  'fill',
  'stroke',
];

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
  const [previewFallbackUrl, setPreviewFallbackUrl] = useState<string | null>(null);

  const cachedRenderRef = useRef<{
    format: ImageExportFormat;
    dataUrl: string;
    blob: Blob;
  } | null>(null);
  const inFlightRenderRef = useRef<{
    format: ImageExportFormat;
    promise: Promise<{ dataUrl: string; blob: Blob }>;
  } | null>(null);

  const capabilities = useMemo(() => detectSavePickerCapabilities(), [open]);

  const canOfferNewTabPopout = useMemo(() => {
    if (typeof window === 'undefined' || !capabilities.isInIframe) return false;
    const host = window.location.hostname || '';
    if (host.includes('googleusercontent.com')) return false;
    return /^https?:$/.test(window.location.protocol);
  }, [capabilities.isInIframe]);

  const supportsFileShare = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return typeof navigator.share === 'function' && typeof File !== 'undefined';
  }, [open]);

  useEffect(() => {
    if (open) {
      setFilename(defaultFilename || 'QT');
      setBlockedReason(null);
      setPreviewFallbackUrl(null);
      cachedRenderRef.current = null;
      inFlightRenderRef.current = null;
    }
  }, [open, defaultFilename]);

  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogRef.current && !isTopmostDialog(dialogRef.current)) return;
      if (shouldHandleEscapeKey(e) && !exporting) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, exporting, onClose]);

  const renderElementAssets = useCallback(
    async (
      targetFormat: ImageExportFormat
    ): Promise<{ dataUrl: string; blob: Blob }> => {
      if (
        cachedRenderRef.current &&
        cachedRenderRef.current.format === targetFormat &&
        cachedRenderRef.current.blob.size > 0
      ) {
        return {
          dataUrl: cachedRenderRef.current.dataUrl,
          blob: cachedRenderRef.current.blob,
        };
      }

      if (
        inFlightRenderRef.current &&
        inFlightRenderRef.current.format === targetFormat
      ) {
        return inFlightRenderRef.current.promise;
      }

      const target = exportElementRef.current;
      if (!target) {
        throw new Error(
          t('ไม่พบต้นฉบับเอกสาร', 'Quotation preview element not found')
        );
      }

      const baseOptions = {
        quality: 0.94,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: false,
        skipFonts: true,
        includeStyleProperties: EXPORT_STYLE_PROPERTIES,
      };
      const renderFn = targetFormat === 'png' ? toPng : toJpeg;

      const task = (async () => {
        const dataUrl = await renderFn(target, baseOptions);

        const blob = dataUrlToBlob(dataUrl);
        if (!blob || blob.size === 0) {
          throw new Error(
            t('ไฟล์รูปภาพว่างเปล่า', 'Generated image is empty')
          );
        }

        cachedRenderRef.current = { format: targetFormat, dataUrl, blob };
        return { dataUrl, blob };
      })();

      inFlightRenderRef.current = { format: targetFormat, promise: task };
      try {
        return await task;
      } finally {
        if (inFlightRenderRef.current?.promise === task) {
          inFlightRenderRef.current = null;
        }
      }
    },
    [exportElementRef, t]
  );

  // Warm-render the image as soon as the modal opens or format switches so user clicks
  // stay fast (<100ms) inside the browser's active user-gesture window.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void renderElementAssets(format).catch(() => {});
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, format, renderElementAssets]);

  if (!open) return null;

  const clickDownloadAnchor = (href: string, downloadName: string) => {
    const link = document.createElement('a');
    link.download = downloadName;
    link.href = href;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    // Defer removal so WebKit/Safari & mobile Chromium finish reading the anchor target
    window.setTimeout(() => {
      link.remove();
    }, 300);
  };

  const triggerBrowserDownload = async (
    blob: Blob,
    downloadName: string,
    dataUrlHint?: string
  ) => {
    let dataUrl = dataUrlHint || '';
    if (!dataUrl && cachedRenderRef.current?.blob === blob) {
      dataUrl = cachedRenderRef.current.dataUrl;
    }

    // 1. Prefer real HTTP attachment download from Express backend when active.
    //    This avoids Chrome / Android DownloadManager / iOS Safari / iframe blob: failures.
    if (dataUrl) {
      const serverUrl = await createServerExportDownloadUrl(dataUrl, downloadName);
      if (serverUrl) {
        clickDownloadAnchor(serverUrl, downloadName);
        return;
      }
    }

    // 2. Fallback to Blob URL with generous 60s retention (never 1s, which breaks
    //    "Ask where to save" prompts and slow mobile downloads -> "Failed to download file").
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blobUrl = URL.createObjectURL(blob);
      clickDownloadAnchor(blobUrl, downloadName);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      return;
    }

    // 3. Last-resort direct data URL download for restricted WebViews
    if (dataUrl) {
      clickDownloadAnchor(dataUrl, downloadName);
      return;
    }

    throw new Error(
      t('เบราว์เซอร์ไม่รองรับการดาวน์โหลดอัตโนมัติ', 'Automatic download unsupported')
    );
  };

  const handleNativeShare = async () => {
    if (!exportElementRef.current || !supportsFileShare) return;
    const finalFileName = buildExportFilename(
      filename,
      format,
      defaultFilename || 'QT'
    );
    setExporting(true);
    setBlockedReason(null);
    try {
      const { dataUrl, blob } = await renderElementAssets(format);
      const file = new File([blob], finalFileName, {
        type: getExportMimeType(format),
      });
      if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
        setPreviewFallbackUrl(dataUrl);
        await triggerBrowserDownload(blob, finalFileName, dataUrl);
        return;
      }
      await navigator.share({
        files: [file],
        title: finalFileName,
      });
      onClose();
    } catch (err) {
      const errName = err && typeof err === 'object' ? (err as { name?: string }).name : '';
      if (errName === 'AbortError') return;
      try {
        const { dataUrl, blob } = await renderElementAssets(format);
        setPreviewFallbackUrl(dataUrl);
        await triggerBrowserDownload(blob, finalFileName, dataUrl);
      } catch (dlErr) {
        onAlert(
          t('ข้อผิดพลาด', 'Error'),
          t(
            `ไม่สามารถแชร์หรือบันทึกรูปภาพได้: ${dlErr instanceof Error ? dlErr.message : String(dlErr)}`,
            `Unable to share or save image: ${dlErr instanceof Error ? dlErr.message : String(dlErr)}`
          ),
          'error'
        );
      }
    } finally {
      setExporting(false);
    }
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
      const assets = await renderElementAssets(format);
      const result = await saveImageWithPrompt({
        filename: finalFileName,
        format,
        mode,
        showDirectoryPicker: win.showDirectoryPicker,
        showSaveFilePicker: win.showSaveFilePicker,
        getBlob: async () => assets.blob,
        triggerDownload: (blob, dlName) =>
          triggerBrowserDownload(blob, dlName, assets.dataUrl),
      });

      if (result.status === 'cancelled') {
        return;
      }

      if (result.status === 'blocked') {
        await triggerBrowserDownload(assets.blob, finalFileName, assets.dataUrl);
        onClose();
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          t(
            `บันทึกรูปภาพ ${finalFileName} เรียบร้อยแล้ว`,
            `Saved ${finalFileName} successfully`
          ),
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
    } catch {
      try {
        const assets = await renderElementAssets(format);
        await triggerBrowserDownload(assets.blob, finalFileName, assets.dataUrl);
        onClose();
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          t(
            `บันทึกรูปภาพ ${finalFileName} เรียบร้อยแล้ว`,
            `Saved ${finalFileName} successfully`
          ),
          'success'
        );
      } catch (dlErr) {
        if (cachedRenderRef.current?.dataUrl) {
          setPreviewFallbackUrl(cachedRenderRef.current.dataUrl);
        }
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
      ref={dialogRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('บันทึกรูปภาพ', 'Save Quotation Image')}
    >
      <div className="macos-sheet w-full max-w-lg overflow-hidden max-h-full flex flex-col animate-modal-enter">
        <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FolderOpen className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
            <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {t('บันทึกรูปภาพ', 'Save Image')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            aria-label={t('ปิดหน้าต่างบันทึกรูปภาพ', 'Close Save Image dialog')}
            className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-50 transition-colors"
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
                className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5"
              >
                {t('ชื่อไฟล์ (File Name)', 'File Name')}
              </label>
              <div className="flex items-center rounded-[10px] border border-[var(--macos-hairline)] bg-[#F2F2F7] dark:bg-[#323236] overflow-hidden focus-within:border-[#007AFF] dark:focus-within:border-[#0A84FF] focus-within:ring-[3px] focus-within:ring-[var(--macos-focus-ring)]">
                <input
                  id="qt-export-filename"
                  type="text"
                  autoFocus
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  placeholder={defaultFilename || 'QT'}
                  className="flex-1 min-w-0 min-h-[42px] bg-transparent px-3 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none"
                />
                <span className="px-3 py-2 text-xs font-mono font-semibold text-[var(--macos-text-secondary)] bg-black/[0.04] dark:bg-white/[0.06] border-l border-[var(--macos-hairline-subtle)] shrink-0">
                  .{format === 'png' ? 'png' : 'jpg'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--macos-text-secondary)] truncate">
                {t('ไฟล์ที่จะบันทึก:', 'Output file:')}{' '}
                <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {finalPreviewName}
                </strong>
              </p>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                {t('รูปแบบไฟล์รูปภาพ (Format)', 'Image Format')}
              </span>
              <div className="grid grid-cols-2 divide-x divide-[var(--macos-hairline-subtle)] macos-inset-group overflow-hidden">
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
                      className={`text-left px-3.5 py-2.5 transition-colors ${
                        active
                          ? 'bg-[#007AFF]/[0.09] dark:bg-[#0A84FF]/[0.16]'
                          : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <div
                        className={`text-xs font-semibold ${
                          active
                            ? 'text-[#007AFF] dark:text-[#409CFF]'
                            : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                        }`}
                      >
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-[var(--macos-text-secondary)] mt-0.5">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {previewFallbackUrl && (
              <div className="macos-inset-group bg-[#F5F5F7] dark:bg-[#1E1E22] p-3 space-y-2">
                <p className="text-[11px] font-medium text-[var(--macos-text-secondary)]">
                  {t(
                    'แตะค้างที่รูปภาพด้านล่างแล้วเลือก "บันทึกรูปภาพ" หากอุปกรณ์จำกัดการดาวน์โหลดไฟล์:',
                    'Press and hold the image below to save if your device restricts file downloads:'
                  )}
                </p>
                <img
                  src={previewFallbackUrl}
                  alt={finalPreviewName}
                  className="w-full max-h-60 object-contain rounded-lg border border-[var(--macos-hairline)] bg-white"
                />
              </div>
            )}

            {blockedReason && (
              <div className="rounded-xl bg-[#FF9500]/[0.09] dark:bg-[#FF9F0A]/[0.14] border border-[#FF9500]/25 dark:border-[#FF9F0A]/30 p-3 space-y-2 text-[11px] text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-[#FF9500] dark:text-[#FF9F0A] shrink-0 mt-0.5" />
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#007AFF] hover:bg-[#006BE0] text-white font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('เปิดแท็บใหม่เพื่อเลือกโฟลเดอร์', 'Open in New Tab')}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleSave('download')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#323236] border border-[#FF9500]/40 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100/70 dark:hover:bg-white/10 disabled:opacity-50 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t('ดาวน์โหลดไฟล์เลย', 'Download Now')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 sm:px-5 py-3 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/85 border-t border-[var(--macos-hairline)]">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] order-3 sm:order-1 disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              {t('ยกเลิก', 'Cancel')}
            </button>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 order-1 sm:order-2">
              {supportsFileShare && (
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleNativeShare()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.08] disabled:opacity-50 transition-colors order-3 sm:order-1 whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('แชร์ / บันทึกรูป', 'Share / Photos')}</span>
                </button>
              )}
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleSave('download')}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.08] disabled:opacity-50 transition-colors order-2 sm:order-2 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{t('ดาวน์โหลดเลย', 'Download')}</span>
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] disabled:opacity-50 text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-colors order-1 sm:order-3 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {exporting ? t('กำลังบันทึก...', 'Saving...') : 'Save'}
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
