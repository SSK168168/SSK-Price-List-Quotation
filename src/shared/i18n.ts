import type { CategoryCode } from './types.ts';

export type Language = 'th' | 'en';

export const DEFAULT_LANGUAGE: Language = 'th';

export function normalizeLanguage(raw: unknown): Language {
  return String(raw || '').trim().toLowerCase() === 'en' ? 'en' : 'th';
}

export function getLocale(lang: Language): string {
  return lang === 'en' ? 'en-US' : 'th-TH';
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seven' + 'ty',
  'Eighty',
  'Ninety',
];

const SCALES = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

function convertHundreds(num: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(num / 100);
  const remainder = num % 100;

  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }

  if (remainder > 0) {
    if (remainder < 20) {
      parts.push(ONES[remainder]);
    } else {
      const ten = Math.floor(remainder / 10);
      const one = remainder % 10;
      parts.push(one > 0 ? `${TENS[ten]}-${ONES[one]}` : TENS[ten]);
    }
  }

  return parts.join(' ');
}

function integerToEnglishWords(n: number): string {
  if (n === 0) return 'Zero';
  const chunks: number[] = [];
  let remaining = Math.floor(n);
  while (remaining > 0) {
    chunks.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = chunks.length - 1; i >= 0; i--) {
    const chunk = chunks[i];
    if (chunk === 0) continue;
    const scale = SCALES[i] ? ` ${SCALES[i]}` : '';
    words.push(`${convertHundreds(chunk)}${scale}`);
  }
  return words.join(' ');
}

export function arabicNumberToEnglishText(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 'Zero Baht Only';
  const [intStr, decStr] = num.toFixed(2).split('.');
  const baht = parseInt(intStr, 10) || 0;
  const satang = parseInt(decStr, 10) || 0;

  const bahtWords = `${integerToEnglishWords(baht)} Baht`;
  if (satang === 0) {
    return `${bahtWords} Only`;
  }
  return `${bahtWords} and ${integerToEnglishWords(satang)} Satang`;
}

export function getCategoryLabel(
  code: CategoryCode,
  lang: Language
): { label: string; description: string } {
  const clean = String(code || '').trim();
  if (lang === 'en') {
    if (clean === 'CONSTRUCTION') {
      return {
        label: 'Construction, Electrical & Plumbing',
        description: 'Trowels, cement, adhesives, paint, plumbing, electrical',
      };
    }
    if (clean === 'TOOLS') {
      return {
        label: 'Hand Tools & Safety Equipment',
        description: 'Pliers, hammers, screwdrivers, tapes, cutting discs',
      };
    }
    if (!clean || clean === 'HARDWARE') {
      return {
        label: 'Hardware & Door Fittings',
        description: 'Latches, locks, screws, hinges, door accessories',
      };
    }
    return {
      label: clean,
      description: clean,
    };
  }

  if (clean === 'CONSTRUCTION') {
    return {
      label: 'วัสดุก่อสร้างและไฟฟ้าประปา',
      description: 'เกรียง, ปูน, กาว, สี, ประปา, ไฟฟ้า',
    };
  }
  if (clean === 'TOOLS') {
    return {
      label: 'เครื่องมือช่างและอุปกรณ์เซฟตี้',
      description: 'คีม, ค้อน, ไขควง, ตลับเมตร, ใบตัด',
    };
  }
  if (!clean || clean === 'HARDWARE') {
    return {
      label: 'ฮาร์ดแวร์',
      description: 'กลอน, กุญแจ, สกรู, บานพับ, อุปกรณ์ประตู',
    };
  }
  return {
    label: clean,
    description: clean,
  };
}

export function getPaymentTermLabel(term: string, lang: Language): string {
  const clean = String(term || '').trim();
  if (!clean) {
    return lang === 'en' ? '30 Days' : '30 วัน';
  }
  const lower = clean.toLowerCase();
  if (clean.includes('สด') || lower === 'cash' || lower === 'cod' || clean === '0') {
    return lang === 'en' ? 'Cash' : 'เงินสด';
  }
  const num = clean.match(/\d+/)?.[0];
  if (num && /^\d+(\s*(วัน|days?))?$/i.test(clean)) {
    return lang === 'en' ? `${num} Days` : `${num} วัน`;
  }
  return clean;
}
