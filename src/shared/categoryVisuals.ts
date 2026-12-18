export type CategoryVisualKey =
  | 'doors'
  | 'fasteners'
  | 'plumbing'
  | 'tools'
  | 'paint'
  | 'abrasives'
  | 'construction'
  | 'agriculture'
  | 'cleaning'
  | 'electrical'
  | 'other'
  | 'default';

export interface CategoryVisualTheme {
  visualKey: CategoryVisualKey;
  bg: string;
  text: string;
  border: string;
  bar: string;
}

const VISUAL_THEMES: Record<CategoryVisualKey, Omit<CategoryVisualTheme, 'visualKey'>> = {
  doors: {
    bg: 'bg-cyan-50 dark:bg-cyan-950/40',
    text: 'text-cyan-600 dark:text-cyan-400',
    border: 'border-cyan-200 dark:border-cyan-800',
    bar: 'bg-cyan-500',
  },
  fasteners: {
    bg: 'bg-blue-50 dark:bg-blue-950/40',
    text: 'text-blue-600 dark:text-blue-400',
    border: 'border-blue-200 dark:border-blue-800',
    bar: 'bg-blue-600',
  },
  plumbing: {
    bg: 'bg-sky-50 dark:bg-sky-950/40',
    text: 'text-sky-600 dark:text-sky-400',
    border: 'border-sky-200 dark:border-sky-800',
    bar: 'bg-sky-500',
  },
  tools: {
    bg: 'bg-indigo-50 dark:bg-indigo-950/40',
    text: 'text-indigo-600 dark:text-indigo-400',
    border: 'border-indigo-200 dark:border-indigo-800',
    bar: 'bg-indigo-600',
  },
  paint: {
    bg: 'bg-purple-50 dark:bg-purple-950/40',
    text: 'text-purple-600 dark:text-purple-400',
    border: 'border-purple-200 dark:border-purple-800',
    bar: 'bg-purple-600',
  },
  abrasives: {
    bg: 'bg-orange-50 dark:bg-orange-950/40',
    text: 'text-orange-600 dark:text-orange-400',
    border: 'border-orange-200 dark:border-orange-800',
    bar: 'bg-orange-500',
  },
  construction: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    text: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-emerald-200 dark:border-emerald-800',
    bar: 'bg-emerald-600',
  },
  agriculture: {
    bg: 'bg-green-50 dark:bg-green-950/40',
    text: 'text-green-600 dark:text-green-400',
    border: 'border-green-200 dark:border-green-800',
    bar: 'bg-green-600',
  },
  cleaning: {
    bg: 'bg-amber-50 dark:bg-amber-950/40',
    text: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-200 dark:border-amber-800',
    bar: 'bg-amber-500',
  },
  electrical: {
    bg: 'bg-yellow-50 dark:bg-yellow-950/40',
    text: 'text-yellow-600 dark:text-yellow-400',
    border: 'border-yellow-200 dark:border-yellow-800',
    bar: 'bg-yellow-500',
  },
  other: {
    bg: 'bg-slate-100 dark:bg-slate-800/70',
    text: 'text-slate-600 dark:text-slate-300',
    border: 'border-slate-200 dark:border-slate-700',
    bar: 'bg-slate-500',
  },
  default: {
    bg: 'bg-teal-50 dark:bg-teal-950/40',
    text: 'text-teal-600 dark:text-teal-400',
    border: 'border-teal-200 dark:border-teal-800',
    bar: 'bg-teal-600',
  },
};

export function resolveCategoryVisualKey(
  name: string,
  codes: string[] = []
): CategoryVisualKey {
  const combined = `${name} ${codes.join(' ')}`.trim().toLowerCase();
  const compact = combined.replace(/\s+/g, '');

  if (!compact) return 'default';

  if (
    compact.includes('อื่นๆ') ||
    compact.includes('ทั่วไป') ||
    compact === 'other' ||
    compact === 'others' ||
    compact.includes('ไม่ระบุ') ||
    compact.includes('uncategorized')
  ) {
    return 'other';
  }

  if (
    combined.includes('ประตู') ||
    combined.includes('หน้าต่าง') ||
    combined.includes('กุญแจ') ||
    combined.includes('door') ||
    combined.includes('window') ||
    combined.includes('lock') ||
    combined.includes('hardware') ||
    combined.includes('ฮาร์ดแวร์')
  ) {
    return 'doors';
  }

  if (
    combined.includes('น็อต') ||
    combined.includes('สกรู') ||
    combined.includes('ตะปู') ||
    combined.includes('ยึด') ||
    combined.includes('พุก') ||
    combined.includes('screw') ||
    combined.includes('bolt') ||
    combined.includes('fastener')
  ) {
    return 'fasteners';
  }

  if (
    combined.includes('งานขัด') ||
    combined.includes('ขัด') ||
    combined.includes('เจียร') ||
    combined.includes('กระดาษทราย') ||
    combined.includes('ใบตัด') ||
    combined.includes('abrasive') ||
    combined.includes('grinding')
  ) {
    return 'abrasives';
  }

  if (
    combined.includes('สี') ||
    combined.includes('เคมี') ||
    combined.includes('กาว') ||
    combined.includes('ซิลิโคน') ||
    combined.includes('paint') ||
    combined.includes('chemical') ||
    combined.includes('glue')
  ) {
    return 'paint';
  }

  if (
    combined.includes('เกษตร') ||
    combined.includes('ทำสวน') ||
    combined.includes('ต้นไม้') ||
    combined.includes('garden') ||
    combined.includes('agri')
  ) {
    return 'agriculture';
  }

  if (
    combined.includes('ทำความสะอาด') ||
    combined.includes('บรรจุภัณฑ์') ||
    combined.includes('ไม้กวาด') ||
    combined.includes('เทป') ||
    combined.includes('clean') ||
    combined.includes('pack')
  ) {
    return 'cleaning';
  }

  if (
    combined.includes('ก่อสร้าง') ||
    combined.includes('งานปูน') ||
    combined.includes('ปูน') ||
    combined.includes('construction') ||
    combined.includes('masonry')
  ) {
    return 'construction';
  }

  if (
    combined.includes('ประปา') ||
    combined.includes('สุขภัณฑ์') ||
    combined.includes('ท่อ') ||
    combined.includes('ก๊อก') ||
    combined.includes('plumbing') ||
    combined.includes('sanitary')
  ) {
    return 'plumbing';
  }

  if (
    combined.includes('เครื่องมือ') ||
    combined.includes('ช่าง') ||
    combined.includes('เซฟตี้') ||
    combined.includes('tools') ||
    combined.includes('tool')
  ) {
    return 'tools';
  }

  if (
    combined.includes('ไฟฟ้า') ||
    combined.includes('สายไฟ') ||
    combined.includes('electrical')
  ) {
    return 'electrical';
  }

  return 'default';
}

export function getCategoryVisualTheme(
  name: string,
  codes: string[] = []
): CategoryVisualTheme {
  const visualKey = resolveCategoryVisualKey(name, codes);
  return {
    visualKey,
    ...VISUAL_THEMES[visualKey],
  };
}
