import { getLocale, type Language } from './i18n.ts';
import type { SheetsSyncConfig } from './types.ts';

export interface SyncStatusInput {
  lastSyncedAt: string | null;
  wsConnected: boolean;
  syncing: boolean;
  sheetsSyncing: boolean;
  sheetsConfig: SheetsSyncConfig | null;
  counts: {
    products: number;
    customers: number;
    quotations: number;
  };
  lang?: Language;
}

export interface SyncStatusDisplay {
  timeLabel: string;
  fullDateTimeLabel: string;
  shortInfo: string;
  directionLabel: string;
  detailSummary: string;
}

function formatEnglishWithDottedPeriod(
  d: Date,
  options: Intl.DateTimeFormatOptions
): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    ...options,
    hour12: true,
  }).formatToParts(d);
  return parts
    .map((part) => {
      if (part.type === 'dayPeriod') {
        const upper = part.value.toUpperCase().replace(/\./g, '');
        return upper === 'AM' || upper === 'PM' ? `${upper}.` : part.value;
      }
      return part.value;
    })
    .join('');
}

export function formatLastUpdatedTime(
  isoOrNull: string | null,
  lang: Language = 'th'
): string {
  if (!isoOrNull) return '--:--:--';
  const d = new Date(isoOrNull);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  if (lang === 'en') {
    return formatEnglishWithDottedPeriod(d, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  return d.toLocaleTimeString(getLocale(lang), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatLastUpdatedDateTime(
  isoOrNull: string | null,
  lang: Language = 'th'
): string {
  const emptyText = lang === 'en' ? 'Not yet synced' : 'ยังไม่มีข้อมูลการซิงค์';
  if (!isoOrNull) return emptyText;
  const d = new Date(isoOrNull);
  if (Number.isNaN(d.getTime())) return emptyText;
  if (lang === 'en') {
    return formatEnglishWithDottedPeriod(d, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  return d.toLocaleString(getLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatNotificationTimestamp(
  isoOrNull: string | null,
  lang: Language = 'th',
  includeDate = false
): string {
  if (!isoOrNull) return '--:--';
  const d = new Date(isoOrNull);
  if (Number.isNaN(d.getTime())) return '--:--';
  if (!includeDate) {
    return formatLastUpdatedTime(isoOrNull, lang);
  }
  if (lang === 'en') {
    return formatEnglishWithDottedPeriod(d, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleString(getLocale(lang), {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function buildSyncStatusDisplay(input: SyncStatusInput): SyncStatusDisplay {
  const lang: Language = input.lang ?? 'th';
  const effectiveTimestamp =
    input.sheetsConfig?.lastSyncedAt &&
    (!input.lastSyncedAt ||
      new Date(input.sheetsConfig.lastSyncedAt).getTime() >
        new Date(input.lastSyncedAt).getTime())
      ? input.sheetsConfig.lastSyncedAt
      : input.lastSyncedAt;

  const timeLabel = formatLastUpdatedTime(effectiveTimestamp, lang);
  const fullDateTimeLabel = formatLastUpdatedDateTime(effectiveTimestamp, lang);

  const productsText = input.counts.products.toLocaleString('en-US');
  const customersText = input.counts.customers.toLocaleString('en-US');
  const quotesText = input.counts.quotations.toLocaleString('en-US');

  if (input.syncing || input.sheetsSyncing) {
    return lang === 'en'
      ? {
          timeLabel,
          fullDateTimeLabel,
          shortInfo: 'Syncing data...',
          directionLabel: 'In Progress',
          detailSummary: `Checking and updating database (${productsText} products)`,
        }
      : {
          timeLabel,
          fullDateTimeLabel,
          shortInfo: 'กำลังซิงค์ข้อมูล...',
          directionLabel: 'กำลังดำเนินการ',
          detailSummary: `กำลังตรวจสอบและอัปเดตฐานข้อมูลล่าสุด (สินค้า ${productsText} รายการ)`,
        };
  }

  let directionLabel = lang === 'en' ? 'Central Database' : 'ฐานข้อมูลกลาง';
  if (input.sheetsConfig) {
    if (input.sheetsConfig.lastSyncDirection === 'sheets-to-app') {
      directionLabel = lang === 'en' ? 'Spreadsheet → System' : 'สเปรดชีต → ระบบ';
    } else if (input.sheetsConfig.lastSyncDirection === 'app-to-sheets') {
      directionLabel = lang === 'en' ? 'System → Spreadsheet' : 'ระบบ → สเปรดชีต';
    } else if (input.sheetsConfig.lastSyncDirection === 'init') {
      directionLabel = lang === 'en' ? 'Initial Spreadsheet Link' : 'เชื่อมสเปรดชีตเริ่มต้น';
    } else {
      directionLabel = lang === 'en' ? 'Spreadsheet Linked' : 'เชื่อมสเปรดชีต';
    }
  }

  if (!input.wsConnected) {
    return lang === 'en'
      ? {
          timeLabel,
          fullDateTimeLabel,
          shortInfo: 'Offline · Cached Data',
          directionLabel,
          detailSummary: `Waiting for network · Cached: ${productsText} products · ${customersText} customers · ${quotesText} quotations`,
        }
      : {
          timeLabel,
          fullDateTimeLabel,
          shortInfo: 'ออฟไลน์ · ข้อมูลแคชล่าสุด',
          directionLabel,
          detailSummary: `รอการเชื่อมต่อเครือข่าย · ข้อมูลล่าสุด สินค้า ${productsText} · ลูกค้า ${customersText} · ใบเสนอราคา ${quotesText} ฉบับ`,
        };
  }

  if (lang === 'en') {
    const shortInfo = input.sheetsConfig?.lastSyncSummary
      ? `Synced (${productsText} products)`
      : `Up to date (${productsText} products)`;

    const detailSummary = input.sheetsConfig?.lastSyncSummary
      ? `${input.sheetsConfig.lastSyncSummary} · ${productsText} products · ${customersText} customers · ${quotesText} quotes`
      : `Database ready · ${productsText} products · ${customersText} customers · ${quotesText} quotations`;

    return {
      timeLabel,
      fullDateTimeLabel,
      shortInfo,
      directionLabel,
      detailSummary,
    };
  }

  const shortInfo = input.sheetsConfig?.lastSyncSummary
    ? `ซิงค์ข้อมูลสำเร็จ (${productsText} สินค้า)`
    : `ซิงค์ข้อมูลปกติ (${productsText} สินค้า)`;

  const detailSummary = input.sheetsConfig?.lastSyncSummary
    ? `${input.sheetsConfig.lastSyncSummary} · สินค้า ${productsText} · ลูกค้า ${customersText} · ใบเสนอราคา ${quotesText} ฉบับ`
    : `ฐานข้อมูลพร้อมใช้งาน · สินค้า ${productsText} รายการ · ลูกค้า ${customersText} รายชื่อ · ใบเสนอราคา ${quotesText} ฉบับ`;

  return {
    timeLabel,
    fullDateTimeLabel,
    shortInfo,
    directionLabel,
    detailSummary,
  };
}
