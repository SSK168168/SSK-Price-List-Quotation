import { arabicNumberToEnglishText, getLocale, type Language } from './i18n.ts';
import type {
  CategoryCode,
  Product,
  QuotationItem,
  UserRole,
} from './types.ts';

export const MAIN_CATEGORIES: Array<{ code: CategoryCode; label: string; description: string }> = [
  {
    code: 'HARDWARE',
    label: 'ฮาร์ดแวร์',
    description: 'กลอน, กุญแจ, สกรู, บานพับ, อุปกรณ์ประตู',
  },
  {
    code: 'CONSTRUCTION',
    label: 'วัสดุก่อสร้างและไฟฟ้าประปา',
    description: 'เกรียง, ปูน, กาว, สี, ประปา, ไฟฟ้า',
  },
  {
    code: 'TOOLS',
    label: 'เครื่องมือช่างและอุปกรณ์เซฟตี้',
    description: 'คีม, ค้อน, ไขควง, ตลับเมตร, ใบตัด',
  },
];

export function getCategoryMeta(code: CategoryCode) {
  return MAIN_CATEGORIES.find((c) => c.code === code) ?? MAIN_CATEGORIES[0];
}

export function detectCategoryCode(
  code: string,
  name = '',
  explicitCategory = ''
): CategoryCode {
  const rawExplicit = String(explicitCategory || '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (rawExplicit) {
    return rawExplicit;
  }

  const prefix = String(code || '').trim().split('-')[0];
  const desc = String(name || '').toLowerCase();

  if (
    ['04', '05', '09'].includes(prefix) ||
    /(คีม|ค้อน|ไขควง|ประแจ|ตลับเมตร|เลื่อย|สว่าน|ใบตัด|ใบเจียร|กระดาษทราย|ถุงมือ|แว่นตา|เซฟตี้|วัดระดับ)/.test(
      desc
    )
  ) {
    return 'TOOLS';
  }

  if (
    ['06', '07', '08', '18'].includes(prefix) ||
    /(เกรียง|ปูน|ก่อสร้าง|บันได|ซิลิโคน|กาว|สี|สเปรย์|ก๊อก|วาล์ว|ท่อ|ประปา|สายไฟ|ปลั๊ก|สวิตช์|หลอดไฟ|เอ็น)/.test(
      desc
    )
  ) {
    return 'CONSTRUCTION';
  }

  return 'HARDWARE';
}

export function stripFreeTagFromDiscountText(discountText: unknown): string {
  return String(discountText ?? '')
    .replace(/\s*\(แถม\)\s*/g, '')
    .trim();
}

export function normalizeDiscountColumn(val: unknown): string {
  const raw = stripFreeTagFromDiscountText(val);
  if (!raw) return '0%';

  const cleaned = raw.replace(/,/g, '').trim();
  if (/^-?\d+(\.\d+)?%$/.test(cleaned)) {
    const num = parseFloat(cleaned.replace('%', ''));
    return Number.isNaN(num) ? cleaned : `${Math.round(num * 10000) / 10000}%`;
  }
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
    const num = parseFloat(cleaned);
    if (Number.isNaN(num)) return raw;
    if (cleaned.includes('.') && Math.abs(num) > 0 && Math.abs(num) < 1) {
      const pct = Math.round(num * 10000) / 100;
      return `${pct}%`;
    }
    return `${num}%`;
  }
  return raw;
}

export function normalizeCashPercentColumn(val: unknown): string {
  const raw = String(val === undefined || val === null ? '' : val).trim();
  if (!raw) return '3%';

  const lower = raw.toLowerCase();
  if (lower === 'net' || raw === '-' || raw === 'ไม่มี') {
    return '0%';
  }

  const cleaned = raw.replace(/,/g, '').trim();
  if (/^-?\d+(\.\d+)?%$/.test(cleaned)) {
    const num = parseFloat(cleaned.replace('%', ''));
    return Number.isNaN(num) ? cleaned : `${Math.max(0, num)}%`;
  }

  const num = parseFloat(cleaned);
  if (!Number.isNaN(num)) {
    if (cleaned.includes('.') && Math.abs(num) > 0 && Math.abs(num) < 1) {
      const pct = Math.round(num * 10000) / 100;
      return `${Math.max(0, pct)}%`;
    }
    return `${Math.max(0, num)}%`;
  }

  return '3%';
}

