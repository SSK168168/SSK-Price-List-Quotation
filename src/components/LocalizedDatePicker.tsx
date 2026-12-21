import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useBackHandler } from '../hooks/useBackHandler';
import {
  formatBackorderDateDisplay,
  getTodayIsoDate,
  toIsoDateInputValue,
} from '../shared/backorderUtils';
import {
  isTopmostDialog,
  shouldHandleEscapeKey,
  shouldTriggerDialogEnter,
} from '../shared/keyboardNav';
import { parseThaiOrIsoDate } from '../shared/quotationMath';

const TH_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const TH_WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

interface LocalizedDatePickerProps {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  dataBoRow?: number;
  dataBoCol?: number;
}

function toIsoFromParts(year: number, monthIndex: number, day: number): string {
  const y = String(year);
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const LocalizedDatePicker: React.FC<LocalizedDatePickerProps> = ({
  id,
  value,
  onChange,
  placeholder,
  ariaLabel,
  className = '',
  compact = false,
  onKeyDown,
  dataBoRow,
  dataBoCol,
}) => {
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);

  const selectedIso = toIsoDateInputValue(value) || '';
  const todayIso = getTodayIsoDate();

  const initialView = useMemo(() => {
    const parsed = parseThaiOrIsoDate(selectedIso || todayIso) || new Date();
    return { year: parsed.getFullYear(), month: parsed.getMonth() };
  }, [selectedIso, todayIso]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  const dialogRef = useRef<HTMLDivElement | null>(null);

  useBackHandler(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogRef.current && !isTopmostDialog(dialogRef.current)) return;
      if (shouldHandleEscapeKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (shouldTriggerDialogEnter(e)) {
        e.preventDefault();
        e.stopPropagation();
        onChange(selectedIso || todayIso);
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onChange, selectedIso, todayIso]);

  const openPicker = () => {
    const parsed = parseThaiOrIsoDate(selectedIso || todayIso) || new Date();
    setViewYear(parsed.getFullYear());
    setViewMonth(parsed.getMonth());
    setOpen(true);
  };

  const monthNames = lang === 'en' ? EN_MONTHS : TH_MONTHS;
  const weekdayNames = lang === 'en' ? EN_WEEKDAYS : TH_WEEKDAYS;
  const displayYear = lang === 'en' ? viewYear : viewYear + 543;

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, iso: toIsoFromParts(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const displayText = selectedIso
    ? formatBackorderDateDisplay(selectedIso, lang)
    : placeholder || (lang === 'en' ? 'DD/MM/YYYY' : 'วว/ดด/ปปปป');

  const buttonClasses =
    className ||
    (compact
      ? 'w-full min-h-[34px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[9px] px-2.5 py-1 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]'
      : 'w-full min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] px-3 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7]');

  return (
    <>
      <button
        id={id}
        type="button"
        onClick={openPicker}
        onKeyDown={onKeyDown}
        data-bo-row={dataBoRow}
        data-bo-col={dataBoCol}
        aria-label={ariaLabel || t('เลือกวันที่', 'Select date')}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`${buttonClasses} flex items-center justify-between gap-2 text-left tabular-nums cursor-pointer transition-colors focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]`}
      >
        <span className={selectedIso ? 'font-medium' : 'text-[var(--macos-text-secondary)]'}>
          {displayText}
        </span>
        <Calendar
          className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 text-[var(--macos-text-secondary)]`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={dialogRef}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('เลือกวันที่', 'Select date')}
            onClick={() => setOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="macos-sheet w-full max-w-[330px] overflow-hidden animate-modal-enter"
            >
              {/* Header */}
              <div className="px-4 py-3 bg-[#007AFF] dark:bg-[#2C2C32] border-b border-transparent dark:border-[var(--macos-hairline)] text-white flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-white/80">
                    {lang === 'en' ? 'Date (DD/MM/YYYY)' : 'วันที่ (วัน/เดือน/ปี พ.ศ.)'}
                  </div>
                  <div className="text-sm font-bold tracking-[-0.015em] tabular-nums">
                    {selectedIso
                      ? formatBackorderDateDisplay(selectedIso, lang)
                      : lang === 'en'
                        ? 'DD/MM/YYYY'
                        : 'วว/ดด/ปปปป'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t('ปิดปฏิทิน', 'Close calendar')}
                  className="p-1.5 rounded-full hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Month Navigation */}
              <div className="px-3 pt-3 pb-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label={t('เดือนก่อนหน้า', 'Previous month')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-sm font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                  {monthNames[viewMonth]} {displayYear}
                </div>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label={t('เดือนถัดไป', 'Next month')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 px-3 pb-1 text-center">
                {weekdayNames.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`text-[11px] font-semibold py-1 ${
                      idx === 0
                        ? 'text-[#FF3B30] dark:text-[#FF453A]'
                        : 'text-[var(--macos-text-secondary)]'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Days Grid */}
              <div className="grid grid-cols-7 gap-1 px-3 pb-3">
                {calendarCells.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return <div key={`empty-${idx}`} />;
                  }
                  const isSelected = cell.iso === selectedIso;
                  const isToday = cell.iso === todayIso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        onChange(cell.iso!);
                        setOpen(false);
                      }}
                      className={`min-h-[38px] rounded-[9px] text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]'
                          : isToday
                            ? 'bg-[#007AFF]/[0.10] dark:bg-[#0A84FF]/20 text-[#007AFF] dark:text-[#409CFF] ring-1 ring-[#007AFF]/40 dark:ring-[#0A84FF]/50 hover:bg-[#007AFF]/[0.16] dark:hover:bg-[#0A84FF]/30'
                            : 'text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              {/* Footer Actions */}
              <div className="px-3 py-2.5 border-t border-[var(--macos-hairline-subtle)] bg-[#F5F5F7]/80 dark:bg-[#1E1E22]/80 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayIso);
                    setOpen(false);
                  }}
                  className="min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] text-[#007AFF] dark:text-[#409CFF] hover:bg-black/[0.03] dark:hover:bg-white/[0.08] shadow-[var(--macos-inner-highlight)] cursor-pointer transition-colors"
                >
                  {t('วันนี้', 'Today')}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold text-[var(--macos-text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                >
                  {t('ปิด', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
