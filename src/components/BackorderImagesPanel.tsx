import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  ExternalLink,
  ImagePlus,
  Loader2,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  compressImageFileToDataUrl,
  getGoogleDriveViewUrl,
  isGoogleDriveImageUrl,
  MAX_BACKORDER_IMAGES,
  sanitizeBackorderImages,
} from '../shared/imageUpload';

interface BackorderImagesPanelProps {
  images: string[];
  readOnly?: boolean;
  compact?: boolean;
  busy?: boolean;
  maxImages?: number;
  titleTh?: string;
  titleEn?: string;
  hintTh?: string;
  hintEn?: string;
  onChange: (nextImages: string[]) => Promise<void> | void;
  onAlert?: (
    title: string,
    message: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
}

export const BackorderImagesPanel: React.FC<BackorderImagesPanelProps> = ({
  images,
  readOnly = false,
  compact = false,
  busy = false,
  maxImages = MAX_BACKORDER_IMAGES,
  titleTh = '',
  titleEn = '',
  hintTh = '',
  hintEn = '',
  onChange,
  onAlert,
}) => {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const isSingleMode = maxImages === 1;
  const sanitizedAll = sanitizeBackorderImages(images);
  const safeImages = isSingleMode ? sanitizedAll.slice(0, 1) : sanitizedAll;
  const isDisabled = readOnly || busy || processing;
  const remainingSlots = isSingleMode
    ? 1
    : Math.max(0, maxImages - safeImages.length);

  useBackHandler(lightboxIdx !== null, () => setLightboxIdx(null));

  useEffect(() => {
    if (lightboxIdx === null) return;
    if (lightboxIdx >= safeImages.length) {
      setLightboxIdx(safeImages.length > 0 ? safeImages.length - 1 : null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightboxIdx(null);
      } else if (e.key === 'ArrowLeft' && safeImages.length > 1) {
        e.preventDefault();
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + safeImages.length) % safeImages.length
        );
      } else if (e.key === 'ArrowRight' && safeImages.length > 1) {
        e.preventDefault();
        setLightboxIdx((prev) =>
          prev === null ? null : (prev + 1) % safeImages.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxIdx, safeImages.length]);

  const handleFiles = async (fileList: FileList | File[]) => {
    if (isDisabled) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      onAlert?.(
        t('ไฟล์ไม่ถูกต้อง', 'Invalid File'),
        t('กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP, GIF)', 'Please select image files only (JPG, PNG, WebP, GIF).'),
        'warning'
      );
      return;
    }
    if (!isSingleMode && remainingSlots <= 0) {
      onAlert?.(
        t('ครบจำนวนสูงสุดแล้ว', 'Limit Reached'),
        t(
          `แนบรูปภาพได้สูงสุด ${maxImages} รูปต่อรายการ`,
          `Maximum ${maxImages} images per backorder.`
        ),
        'warning'
      );
      return;
    }

    const picked = isSingleMode ? files.slice(0, 1) : files.slice(0, remainingSlots);
    const skippedCount = files.length - picked.length;

    setProcessing(true);
    try {
      const converted: string[] = [];
      let failedCount = 0;
      const results = await Promise.allSettled(
        picked.map((file) => compressImageFileToDataUrl(file, { maxDimension: 1280, quality: 0.78 }))
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          converted.push(r.value);
        } else {
          failedCount += 1;
        }
      }

      if (converted.length > 0) {
        const merged = isSingleMode
          ? sanitizeBackorderImages([converted[0]])
          : sanitizeBackorderImages([...safeImages, ...converted]);
        await onChange(merged);
      }

      if (skippedCount > 0) {
        onAlert?.(
          t('จำกัดจำนวนรูปภาพ', 'Image Limit'),
          isSingleMode
            ? t(
                'แนบรูปภาพได้ 1 รูปต่อรายการ (ใช้รูปแรกที่เลือกแล้ว)',
                '1 image per backorder entry (using the first selected image).'
              )
            : t(
                `เพิ่มรูปภาพ ${converted.length} รูป (ข้าม ${skippedCount} รูปเพราะครบสูงสุด ${maxImages} รูป)`,
                `Added ${converted.length} image(s) (${skippedCount} skipped due to ${maxImages}-image limit).`
              ),
          'warning'
        );
      } else if (failedCount > 0) {
        onAlert?.(
          t('อัปโหลดบางรูปไม่สำเร็จ', 'Partial Upload'),
          t(
            `อ่านไฟล์รูปภาพไม่ได้ ${failedCount} รูป`,
            `Could not read ${failedCount} image file(s).`
          ),
          'warning'
        );
      }
    } finally {
      setProcessing(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleRemoveAt = async (idx: number) => {
    if (isDisabled) return;
    const next = isSingleMode ? [] : safeImages.filter((_, i) => i !== idx);
    setProcessing(true);
    try {
      await onChange(next);
    } finally {
      setProcessing(false);
    }
  };

  const syncedDriveCount = safeImages.filter((url) => isGoogleDriveImageUrl(url)).length;

  return (
    <div
      className={compact ? 'space-y-2' : 'macos-inset-group p-3.5 space-y-3'}
      onDragOver={(e) => {
        if (isDisabled) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (isDisabled) return;
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer?.files?.length) {
          void handleFiles(e.dataTransfer.files);
        }
      }}
      data-testid="backorder-images-panel"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {(titleTh || titleEn || syncedDriveCount > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(titleTh || titleEn) && (
                <span className="text-[11px] sm:text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {t(titleTh, titleEn)}
                </span>
              )}
              {syncedDriveCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <Cloud className="w-3 h-3 shrink-0" />
                  <span>{t(`ซิงค์แล้ว ${syncedDriveCount}`, `Synced ${syncedDriveCount}`)}</span>
                </span>
              )}
            </div>
          )}
          {!readOnly && (hintTh || hintEn) && (
            <p className="text-[10.5px] text-[var(--macos-text-secondary)] mt-0.5 leading-snug">
              {t(hintTh, hintEn)}
            </p>
          )}
        </div>

        {!readOnly && (
          <div className="shrink-0">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple={!isSingleMode}
              disabled={isDisabled || (!isSingleMode && remainingSlots <= 0)}
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFiles(e.target.files);
                }
              }}
              className="hidden"
              data-testid="backorder-images-input"
            />
            <button
              type="button"
              disabled={isDisabled || (!isSingleMode && remainingSlots <= 0)}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 rounded-full bg-[#007AFF]/10 dark:bg-[#0A84FF]/18 hover:bg-[#007AFF]/18 dark:hover:bg-[#0A84FF]/26 text-[#007AFF] dark:text-[#409CFF] text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {processing || busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ImagePlus className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {processing || busy
                  ? t('กำลังประมวลผล...', 'Processing...')
                  : isSingleMode
                    ? safeImages.length > 0
                      ? t('เปลี่ยนรูปภาพ', 'Replace Image')
                      : t('เพิ่มรูปภาพ', 'Add Image')
                    : t('เพิ่มรูปภาพ', 'Add Images')}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Thumbnails Grid or Empty Drop Zone */}
      {safeImages.length > 0 ? (
        <div
          className={`${
            isSingleMode
              ? 'flex items-start'
              : `grid gap-2 ${
                  compact
                    ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5'
                    : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5'
                }`
          } ${dragOver ? 'ring-2 ring-[#007AFF] rounded-xl p-1 bg-[#007AFF]/[0.05]' : ''}`}
        >
          {safeImages.map((src, idx) => {
            const onDrive = isGoogleDriveImageUrl(src);
            return (
              <div
                key={`${idx}-${src.slice(0, 32)}`}
                className={`group relative rounded-xl overflow-hidden border border-[var(--macos-hairline)] bg-black/[0.04] dark:bg-white/[0.04] ${
                  isSingleMode
                    ? compact
                      ? 'w-28 h-28 sm:w-32 sm:h-32 shrink-0'
                      : 'w-44 h-44 sm:w-52 sm:h-52 shrink-0'
                    : 'aspect-square'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  aria-label={t(`ดูรูปภาพที่ ${idx + 1}`, `Preview image ${idx + 1}`)}
                  className="w-full h-full block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#007AFF]"
                >
                  <img
                    src={src}
                    alt={t(`รูปภาพค้างส่ง ${idx + 1}`, `Backorder image ${idx + 1}`)}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                  />
                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <ZoomIn className="w-5 h-5 text-white drop-shadow" />
                  </span>
                </button>
                {onDrive && (
                  <span
                    title={t('ซิงค์เก็บไฟล์แล้ว', 'Synced to cloud storage')}
                    className="absolute bottom-1 left-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600/90 text-white shadow-sm pointer-events-none"
                  >
                    <Cloud className="w-3 h-3" />
                  </span>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleRemoveAt(idx);
                    }}
                    aria-label={t(`ลบรูปภาพที่ ${idx + 1}`, `Remove image ${idx + 1}`)}
                    className="absolute top-1 right-1 inline-flex items-center justify-center w-7 h-7 sm:w-6 sm:h-6 rounded-full bg-black/70 hover:bg-[#FF3B30] text-white shadow-sm transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        !readOnly && (
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => inputRef.current?.click()}
            className={`w-full min-h-[54px] rounded-xl border border-dashed px-3 py-3 text-center transition-colors cursor-pointer flex flex-col items-center justify-center gap-1 ${
              dragOver
                ? 'border-[#007AFF] bg-[#007AFF]/[0.08] text-[#007AFF]'
                : 'border-[var(--macos-hairline)] bg-black/[0.015] dark:bg-white/[0.02] hover:bg-black/[0.035] dark:hover:bg-white/[0.05] text-[var(--macos-text-secondary)]'
            }`}
          >
            <ImagePlus className="w-4 h-4 opacity-80" />
            <span className="text-[11px] font-medium">
              {t('แตะหรือลากรูปภาพมาวาง', 'Tap or drag images here')}
            </span>
          </button>
        )
      )}

      {/* Lightbox Preview */}
      {lightboxIdx !== null &&
        safeImages[lightboxIdx] &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('ดูรูปภาพขนาดใหญ่', 'Image Preview')}
            onClick={() => setLightboxIdx(null)}
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl flex items-center justify-between gap-2 pb-3 text-white"
            >
              <span className="text-sm font-semibold tabular-nums">
                {lightboxIdx + 1} / {safeImages.length}
              </span>
              <div className="flex items-center gap-2">
                {isGoogleDriveImageUrl(safeImages[lightboxIdx]) && (
                  <a
                    href={getGoogleDriveViewUrl(safeImages[lightboxIdx])}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden xs:inline sm:inline">{t('เปิดรูปต้นฉบับ', 'Open original')}</span>
                  </a>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => void handleRemoveAt(lightboxIdx)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full bg-[#FF3B30]/85 hover:bg-[#FF3B30] text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('ลบรูปนี้', 'Delete')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxIdx(null)}
                  aria-label={t('ปิด', 'Close')}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => {
                swipeStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (swipeStartXRef.current === null || safeImages.length <= 1) return;
                const endX = e.changedTouches[0]?.clientX;
                if (typeof endX !== 'number') return;
                const delta = endX - swipeStartXRef.current;
                swipeStartXRef.current = null;
                if (Math.abs(delta) < 40) return;
                if (delta > 0) {
                  setLightboxIdx((lightboxIdx - 1 + safeImages.length) % safeImages.length);
                } else {
                  setLightboxIdx((lightboxIdx + 1) % safeImages.length);
                }
              }}
              className="relative flex items-center justify-center max-w-4xl max-h-[75dvh] sm:max-h-[80vh] w-full select-none"
            >
              {safeImages.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx(
                      (lightboxIdx - 1 + safeImages.length) % safeImages.length
                    )
                  }
                  aria-label={t('รูปก่อนหน้า', 'Previous image')}
                  className="absolute left-2 z-10 w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <img
                src={safeImages[lightboxIdx]}
                alt={t(`รูปภาพ ${lightboxIdx + 1}`, `Image ${lightboxIdx + 1}`)}
                className="max-w-full max-h-[75dvh] sm:max-h-[80vh] rounded-xl object-contain shadow-2xl bg-black/40"
              />
              {safeImages.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx((lightboxIdx + 1) % safeImages.length)
                  }
                  aria-label={t('รูปถัดไป', 'Next image')}
                  className="absolute right-2 z-10 w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
