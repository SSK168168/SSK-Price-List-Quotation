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
      ? 'w-full min-h-[34px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.07] dark:border-white/[0.10] rounded-lg px-2 py-1 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]'
      : 'w-full min-h-[42px] bg-[#F5F5F7] dark:bg-[#3A3A3C] border border-black/[0.10] dark:border-white/[0.10] rounded-lg px-3 py-1.5 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7]');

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
        className={`${buttonClasses} flex items-center justify-between gap-2 text-left tabular-nums cursor-pointer focus:outline-none focus:border-[#0071E3] dark:focus:border-sky-500`}
      >
        <span className={selectedIso ? 'font-medium' : 'text-[#86868B]'}>
          {displayText}
        </span>
        <Calendar
          className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0 text-[#86868B]`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={dialogRef}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[1px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label={t('เลือกวันที่', 'Select date')}
            onClick={() => setOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[330px] rounded-2xl bg-white dark:bg-[#2C2C2E] border border-black/[0.07] dark:border-white/[0.10] shadow-2xl overflow-hidden animate-modal-enter"
            >
              {/* Header */}
              <div className="px-4 py-3 bg-[#0071E3] dark:bg-[#2C2C2E] text-white flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-white/75">
                    {lang === 'en' ? 'Date (DD/MM/YYYY)' : 'วันที่ (วัน/เดือน/ปี พ.ศ.)'}
                  </div>
                  <div className="text-sm font-bold tabular-nums">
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
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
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
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6E6E73] dark:text-[#D1D1D6] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                  {monthNames[viewMonth]} {displayYear}
                </div>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label={t('เดือนถัดไป', 'Next month')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6E6E73] dark:text-[#D1D1D6] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 px-3 pb-1 text-center">
                {weekdayNames.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`text-[11px] font-bold py-1 ${
                      idx === 0
                        ? 'text-rose-500'
                        : 'text-[#86868B] dark:text-[#98989D]'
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
                      className={`min-h-[38px] rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#0071E3] dark:bg-[#0A84FF] text-white shadow-xs'
                          : isToday
                            ? 'bg-sky-50 dark:bg-[#0A84FF]/18 text-[#0071E3] dark:text-[#409CFF] ring-1 ring-[#0071E3]/40 dark:ring-sky-500/50 hover:bg-sky-100 dark:hover:bg-sky-900/60'
                            : 'text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A]'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>

              {/* Footer Actions */}
              <div className="px-3 py-2.5 border-t border-black/[0.07] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#1C1C1E]/65 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayIso);
                    setOpen(false);
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-[#3A3A3C] border border-black/[0.10] dark:border-white/[0.10] text-[#0071E3] dark:text-[#409CFF] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] cursor-pointer"
                >
                  {t('วันนี้', 'Today')}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold text-[#6E6E73] dark:text-[#D1D1D6] hover:bg-[#E5E5EA] dark:hover:bg-[#48484A] cursor-pointer"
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
