import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import {
  renderElementToImageAsset,
  triggerExportBlobDownload,
} from '../services/imageExportClient';
import {
  buildExportFilename,
  canShareImageFiles,
  detectSavePickerCapabilities,
  getExportMimeType,
  saveImageWithPrompt,
  type ImageExportFormat,
  type SaveExportMode,
  type ShowDirectoryPickerFn,
  type ShowSaveFilePickerFn,
} from '../shared/exportImage';
import { buildPagedExportFilename } from '../shared/quotationPagination';
import { isTopmostDialog, shouldHandleEscapeKey } from '../shared/keyboardNav';

interface RenderedPageAsset {
  pageNumber: number;
  dataUrl: string;
  blob: Blob;
}

function getExportPageElements(container: HTMLElement): HTMLElement[] {
  const pages = Array.from(container.querySelectorAll<HTMLElement>('[data-a4-page="true"]'));
  return pages.length > 0 ? pages : [container];
}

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
  const [previewFallbackUrls, setPreviewFallbackUrls] = useState<string[]>([]);
  const [pageCount, setPageCount] = useState<number>(1);

  const cachedRenderRef = useRef<{
    format: ImageExportFormat;
    assets: RenderedPageAsset[];
  } | null>(null);
  const inFlightRenderRef = useRef<{
    format: ImageExportFormat;
    promise: Promise<RenderedPageAsset[]>;
  } | null>(null);

  const capabilities = useMemo(() => detectSavePickerCapabilities(), [open]);
  const canShareFiles = useMemo(() => canShareImageFiles(), [open]);

  const canOfferNewTabPopout = useMemo(() => {
    if (typeof window === 'undefined' || !capabilities.isInIframe) return false;
    const host = window.location.hostname || '';
    if (host.includes('googleusercontent.com')) return false;
    return /^https?:$/.test(window.location.protocol);
  }, [capabilities.isInIframe]);

  useEffect(() => {
    if (open) {
      setFilename(defaultFilename || 'QT');
      setBlockedReason(null);
      setPreviewFallbackUrls([]);
      cachedRenderRef.current = null;
      inFlightRenderRef.current = null;
      const target = exportElementRef.current;
      setPageCount(target ? getExportPageElements(target).length : 1);
    }
  }, [open, defaultFilename, exportElementRef]);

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
    async (targetFormat: ImageExportFormat): Promise<RenderedPageAsset[]> => {
      if (
        cachedRenderRef.current &&
        cachedRenderRef.current.format === targetFormat &&
        cachedRenderRef.current.assets.length > 0 &&
        cachedRenderRef.current.assets.every((a) => a.blob.size > 0)
      ) {
        return cachedRenderRef.current.assets;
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

      const task = (async () => {
        const pageElements = getExportPageElements(target);
        setPageCount(pageElements.length);
        const assets: RenderedPageAsset[] = [];
        for (let i = 0; i < pageElements.length; i++) {
          const el = pageElements[i];
          const rawPageNum = Number(el.getAttribute('data-page-number'));
          const pageNumber = Number.isFinite(rawPageNum) && rawPageNum > 0 ? rawPageNum : i + 1;
          const rendered = await renderElementToImageAsset(el, targetFormat);
          assets.push({
            pageNumber,
            dataUrl: rendered.dataUrl,
            blob: rendered.blob,
          });
        }
        cachedRenderRef.current = {
          format: targetFormat,
          assets,
        };
        return assets;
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

  const triggerBrowserDownload = async (
    blob: Blob,
    downloadName: string,
    dataUrlHint?: string
  ) => {
    const dataUrl =
      dataUrlHint ||
      cachedRenderRef.current?.assets.find((a) => a.blob === blob)?.dataUrl ||
      '';
    await triggerExportBlobDownload(blob, downloadName, dataUrl);
  };

  const downloadAllPages = async (
    assets: RenderedPageAsset[],
    baseFileName: string
  ) => {
    const total = assets.length;
    for (let i = 0; i < total; i++) {
      const pageAsset = assets[i];
      const pageName = buildPagedExportFilename(baseFileName, pageAsset.pageNumber, total);
      await triggerBrowserDownload(pageAsset.blob, pageName, pageAsset.dataUrl);
      if (i < total - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 180));
      }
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
      const total = assets.length;

      if (total > 1) {
        if (mode !== 'download' && typeof win.showDirectoryPicker === 'function') {
          try {
            const dirHandle = await win.showDirectoryPicker({
              id: 'ssk-export-dir',
              mode: 'readwrite',
              startIn: 'pictures',
            });
            for (const pageAsset of assets) {
              const pageName = buildPagedExportFilename(
                finalFileName,
                pageAsset.pageNumber,
                total
              );
              const fileHandle = await dirHandle.getFileHandle(pageName, { create: true });
              const writable = await fileHandle.createWritable();
              try {
                await writable.write(pageAsset.blob);
              } finally {
                await writable.close();
              }
            }
            onClose();
            onAlert(
              t('บันทึกสำเร็จ', 'Saved Successfully'),
              t(
                `บันทึกครบทั้ง ${total} หน้า ลงในโฟลเดอร์ "${dirHandle.name}" เรียบร้อยแล้ว`,
                `Saved all ${total} pages into folder "${dirHandle.name}" successfully`
              ),
              'success'
            );
            return;
          } catch (dirErr) {
            const errName = dirErr instanceof Error ? dirErr.name : '';
            if (errName === 'AbortError') {
              return;
            }
            // Fall through to sequential download when picker is restricted or unsupported
          }
        }

        await downloadAllPages(assets, finalFileName);
        onClose();
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          t(
            `บันทึกรูปภาพครบทั้ง ${total} หน้า เรียบร้อยแล้ว (${buildPagedExportFilename(finalFileName, 1, total)} … ${buildPagedExportFilename(finalFileName, total, total)})`,
            `Saved all ${total} pages successfully (${buildPagedExportFilename(finalFileName, 1, total)} … ${buildPagedExportFilename(finalFileName, total, total)})`
          ),
          'success'
        );
        return;
      }

      const singleAsset = assets[0];
      const result = await saveImageWithPrompt({
        filename: finalFileName,
        format,
        mode,
        showDirectoryPicker: win.showDirectoryPicker,
        showSaveFilePicker: win.showSaveFilePicker,
        getBlob: async () => singleAsset.blob,
        triggerDownload: (blob, dlName) =>
          triggerBrowserDownload(blob, dlName, singleAsset.dataUrl),
      });

      if (result.status === 'cancelled') {
        return;
      }

      if (result.status === 'blocked') {
        await triggerBrowserDownload(singleAsset.blob, finalFileName, singleAsset.dataUrl);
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
        await downloadAllPages(assets, finalFileName);
        onClose();
        onAlert(
          t('ดาวน์โหลดสำเร็จ', 'Download Complete'),
          assets.length > 1
            ? t(
                `บันทึกรูปภาพครบทั้ง ${assets.length} หน้า เรียบร้อยแล้ว`,
                `Saved all ${assets.length} pages successfully`
              )
            : t(
                `บันทึกรูปภาพ ${finalFileName} เรียบร้อยแล้ว`,
                `Saved ${finalFileName} successfully`
              ),
          'success'
        );
      } catch (dlErr) {
        if (cachedRenderRef.current?.assets.length) {
          setPreviewFallbackUrls(cachedRenderRef.current.assets.map((a) => a.dataUrl));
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

  const handleShare = async () => {
    if (!exportElementRef.current || typeof navigator === 'undefined') return;
    const finalFileName = buildExportFilename(
      filename,
      format,
      defaultFilename || 'QT'
    );
    const mimeType = getExportMimeType(format);
    setExporting(true);
    setBlockedReason(null);
    try {
      const assets = await renderElementAssets(format);
      const total = assets.length;
      const files = assets.map((asset) => {
        const name =
          total > 1
            ? buildPagedExportFilename(finalFileName, asset.pageNumber, total)
            : finalFileName;
        return new File([asset.blob], name, { type: mimeType });
      });
      if (typeof navigator.canShare === 'function' && !navigator.canShare({ files })) {
        setPreviewFallbackUrls(assets.map((a) => a.dataUrl));
        return;
      }
      await navigator.share({
        files,
        title: finalFileName,
      });
      onClose();
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'AbortError') {
        return;
      }
      if (cachedRenderRef.current?.assets.length) {
        setPreviewFallbackUrls(cachedRenderRef.current.assets.map((a) => a.dataUrl));
      }
      onAlert(
        t('ไม่สามารถเปิดเมนูแชร์ได้', 'Unable to Share'),
        t(
          'แตะค้างที่รูปภาพด้านล่างแล้วเลือก "บันทึกรูปภาพ" แทนได้ครับ',
          'Press and hold the image below to save it instead.'
        ),
        'warning'
      );
    } finally {
      setExporting(false);
    }
  };

  const finalPreviewName = buildExportFilename(
    filename,
    format,
    defaultFilename || 'QT'
  );
  const outputSummaryLabel =
    pageCount > 1
      ? `${buildPagedExportFilename(finalPreviewName, 1, pageCount)} … ${buildPagedExportFilename(finalPreviewName, pageCount, pageCount)} (${t(`${pageCount} หน้า`, `${pageCount} pages`)})`
      : finalPreviewName;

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
            className="macos-modal-close"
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
                  {outputSummaryLabel}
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

            {previewFallbackUrls.length > 0 && (
              <div className="macos-inset-group bg-[#F5F5F7] dark:bg-[#1E1E22] p-3 space-y-2">
                <p className="text-[11px] font-medium text-[var(--macos-text-secondary)]">
                  {t(
                    'แตะค้างที่รูปภาพด้านล่างแล้วเลือก "บันทึกรูปภาพ" หากอุปกรณ์จำกัดการดาวน์โหลดไฟล์:',
                    'Press and hold each image below to save if your device restricts file downloads:'
                  )}
                </p>
                <div className="space-y-2">
                  {previewFallbackUrls.map((url, idx) => (
                    <img
                      key={idx}
                      src={url}
                      alt={buildPagedExportFilename(finalPreviewName, idx + 1, previewFallbackUrls.length)}
                      className="w-full max-h-60 object-contain rounded-lg border border-[var(--macos-hairline)] bg-white"
                    />
                  ))}
                </div>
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

          <div className="macos-modal-footer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="macos-btn-secondary order-3 sm:order-1"
            >
              {t('ยกเลิก', 'Cancel')}
            </button>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 order-1 sm:order-2">
              {canShareFiles && (
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleShare()}
                  className="macos-btn-secondary order-1 sm:order-1"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('แชร์ / บันทึกรูป', 'Share / Save')}</span>
                </button>
              )}
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleSave('download')}
                className="macos-btn-secondary order-2 sm:order-2"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{t('ดาวน์โหลดเลย', 'Download')}</span>
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="macos-btn-primary order-3 sm:order-3"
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
