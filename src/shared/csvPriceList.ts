import {
  detectCategoryCode,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
} from './quotationMath.ts';
import type { Product } from './types.ts';

export const PRODUCT_SHEET_HEADERS = [
  'รหัสสินค้า',
  'ชื่อสินค้า',
  'บรรจุ/ลัง',
  'หน่วยนับ',
  'ราคา',
  'ส่วนลด',
  'เงินสด',
  'หมายเหตุ',
  'ประเภทสินค้า',
] as const;

/**
 * RFC 4180 compliant CSV parser supporting UTF-8 BOM, CRLF/LF, and quoted fields with commas/quotes.
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleanText = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (cleanText[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function parsePriceCell(rawPrice: unknown): {
  price: number;
  priceNote: string | null;
} {
  const raw = String(rawPrice ?? '').trim();
  if (!raw) return { price: 0, priceNote: null };
  const normalized = raw.replace(/,/g, '').replace(/฿/g, '').trim();
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) {
    return { price: 0, priceNote: raw };
  }
  return { price: Math.round(num * 100) / 100, priceNote: null };
}

export function normalizeHeaderKey(cell: unknown): string {
  return String(cell ?? '')
    .replace(/\u00a0/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[\s_().:/\\-]+/g, '');
}

export function resolveHeaderColumnMap<K extends string>(
  firstRow: unknown[] | undefined,
  aliases: Record<K, readonly string[]>,
  defaultOrder: readonly K[]
): { isHeader: boolean; indices: Record<K, number> } {
  const keys = Object.keys(aliases) as K[];
  const indices = {} as Record<K, number>;
  defaultOrder.forEach((k, idx) => {
    indices[k] = idx;
  });
  if (!firstRow || firstRow.length === 0) {
    return { isHeader: false, indices };
  }

  const normalizedCells = firstRow.map(normalizeHeaderKey);
  const matched = {} as Partial<Record<K, number>>;
  let matchCount = 0;

  for (const key of keys) {
    const aliasList = aliases[key].map(normalizeHeaderKey);
    const colIdx = normalizedCells.findIndex(
      (cellNorm) => cellNorm !== '' && aliasList.includes(cellNorm)
    );
    if (colIdx !== -1) {
      matched[key] = colIdx;
      matchCount += 1;
    }
  }

  const primaryKey = defaultOrder[0];
  const hasPrimaryHeader =
    matched[primaryKey] !== undefined && (matched[primaryKey] as number) <= 1;
  const isHeader = matchCount >= 2 || hasPrimaryHeader;

  if (!isHeader) {
    return { isHeader: false, indices };
  }

  const claimedIndices = new Set<number>(
    Object.values(matched).filter((v): v is number => typeof v === 'number')
  );

  for (const key of keys) {
    if (matched[key] !== undefined) {
      indices[key] = matched[key] as number;
    } else {
      const defIdx = defaultOrder.indexOf(key);
      const cellAtDef = defIdx >= 0 ? normalizedCells[defIdx] : '';
      indices[key] =
        defIdx !== -1 && !claimedIndices.has(defIdx) && !cellAtDef ? defIdx : -1;
    }
  }

  return { isHeader: true, indices };
}

export type ProductColumnKey =
  | 'code'
  | 'name'
  | 'pkg'
  | 'unit'
  | 'price'
  | 'discount'
  | 'cashPercent'
  | 'note'
  | 'category';

export const PRODUCT_HEADER_ALIASES: Record<ProductColumnKey, readonly string[]> = {
  code: ['รหัสสินค้า', 'code', 'productcode', 'itemcode', 'sku', 'รหัส'],
  name: ['ชื่อสินค้า', 'name', 'productname', 'description', 'รายการสินค้า', 'รายละเอียดสินค้า'],
  pkg: ['บรรจุ/ลัง', 'บรรจุลัง', 'บรรจุ', 'pkg', 'pack', 'packing', 'packcarton'],
  unit: ['หน่วยนับ', 'หน่วย', 'unit'],
  price: ['ราคา', 'price', 'unitprice', 'ราคาต่อหน่วย'],
  discount: ['ส่วนลด', 'discount', 'disc'],
  cashPercent: ['เงินสด', 'ส่วนลดเงินสด', 'cash', 'cashpercent', 'cashdiscount'],
  note: ['หมายเหตุ', 'note', 'remarks', 'remark'],
  category: [
    'ประเภทสินค้า',
    'ประเภทสินค้าหลัก',
    'หมวดหมู่',
    'หมวดหมู่สินค้า',
    'ประเภท',
    'กลุ่มสินค้า',
    'producttype',
    'product type',
    'maincategory',
    'main category',
    'category',
  ],
};

export const PRODUCT_COLUMN_ORDER: readonly ProductColumnKey[] = [
  'code',
  'name',
  'pkg',
  'unit',
  'price',
  'discount',
  'cashPercent',
  'note',
  'category',
];

export function isProductHeaderRow(cells: string[]): boolean {
  return resolveHeaderColumnMap(
    cells,
    PRODUCT_HEADER_ALIASES,
    PRODUCT_COLUMN_ORDER
  ).isHeader;
}

export function rowCellsToProduct(
  cells: string[],
  rowIndex: number,
  nowIso: string = new Date().toISOString(),
  columnMap?: Record<ProductColumnKey, number>
): Product | null {
  const get = (key: ProductColumnKey, fallbackIdx: number): string => {
    const idx = columnMap ? columnMap[key] : fallbackIdx;
    return idx >= 0 ? String(cells[idx] ?? '') : '';
  };

  const rawCode = get('code', 0).replace(/\u00a0/g, ' ').trim();
  const rawName = get('name', 1).replace(/\u00a0/g, ' ').trim();
  if (!rawCode && !rawName) return null;

  const code = rawCode || '-';
  const name = rawName || rawCode;
  const pkg = get('pkg', 2).trim() || '-';
  const unit = get('unit', 3).trim() || 'ชิ้น';
  const { price, priceNote } = parsePriceCell(get('price', 4));
  const discount = normalizeDiscountColumn(get('discount', 5));
  const cashPercent = normalizeCashPercentColumn(get('cashPercent', 6));
  let note = get('note', 7).trim() || '-';
  if (priceNote) {
    note = note === '-' ? `ราคา: ${priceNote}` : `${note} (ราคา: ${priceNote})`;
  }
  const getCategory = (): string => {
    const idx = columnMap && columnMap.category >= 0 ? columnMap.category : 8;
    return idx >= 0 ? String(cells[idx] ?? '').replace(/\u00a0/g, ' ').trim() : '';
  };
  const category = detectCategoryCode(code, name, getCategory());

  return {
    id: `prod-row-${rowIndex}`,
    code,
    name,
    pkg,
    unit,
    price,
    discount,
    cashPercent,
    note,
    category,
    updatedAt: nowIso,
  };
}

export function productToRowCells(product: Product): (string | number)[] {
  return [
    product.code === '-' ? '' : product.code,
    product.name,
    product.pkg || '-',
    product.unit || 'ชิ้น',
    product.price,
    product.discount || '0%',
    product.cashPercent || '3%',
    product.note || '-',
    product.category,
  ];
}

export function parsePriceListCsv(
  csvText: string,
  nowIso: string = new Date().toISOString()
): Product[] {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    PRODUCT_HEADER_ALIASES,
    PRODUCT_COLUMN_ORDER
  );
  const startIndex = isHeader ? 1 : 0;
  const products: Product[] = [];
  for (let i = startIndex; i < rows.length; i++) {
    const product = rowCellsToProduct(rows[i], i + 1, nowIso, indices);
    if (product) {
      products.push(product);
    }
  }
  return products;
}