export function normalizeRoleName(roleVal: unknown): UserRole {
  const r = String(roleVal || 'Users').trim().toLowerCase();
  if (r === 'super admin' || r === 'superadmin' || r === 'super_admin' || r === 'super-admin') {
    return 'Super Admin';
  }
  if (r === 'admin' || r === 'แอดมิน' || r === 'ผู้ดูแลระบบ') return 'Admin';
  return 'Users';
}

export function resolveSalesContactForUser(
  user?: { role?: UserRole | string; name?: string; username?: string } | null
): string {
  if (!user) return '';
  const role = normalizeRoleName(user.role);
  if (role === 'Super Admin') return '';
  return String(user.name || user.username || '').trim();
}

export function resolveSalesPhoneForUser(
  user?: { role?: UserRole | string; phone?: string } | null
): string {
  if (!user) return '';
  const role = normalizeRoleName(user.role);
  if (role === 'Super Admin') return '';
  return String(user.phone || '').trim();
}

export function normalizePaymentTermValue(rawTerm: unknown): string {
  const cleaned = String(rawTerm ?? '').trim();
  if (!cleaned) return '30';
  const lower = cleaned.toLowerCase();
  if (
    cleaned.includes('สด') ||
    lower === 'cash' ||
    lower === 'cod' ||
    cleaned === '0' ||
    /^0\s*(วัน|days?)$/i.test(cleaned)
  ) {
    return 'เงินสด';
  }
  const numMatch = cleaned.match(/\d+/);
  if (numMatch && (/^\d+$/.test(cleaned) || /(เครดิต|credit|วัน|day|net)/i.test(cleaned))) {
    const days = parseInt(numMatch[0], 10);
    if (days === 0) return 'เงินสด';
    return String(days);
  }
  return cleaned;
}

export function normalizeValidDaysValue(rawValidDays: unknown): string {
  const cleaned = String(rawValidDays ?? '').trim();
  if (!cleaned) return '30';
  const numMatch = cleaned.match(/\d+/);
  if (numMatch) {
    const num = Math.max(1, parseInt(numMatch[0], 10));
    return String(num);
  }
  return cleaned;
}

export function isCashEligibleTerm(term: string): boolean {
  const normalized = normalizePaymentTermValue(term);
  return normalized === '30' || normalized === 'เงินสด';
}

export function parseQtyValue(val: unknown): number {
  const num = parseFloat(String(val ?? '1').replace(/,/g, ''));
  if (Number.isNaN(num) || num <= 0) return 1;
  return Math.round(num * 100) / 100;
}

export function formatPrice(val: unknown): string {
  const num = parseFloat(String(val ?? '0').replace(/,/g, ''));
  if (Number.isNaN(num)) return '0.00';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatQty(val: unknown): string {
  const validNum = parseQtyValue(val);
  return validNum.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export interface LineCalculation {
  originalLine: number;
  lineTotal: number;
  discountAmount: number;
}

export function calculateQuotationLine(item: QuotationItem): LineCalculation {
  const qty = parseQtyValue(item.qty);
  const rawUnitPrice = Number.isFinite(item.customPrice) ? item.customPrice : item.basePrice;
  const unitPrice = Math.max(0, rawUnitPrice);
  const originalLine = Math.max(0, unitPrice * qty);

  if (item.statusMode === 'free' || item.statusMode === 'dash') {
    return {
      originalLine,
      lineTotal: 0,
      discountAmount: originalLine,
    };
  }

  let lineTotal = originalLine;
  const rawDisc = stripFreeTagFromDiscountText(item.customDiscount || '');
  const numDisc = parseFloat(rawDisc.replace(/,/g, '').replace(/[^0-9.-]/g, '')) || 0;
  const isAmount =
    rawDisc.includes('บาท') ||
    rawDisc.includes('฿') ||
    (!rawDisc.includes('%') && numDisc > 100);

  if (numDisc > 0) {
    const baseDiscVal = isAmount ? numDisc * qty : lineTotal * (numDisc / 100);
    lineTotal = Math.max(0, lineTotal - baseDiscVal);
  }

  const extraPct = Math.min(100, Math.max(0, Number(item.itemDiscVal) || 0));
  if (extraPct > 0) {
    const extraDisc = lineTotal * (extraPct / 100);
    lineTotal = Math.max(0, lineTotal - extraDisc);
  }

  const cashRateNum =
    parseFloat(normalizeCashPercentColumn(item.cashPercent).replace('%', '')) || 0;
  const cashRateFactor = Math.max(0, Math.min(100, cashRateNum)) / 100;
  if (item.includeCash && cashRateFactor > 0) {
    lineTotal = Math.max(0, lineTotal - lineTotal * cashRateFactor);
  }

  lineTotal = Math.max(0, lineTotal);
  return {
    originalLine,
    lineTotal,
    discountAmount: Math.max(0, originalLine - lineTotal),
  };
}

export interface QuotationTotals {
  beforeDiscount: number;
  discountTotal: number;
  subtotal: number;
  vatAmount: number;
  grandTotal: number;
  thaiBahtText: string;
}

export function calculateQuotationTotals(
  items: QuotationItem[],
  includeVat: boolean
): QuotationTotals {
  let beforeDiscount = 0;
  let discountTotal = 0;
  let subtotal = 0;

  for (const item of items) {
    const line = calculateQuotationLine(item);
    beforeDiscount += line.originalLine;
    discountTotal += line.discountAmount;
    subtotal += line.lineTotal;
  }

  const vatAmount = includeVat ? subtotal * 0.07 : 0;
  const grandTotal = subtotal + vatAmount;

  return {
    beforeDiscount: Math.round(beforeDiscount * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    subtotal: Math.round(subtotal * 100) / 100,
    vatAmount: Math.round(vatAmount * 100) / 100,
    grandTotal: Math.round(grandTotal * 100) / 100,
    thaiBahtText: arabicNumberToThaiText(grandTotal),
  };
}

function readThaiDigits(strNum: string): string {
  const positions = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];
  const digits = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  let output = '';
  const len = strNum.length;

  for (let i = 0; i < len; i++) {
    const digit = parseInt(strNum[i], 10);
    const pos = len - i - 1;
    if (digit !== 0) {
      if (pos % 6 === 1 && digit === 1) {
        output += 'สิบ';
      } else if (pos % 6 === 1 && digit === 2) {
        output += 'ยี่สิบ';
      } else if (pos % 6 === 0 && digit === 1 && len > 1 && strNum[i - 1] !== '0') {
        output += 'เอ็ด';
      } else {
        output += digits[digit] + positions[pos % 6];
      }
    }
    if (pos > 0 && pos % 6 === 0 && strNum.slice(Math.max(0, i - 5), i + 1) !== '000000') {
      output += 'ล้าน';
    }
  }
  return output;
}

export function arabicNumberToThaiText(amount: number): string {
  const num = Number(amount);
  if (Number.isNaN(num) || num <= 0) return 'ศูนย์บาทถ้วน';
  const [intPart, decPart] = num.toFixed(2).split('.');
  let text = (parseInt(intPart, 10) === 0 ? 'ศูนย์' : readThaiDigits(intPart)) + 'บาท';
  text += decPart === '00' ? 'ถ้วน' : readThaiDigits(decPart) + 'สตางค์';
  return text;
}

export function getQuotationWords(amount: number, lang: Language = 'th'): string {
  return lang === 'en' ? arabicNumberToEnglishText(amount) : arabicNumberToThaiText(amount);
}

export function getNextQuoteNumber(
  existingQuoteNumbers: string[],
  now: Date = new Date()
): string {
  const thaiYearFull = now.getFullYear() + 543;
  const yearStr = String(thaiYearFull).slice(-2);
  const monthStr = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `QT${yearStr}${monthStr}`;

  let maxNum = 0;
  for (const qRaw of existingQuoteNumbers) {
    const q = String(qRaw || '').trim();
    if (q.startsWith(prefix)) {
      const suffix = q.substring(prefix.length).replace(/[^0-9]/g, '');
      const n = parseInt(suffix, 10);
      if (!Number.isNaN(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }

  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

const THAI_MONTH_MAP: Record<string, number> = {
  'ม.ค.': 0,
  มกราคม: 0,
  'ก.พ.': 1,
  กุมภาพันธ์: 1,
  'มี.ค.': 2,
  มีนาคม: 2,
  'เม.ย.': 3,
  เมษายน: 3,
  'พ.ค.': 4,
  พฤษภาคม: 4,
  'มิ.ย.': 5,
  มิถุนายน: 5,
  'ก.ค.': 6,
  กรกฎาคม: 6,
  'ส.ค.': 7,
  สิงหาคม: 7,
  'ก.ย.': 8,
  กันยายน: 8,
  'ต.ค.': 9,
  ตุลาคม: 9,
  'พ.ย.': 10,
  พฤศจิกายน: 10,
  'ธ.ค.': 11,
  ธันวาคม: 11,
};

export function parseThaiOrIsoDate(dateStr: string): Date | null {
  const raw = String(dateStr || '').trim();
  if (!raw) return null;

  const thaiMatch = raw.match(/^(\d{1,2})\s+([^\s\d]+)\s+(\d{4})$/);
  if (thaiMatch) {
    const day = parseInt(thaiMatch[1], 10);
    const month = THAI_MONTH_MAP[thaiMatch[2]];
    const rawYear = parseInt(thaiMatch[3], 10);
    if (month !== undefined && !Number.isNaN(day) && !Number.isNaN(rawYear)) {
      const year = rawYear > 2400 ? rawYear - 543 : rawYear;
      const d = new Date(year, month, day);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  const isoDateMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDateMatch) {
    const rawYear = parseInt(isoDateMatch[1], 10);
    const month = parseInt(isoDateMatch[2], 10) - 1;
    const day = parseInt(isoDateMatch[3], 10);
    const year = rawYear > 2400 ? rawYear - 543 : rawYear;
    const d = new Date(year, month, day);
    if (
      !Number.isNaN(d.getTime()) &&
      d.getFullYear() === year &&
      d.getMonth() === month &&
      d.getDate() === day
    ) {
      return d;
    }
  }

  const slashMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const day = parseInt(slashMatch[1], 10);
    const month = parseInt(slashMatch[2], 10) - 1;
    const rawYear = parseInt(slashMatch[3], 10);
    const year = rawYear > 2400 ? rawYear - 543 : rawYear;
    const d = new Date(year, month, day);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return null;
}

export function computeExpiryDateLabel(
  dateStr: string,
  validDays: string | number,
  lang: Language = 'th'
): string {
  const days = Math.max(1, parseInt(String(validDays ?? '30'), 10) || 30);
  const baseDate = parseThaiOrIsoDate(dateStr) || new Date();
  const expiry = new Date(baseDate.getTime());
  expiry.setDate(expiry.getDate() + days);
  return expiry.toLocaleDateString(getLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function createQuotationItemFromProduct(
  product: Product,
  paymentTerm: string,
  qty = 1
): QuotationItem {
  const cashPercent = normalizeCashPercentColumn(product.cashPercent);
  const cashRate = parseFloat(cashPercent.replace('%', '')) || 0;
  const cashEligible = isCashEligibleTerm(paymentTerm) && cashRate > 0;
  return {
    id: `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: product.id,
    code: product.code,
    name: product.name,
    pkg: product.pkg || '-',
    unit: product.unit || 'ชิ้น',
    basePrice: product.price,
    customPrice: product.price,
    qty: parseQtyValue(qty),
    customDiscount: normalizeDiscountColumn(product.discount),
    itemDiscVal: 0,
    statusMode: 'normal',
    includeCash: cashEligible,
    cashPercent,
    note: product.note || '-',
  };
}
