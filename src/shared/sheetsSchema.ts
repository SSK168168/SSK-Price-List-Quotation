import {
  PRODUCT_COLUMN_ORDER,
  PRODUCT_HEADER_ALIASES,
  PRODUCT_SHEET_HEADERS,
  productToRowCells,
  resolveHeaderColumnMap,
  rowCellsToProduct,
} from './csvPriceList.ts';
import {
  calculateQuotationTotals,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
  normalizeRoleName,
  normalizeValidDaysValue,
  parseQtyValue,
} from './quotationMath.ts';
import {
  computeBackorderGrandTotal,
  toIsoDateInputValue,
} from './backorderUtils.ts';
import { sanitizeBackorderImages } from './imageUpload.ts';
import type {
  BackorderItem,
  BackorderRecord,
  CategoryRuleItem,
  Customer,
  Product,
  QuotationItem,
  QuotationRecord,
  SheetsTabMapping,
  UserAccount,
} from './types.ts';

export const DEFAULT_TAB_MAPPING: SheetsTabMapping = {
  products: 'Price list',
  quotations: 'QuotationHistory',
  customers: 'ลูกค้า',
  users: 'Users',
  backorders: 'รายการค้างส่ง',
  backorderImages: 'รูปภาพค้างส่ง',
  categoryRules: 'Category_Rules',
};


export const QUOTATION_SHEET_HEADERS = [
  'เลขที่ใบเสนอราคา',
  'วันที่',
  'รหัสลูกค้า',
  'ชื่อลูกค้า',
  'ที่อยู่',
  'เบอร์โทร',
  'การขนส่ง',
  'รวมเป็นเงินสุทธิ',
  'ข้อมูลสินค้า(JSON)',
  'เลขผู้เสียภาษี',
  'คิดVAT',
  'ยืนราคา(วัน)',
  'เงื่อนไขชำระ',
  'หมายเหตุเอกสาร',
  'ผู้ดูแล',
  'เบอร์โทรผู้ดูแล',
  'สาขา',
  'หมายเหตุภายใน',
  'เจ้าของข้อมูล (Username)',
  'ผู้สร้าง (Username)',
] as const;

export const CUSTOMER_SHEET_HEADERS = [
  'รหัสลูกค้า',
  'ชื่อลูกค้า',
  'ที่อยู่',
  'เลขผู้เสียภาษี',
  'เบอร์โทร',
  'การขนส่ง',
  'เงื่อนไขชำระ',
  'สาขา',
  'เจ้าของข้อมูล (Username)',
] as const;

export const USER_SHEET_HEADERS = [
  'Username',
  'Password',
  'Role',
  'Name',
  'Status',
  'เบอร์โทร',
] as const;

export const BACKORDER_SHEET_HEADERS = [
  'รหัสอ้างอิง',
  'วันที่',
  'เลขที่ PO',
  'รหัสลูกค้า',
  'ชื่อลูกค้า',
  'ที่อยู่',
  'การขนส่ง',
  'ยอดรวม',
  'ข้อมูลสินค้า(JSON)',
  'หมายเหตุ',
  'สถานะ',
  'ผู้บันทึก',
  'อัปเดตล่าสุด',
  'สาขา',
  'เจ้าของข้อมูล (Username)',
] as const;

export const BACKORDER_IMAGE_SHEET_HEADERS = [
  'รหัสค้างส่ง',
  'ลำดับรูป',
  'ลำดับชิ้นส่วน',
  'ข้อมูลรูป',
  'อัปเดตล่าสุด',
] as const;

export const SHEETS_IMAGE_CHUNK_SIZE = 45_000;

export { PRODUCT_SHEET_HEADERS };

/**
 * Extracts and validates a Google Spreadsheet ID from either a full Google Sheets URL or a raw ID string.
 */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,120})/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{15,120}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function resolveTabMapping(
  availableTabs: string[],
  preferred?: Partial<SheetsTabMapping>
): SheetsTabMapping {
  const findMatch = (candidate: string | undefined, fallbacks: string[], defaultName: string) => {
    if (candidate && availableTabs.includes(candidate)) return candidate;
    for (const fb of fallbacks) {
      const exact = availableTabs.find(
        (t) => t.trim().toLowerCase() === fb.trim().toLowerCase()
      );
      if (exact) return exact;
    }
    return candidate || defaultName;
  };

  const productsFallback =
    availableTabs.find((t) => t.includes('สินค้า') || t.toLowerCase().includes('price')) ||
    availableTabs[0] ||
    DEFAULT_TAB_MAPPING.products;

  return {
    products: findMatch(
      preferred?.products,
      [DEFAULT_TAB_MAPPING.products, 'รายการสินค้า', 'PriceList', productsFallback],
      DEFAULT_TAB_MAPPING.products
    ),
    quotations: findMatch(
      preferred?.quotations,
      [
        DEFAULT_TAB_MAPPING.quotations,
        'ประวัติใบเสนอราคา',
        'Quotation History',
        'Quotations',
      ],
      DEFAULT_TAB_MAPPING.quotations
    ),
    customers: findMatch(
      preferred?.customers,
      [DEFAULT_TAB_MAPPING.customers, 'Customers'],
      DEFAULT_TAB_MAPPING.customers
    ),
    users: findMatch(
      preferred?.users,
      [DEFAULT_TAB_MAPPING.users, 'USERS'],
      DEFAULT_TAB_MAPPING.users
    ),
    backorders: findMatch(
      preferred?.backorders,
      [
        DEFAULT_TAB_MAPPING.backorders || 'รายการค้างส่ง',
        'Backorders',
        'ค้างส่ง',
        'ข้อมูลค้างส่ง',
      ],
      DEFAULT_TAB_MAPPING.backorders || 'รายการค้างส่ง'
    ),
    backorderImages: findMatch(
      preferred?.backorderImages,
      [
        DEFAULT_TAB_MAPPING.backorderImages || 'รูปภาพค้างส่ง',
        'Backorder_Images',
        'BackorderImages',
        'รูปค้างส่ง',
      ],
      DEFAULT_TAB_MAPPING.backorderImages || 'รูปภาพค้างส่ง'
    ),
    categoryRules: findMatch(
      preferred?.categoryRules,
      [
        DEFAULT_TAB_MAPPING.categoryRules || 'Category_Rules',
        'Category_Rules',
        'CategoryRules',
        'category_rules',
        'หมวดหมู่สินค้า',
        'ประเภทสินค้า',
      ],
      DEFAULT_TAB_MAPPING.categoryRules || 'Category_Rules'
    ),
  };
}

export function rowsToProducts(
  rows: string[][],
  existingProducts: Product[] = [],
  nowIso: string = new Date().toISOString()
): Product[] {
  if (!rows || rows.length === 0) return [];
  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    PRODUCT_HEADER_ALIASES,
    PRODUCT_COLUMN_ORDER
  );
  const startIdx = isHeader ? 1 : 0;
  const existingByRowId = new Map<string, Product>();
  const existingByCodeAndName = new Map<string, Product>();
  for (const p of existingProducts) {
    existingByRowId.set(p.id, p);
    existingByCodeAndName.set(`${p.code}::${p.name}`, p);
  }

  const out: Product[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const parsed = rowCellsToProduct(rows[i], i + 1, nowIso, indices);
    if (!parsed) continue;
    const prev =
      existingByRowId.get(parsed.id) ||
      existingByCodeAndName.get(`${parsed.code}::${parsed.name}`);
    if (prev) {
      const unchanged =
        prev.code === parsed.code &&
        prev.name === parsed.name &&
        prev.pkg === parsed.pkg &&
        prev.unit === parsed.unit &&
        prev.price === parsed.price &&
        prev.discount === parsed.discount &&
        prev.cashPercent === parsed.cashPercent &&
        prev.note === parsed.note &&
        prev.category === parsed.category;
      out.push({
        ...parsed,
        id: prev.id,
        updatedAt: unchanged ? prev.updatedAt : nowIso,
      });
    } else {
      out.push(parsed);
    }
  }
  return out;
}

export function productsToRows(products: Product[]): (string | number)[][] {
  return [
    [...PRODUCT_SHEET_HEADERS],
    ...products.map((p) => productToRowCells(p)),
  ];
}

type CustomerColumnKey =
  | 'code'
  | 'name'
  | 'address'
  | 'taxId'
  | 'phone'
  | 'shipping'
  | 'paymentTerm'
  | 'branch'
  | 'ownerUsername';

const CUSTOMER_HEADER_ALIASES: Record<CustomerColumnKey, readonly string[]> = {
  code: ['รหัสลูกค้า', 'รหัส', 'code', 'customercode', 'custcode', 'customerid', 'id'],
  name: [
    'ชื่อลูกค้า',
    'ชื่อลูกค้า / ร้านค้า',
    'ชื่อร้าน / ลูกค้า',
    'เรียน / ชื่อลูกค้า',
    'เรียน / ถึง',
    'ชื่อร้านค้า',
    'ชื่อร้าน',
    'ลูกค้า',
    'customername',
    'companyname',
    'company',
    'customer',
    'name',
  ],
  address: ['ที่อยู่', 'ที่อยู่ลูกค้า', 'address', 'customeraddress'],
  taxId: [
    'เลขผู้เสียภาษี',
    'เลขประจำตัวผู้เสียภาษี',
    'เลขที่ผู้เสียภาษี',
    'เลขประจำตัวผู้เสียภาษีลูกค้า',
    'taxid',
    'tax',
  ],
  phone: ['เบอร์โทร', 'เบอร์โทรศัพท์', 'เบอร์ติดต่อ', 'โทร', 'ติดต่อ', 'phone', 'tel', 'contact'],
  shipping: ['การขนส่ง', 'ขนส่ง', 'วิธีจัดส่ง', 'shipping', 'shippingmethod', 'delivery'],
  paymentTerm: [
    'เงื่อนไขชำระ',
    'เงื่อนไขชำระเงิน',
    'เงื่อนไขการชำระ',
    'เงื่อนไขการชำระเงิน',
    'เงื่อนไข',
    'การชำระเงิน',
    'วิธีชำระเงิน',
    'ชำระเงิน',
    'เครดิต',
    'เครดิต (วัน)',
    'เครดิต(วัน)',
    'เครดิตวัน',
    'paymentterm',
    'paymentterms',
    'paymentmethod',
    'payment',
    'creditterm',
    'creditterms',
    'credit',
    'terms',
    'term',
  ],
  branch: [
    'สาขา',
    'ชื่อสาขา',
    'สาขาลูกค้า',
    'สาขาที่',
    'branch',
    'customerbranch',
    'branchname',
    'branchoffice',
    'headoffice',
  ],
  ownerUsername: [
    'เจ้าของข้อมูล (Username)',
    'เจ้าของข้อมูล',
    'ผู้ดูแลข้อมูล',
    'ownerusername',
    'owner_username',
    'owner',
  ],
};

const CUSTOMER_COLUMN_ORDER: readonly CustomerColumnKey[] = [
  'code',
  'name',
  'address',
  'taxId',
  'phone',
  'shipping',
  'paymentTerm',
  'branch',
  'ownerUsername',
];

export function rowsToCustomers(
  rows: string[][],
  existingCustomers: Customer[] = [],
  nowIso: string = new Date().toISOString()
): Customer[] {
  if (!rows || rows.length === 0) return [];
  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    CUSTOMER_HEADER_ALIASES,
    CUSTOMER_COLUMN_ORDER
  );
  const startIdx = isHeader ? 1 : 0;
  const byCode = new Map(
    existingCustomers.map((c) => [c.code.toLowerCase(), c])
  );
  const byName = new Map(
    existingCustomers.map((c) => [c.name.toLowerCase(), c])
  );

  const headerRow = rows[0] || [];
  const hasOwnerCol = isHeader
    ? indices.ownerUsername >= 0 &&
      indices.ownerUsername < headerRow.length &&
      String(headerRow[indices.ownerUsername] ?? '').trim() !== ''
    : false;

  const out: Customer[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = (key: CustomerColumnKey) => {
      const col = indices[key];
      return col >= 0 ? String(r[col] ?? '').trim() : '';
    };
    const code = get('code');
    const name = get('name');
    if (!code && !name) continue;
    const prev =
      (code ? byCode.get(code.toLowerCase()) : undefined) ||
      (name ? byName.get(name.toLowerCase()) : undefined);
    const rawPaymentTerm = get('paymentTerm');
    const rawBranch = get('branch');
    const rawOwner = get('ownerUsername');
    const resolvedOwner = rawOwner || (hasOwnerCol ? '' : prev?.ownerUsername || '');
    out.push({
      id: prev?.id || `cust-row-${i + 1}`,
      code: code || prev?.code || `CUST-${String(out.length + 1).padStart(3, '0')}`,
      name: name || prev?.name || code,
      branch: rawBranch,
      address: get('address'),
      taxId: get('taxId'),
      phone: get('phone'),
      shipping: get('shipping'),
      paymentTerm: normalizePaymentTermValue(rawPaymentTerm !== '' ? rawPaymentTerm : '30'),
      ...(resolvedOwner ? { ownerUsername: resolvedOwner } : {}),
      updatedAt: nowIso,
    });
  }
  return out;
}

export function customersToRows(customers: Customer[]): string[][] {
  return [
    [...CUSTOMER_SHEET_HEADERS],
    ...customers.map((c) => [
      c.code,
      c.name,
      c.address,
      c.taxId,
      c.phone,
      c.shipping,
      c.paymentTerm,
      c.branch || '',
      c.ownerUsername || '',
    ]),
  ];
}

type QuotationColumnKey =
  | 'quoteNumber'
  | 'date'
  | 'customerId'
  | 'customerName'
  | 'customerAddress'
  | 'customerContact'
  | 'customerShipping'
  | 'grandTotal'
  | 'items'
  | 'customerTaxId'
  | 'includeVat'
  | 'validDays'
  | 'paymentTerm'
  | 'note'
  | 'salesContact'
  | 'salesPhone'
  | 'customerBranch'
  | 'internalNote'
  | 'ownerUsername'
  | 'createdBy';

const QUOTATION_HEADER_ALIASES: Record<QuotationColumnKey, readonly string[]> = {
  quoteNumber: [
    'เลขที่ใบเสนอราคา',
    'เลขที่เอกสาร',
    'เลขที่',
    'quotenumber',
    'quotationno',
    'quoteno',
  ],
  date: ['วันที่', 'วันที่เอกสาร', 'date', 'quotedate', 'documentdate'],
  customerId: ['รหัสลูกค้า', 'customerid', 'customercode', 'custcode'],
  customerName: [
    'ชื่อลูกค้า',
    'เรียน / ชื่อลูกค้า',
    'เรียน / ถึง',
    'ชื่อร้าน / ลูกค้า',
    'ชื่อลูกค้า / ร้านค้า',
    'ชื่อร้านค้า',
    'ชื่อร้าน',
    'ลูกค้า',
    'customername',
    'customer',
    'companyname',
  ],
  customerAddress: ['ที่อยู่', 'ที่อยู่ลูกค้า', 'customeraddress', 'address'],
  customerContact: ['เบอร์โทร', 'เบอร์โทรศัพท์', 'เบอร์ติดต่อ', 'โทร', 'ติดต่อ', 'customercontact', 'phone', 'tel', 'contact'],
  customerShipping: ['การขนส่ง', 'ขนส่ง', 'วิธีจัดส่ง', 'customershipping', 'shipping', 'shippingmethod'],
  grandTotal: [
    'รวมเป็นเงินสุทธิ',
    'ยอดสุทธิ',
    'ยอดสุทธิ (บาท)',
    'จำนวนเงินรวมทั้งสิ้น',
    'ราคาสุทธิ',
    'รวมสุทธิ',
    'ยอดรวม',
    'grandtotal',
    'total',
  ],
  items: [
    'ข้อมูลสินค้า(JSON)',
    'ข้อมูลสินค้า',
    'รายการสินค้า(JSON)',
    'รายการสินค้า',
    'items',
    'itemsjson',
  ],
  customerTaxId: [
    'เลขผู้เสียภาษี',
    'เลขประจำตัวผู้เสียภาษี',
    'เลขประจำตัวผู้เสียภาษีลูกค้า',
    'เลขที่ผู้เสียภาษี',
    'customertaxid',
    'taxid',
  ],
  includeVat: [
    'คิดVAT',
    'คิด VAT',
    'คิดภาษี',
    'ภาษีมูลค่าเพิ่ม',
    'คำนวณภาษีมูลค่าเพิ่ม VAT 7%',
    'VAT 7%',
    'ภาษี',
    'vat',
    'includevat',
  ],
  validDays: ['ยืนราคา(วัน)', 'ยืนราคา', 'วันยืนราคา', 'ระยะเวลายืนราคา', 'validdays', 'validity'],
  paymentTerm: [
    'เงื่อนไขชำระ',
    'เงื่อนไขชำระเงิน',
    'เงื่อนไขการชำระ',
    'เงื่อนไขการชำระเงิน',
    'เงื่อนไข',
    'การชำระเงิน',
    'วิธีชำระเงิน',
    'ชำระเงิน',
    'เครดิต',
    'เครดิต (วัน)',
    'เครดิต(วัน)',
    'เครดิตวัน',
    'paymentterm',
    'paymentterms',
    'paymentmethod',
    'payment',
    'creditterm',
    'creditterms',
    'credit',
    'terms',
    'term',
  ],
  note: ['หมายเหตุเอกสาร', 'หมายเหตุใบเสนอราคา', 'หมายเหตุ', 'note', 'remarks'],
  salesContact: [
    'ผู้ดูแล',
    'ผู้ติดต่อ',
    'ชื่อผู้ติดต่อ',
    'พนักงานขาย',
    'ผู้เสนอราคา',
    'salescontact',
    'contactperson',
    'salesperson',
  ],
  salesPhone: [
    'เบอร์โทรผู้ดูแล',
    'เบอร์ผู้ดูแล',
    'เบอร์โทรผู้ติดต่อ',
    'เบอร์ผู้ติดต่อ',
    'salesphone',
    'sales_phone',
    'caretakerphone',
  ],
  customerBranch: [
    'สาขา',
    'สาขาลูกค้า',
    'ชื่อสาขา',
    'สาขาที่',
    'branch',
    'customerbranch',
    'branchname',
    'branchoffice',
    'headoffice',
  ],
  internalNote: [
    'หมายเหตุภายใน',
    'โน้ตภายใน',
    'บันทึกภายใน',
    'internalnote',
    'internal_note',
    'internalremarks',
    'privatenote',
  ],
  ownerUsername: [
    'เจ้าของข้อมูล (Username)',
    'เจ้าของข้อมูล',
    'ownerusername',
    'owner_username',
    'owner',
  ],
  createdBy: [
    'ผู้สร้าง (Username)',
    'ผู้สร้าง',
    'createdby',
    'created_by',
  ],
};

const QUOTATION_COLUMN_ORDER: readonly QuotationColumnKey[] = [
  'quoteNumber',
  'date',
  'customerId',
  'customerName',
  'customerAddress',
  'customerContact',
  'customerShipping',
  'grandTotal',
  'items',
  'customerTaxId',
  'includeVat',
  'validDays',
  'paymentTerm',
  'note',
  'salesContact',
  'salesPhone',
  'customerBranch',
  'internalNote',
  'ownerUsername',
  'createdBy',
];

function normalizeQuotationItemsFromSheet(rawItems: unknown, rowIndex: number): QuotationItem[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it, idx) => ({
      id: String(it.id || `qi-row-${rowIndex}-${idx + 1}`),
      productId: String(it.productId || it.id || `prod-${idx + 1}`),
      code: String(it.code || '-'),
      name: String(it.name || '-'),
      pkg: String(it.pkg || '-'),
      unit: String(it.unit || 'ชิ้น'),
      basePrice: Math.max(0, Number(it.basePrice ?? it.customPrice) || 0),
      customPrice: Math.max(0, Number(it.customPrice ?? it.basePrice) || 0),
      qty: parseQtyValue(it.qty ?? 1),
      customDiscount: normalizeDiscountColumn(it.customDiscount ?? '0%'),
      itemDiscVal: Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0)),
      statusMode:
        it.statusMode === 'free' || it.statusMode === 'dash' ? it.statusMode : 'normal',
      includeCash: Boolean(it.includeCash),
      cashPercent: normalizeCashPercentColumn(it.cashPercent ?? '3%'),
      note: String(it.note || '-'),
    }));
}

function parseIncludeVatCell(raw: string): boolean {
  const vatRaw = raw.trim().toLowerCase();
  if (!vatRaw) return false;
  if (
    vatRaw === 'true' ||
    vatRaw === '1' ||
    vatRaw === 'yes' ||
    vatRaw === 'y' ||
    vatRaw === 'on' ||
    vatRaw === 'มี' ||
    vatRaw === 'ใช่' ||
    vatRaw === 'คิด' ||
    vatRaw === 'คิดภาษี' ||
    vatRaw === 'คิดvat' ||
    vatRaw === 'คิด vat'
  ) {
    return true;
  }
  return (
    (vatRaw.includes('vat') || vatRaw.includes('ภาษี')) &&
    !vatRaw.includes('ไม่') &&
    !vatRaw.includes('no') &&
    !vatRaw.includes('false')
  );
}

export function rowsToQuotations(
  rows: string[][],
  nowIso: string = new Date().toISOString()
): QuotationRecord[] {
  if (!rows || rows.length === 0) return [];
  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    QUOTATION_HEADER_ALIASES,
    QUOTATION_COLUMN_ORDER
  );
  const startIdx = isHeader ? 1 : 0;

  const out: QuotationRecord[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = (key: QuotationColumnKey) => {
      const col = indices[key];
      return col >= 0 ? String(r[col] ?? '').trim() : '';
    };
    const rawQuoteNumber = get('quoteNumber');
    const rawCustomerName = get('customerName');
    const rawCustomerId = get('customerId');
    if (!rawQuoteNumber && !rawCustomerName) continue;

    const quoteNumber = rawQuoteNumber || `QT-ROW-${i + 1}`;
    const customerName = rawCustomerName || rawCustomerId || '-';

    let items: QuotationItem[] = [];
    const rawItemsText = get('items');
    if (rawItemsText) {
      try {
        const parsed = JSON.parse(rawItemsText);
        items = normalizeQuotationItemsFromSheet(parsed, i + 1);
      } catch {
        items = [];
      }
    }

    const includeVat = parseIncludeVatCell(get('includeVat'));
    const rawTotal = get('grandTotal');
    const parsedTotal = parseFloat(
      rawTotal.replace(/,/g, '').replace(/[฿บาทTHB\s]/gi, '')
    );
    const grandTotalNum =
      rawTotal && Number.isFinite(parsedTotal)
        ? parsedTotal
        : items.length > 0
          ? calculateQuotationTotals(items, includeVat).grandTotal
          : 0;

    const rawPaymentTerm = get('paymentTerm');
    const rawSalesContact = get('salesContact');
    const rawSalesPhone = get('salesPhone');
    const rawCustomerBranch = get('customerBranch');
    const headerRow = rows[0] || [];
    const hasInternalNoteCol = isHeader
      ? indices.internalNote >= 0 &&
        indices.internalNote < headerRow.length &&
        String(headerRow[indices.internalNote] ?? '').trim() !== ''
      : indices.internalNote >= 0 && r.length > indices.internalNote;
    const rawInternalNote = get('internalNote');
    const rawOwnerUsername = get('ownerUsername');
    const rawCreatedBy = get('createdBy');
    out.push({
      quoteNumber,
      date: get('date'),
      customerId: rawCustomerId,
      customerName,
      ...(rawCustomerBranch ? { customerBranch: rawCustomerBranch } : {}),
      customerAddress: get('customerAddress'),
      customerContact: get('customerContact'),
      customerShipping: get('customerShipping'),
      grandTotal: Math.round(grandTotalNum * 100) / 100,
      items,
      customerTaxId: get('customerTaxId'),
      includeVat,
      validDays: normalizeValidDaysValue(get('validDays') || '30'),
      paymentTerm: normalizePaymentTermValue(rawPaymentTerm !== '' ? rawPaymentTerm : '30'),
      note: get('note'),
      ...(hasInternalNoteCol ? { internalNote: rawInternalNote } : {}),
      ...(rawSalesContact ? { salesContact: rawSalesContact } : {}),
      ...(rawSalesPhone ? { salesPhone: rawSalesPhone } : {}),
      ...(rawOwnerUsername ? { ownerUsername: rawOwnerUsername } : {}),
      ...(rawCreatedBy ? { createdBy: rawCreatedBy } : {}),
      updatedAt: nowIso,
    });
  }
  return out;
}

export function quotationsToRows(quotations: QuotationRecord[]): (string | number)[][] {
  return [
    [...QUOTATION_SHEET_HEADERS],
    ...quotations.map((q) => [
      q.quoteNumber,
      q.date,
      q.customerId,
      q.customerName,
      q.customerAddress,
      q.customerContact,
      q.customerShipping,
      q.grandTotal,
      JSON.stringify(q.items),
      q.customerTaxId,
      q.includeVat ? 'TRUE' : 'FALSE',
      q.validDays,
      q.paymentTerm,
      q.note || '',
      q.salesContact || '',
      q.salesPhone || '',
      q.customerBranch || '',
      q.internalNote || '',
      q.ownerUsername || '',
      q.createdBy || '',
    ]),
  ];
}

type UserColumnKey = 'username' | 'password' | 'role' | 'name' | 'status' | 'phone';

const USER_HEADER_ALIASES: Record<UserColumnKey, readonly string[]> = {
  username: [
    'username',
    'user',
    'userid',
    'ชื่อผู้ใช้',
    'ชื่อผู้ใช้งาน',
    'บัญชีผู้ใช้',
    'รหัสผู้ใช้',
  ],
  password: ['password', 'pass', 'pwd', 'รหัสผ่าน'],
  role: ['role', 'สิทธิ์', 'สิทธิ์ (Role)', 'ตำแหน่ง', 'บทบาท'],
  name: ['name', 'fullname', 'ชื่อ-นามสกุล', 'ชื่อ-สกุล', 'ชื่อ'],
  status: ['status', 'สถานะ', 'active'],
  phone: ['เบอร์โทร', 'เบอร์โทรศัพท์', 'โทร', 'เบอร์ติดต่อ', 'phone', 'tel', 'telephone', 'mobile'],
};

const USER_COLUMN_ORDER: readonly UserColumnKey[] = [
  'username',
  'password',
  'role',
  'name',
  'status',
  'phone',
];

function parseUserStatusCell(raw: string): 'Active' | 'Inactive' {
  const s = raw.trim().toLowerCase();
  if (
    s === 'inactive' ||
    s === 'disabled' ||
    s === 'false' ||
    s === '0' ||
    s === 'ระงับ' ||
    s === 'ปิดใช้งาน' ||
    s === 'ไม่ใช้งาน'
  ) {
    return 'Inactive';
  }
  return 'Active';
}

export function rowsToUsers(
  rows: string[][],
  existingUsers: UserAccount[] = [],
  nowIso: string = new Date().toISOString()
): UserAccount[] {
  if (!rows || rows.length === 0) return [];
  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    USER_HEADER_ALIASES,
    USER_COLUMN_ORDER
  );
  const startIdx = isHeader ? 1 : 0;
  const byUsername = new Map(
    existingUsers.map((u) => [u.username.toLowerCase(), u])
  );

  const out: UserAccount[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = (key: UserColumnKey) => {
      const col = indices[key];
      return col >= 0 ? String(r[col] ?? '').trim() : '';
    };
    const username = get('username');
    if (!username) continue;
    const prev = byUsername.get(username.toLowerCase());
    const rawPwd = get('password');
    const rawName = get('name');
    const rawPhone = get('phone');
    out.push({
      id: prev?.id || `user-row-${i + 1}`,
      username,
      password: rawPwd || prev?.password || '1234',
      role: normalizeRoleName(get('role')),
      name: rawName || prev?.name || username,
      phone: rawPhone,
      status: parseUserStatusCell(get('status')),
      updatedAt: nowIso,
    });
  }
  return out;
}

export function usersToRows(users: UserAccount[]): string[][] {
  return [
    [...USER_SHEET_HEADERS],
    ...users.map((u) => [
      u.username,
      u.password || '',
      u.role,
      u.name,
      u.status,
      u.phone || '',
    ]),
  ];
}

type BackorderColumnKey =
  | 'id'
  | 'date'
  | 'poNumber'
  | 'customerId'
  | 'customerName'
  | 'customerAddress'
  | 'customerShipping'
  | 'grandTotal'
  | 'items'
  | 'note'
  | 'status'
  | 'updatedBy'
  | 'updatedAt'
  | 'customerBranch'
  | 'ownerUsername';

const BACKORDER_HEADER_ALIASES: Record<BackorderColumnKey, readonly string[]> = {
  id: ['id', 'backorderid', 'รหัสอ้างอิง', 'รหัสรายการ', 'เลขที่อ้างอิง'],
  date: ['date', 'deliverydate', 'วันที่', 'วันที่ส่ง', 'กำหนดส่ง'],
  poNumber: ['ponumber', 'po', 'เลขที่ po', 'เลขที่po', 'po no'],
  customerId: ['customerid', 'customercode', 'รหัสลูกค้า'],
  customerName: ['customername', 'ชื่อลูกค้า', 'ร้านค้า', 'ชื่อร้าน'],
  customerAddress: ['customeraddress', 'address', 'ที่อยู่'],
  customerShipping: ['customershipping', 'shipping', 'การขนส่ง', 'ขนส่ง'],
  grandTotal: ['grandtotal', 'total', 'ยอดรวม', 'รวมเป็นเงิน'],
  items: [
    'items',
    'ข้อมูลสินค้า(json)',
    'ข้อมูลสินค้า',
    'รายการสินค้า',
    'รายการสินค้า(json)',
    'รายการ',
    'สินค้า',
    'itemsjson',
    'รายการสินค้าที่ค้างส่ง',
    'รายการค้างส่ง',
  ],
  note: ['note', 'หมายเหตุ'],
  status: ['status', 'สถานะ'],
  updatedBy: ['updatedby', 'ผู้บันทึก'],
  updatedAt: ['updatedat', 'อัปเดตล่าสุด'],
  customerBranch: ['สาขา', 'สาขาลูกค้า', 'ชื่อสาขา', 'branch', 'customerbranch', 'branchname'],
  ownerUsername: [
    'เจ้าของข้อมูล (Username)',
    'เจ้าของข้อมูล',
    'ownerusername',
    'owner_username',
    'owner',
  ],
};

const BACKORDER_COLUMN_ORDER: readonly BackorderColumnKey[] = [
  'id',
  'date',
  'poNumber',
  'customerId',
  'customerName',
  'customerAddress',
  'customerShipping',
  'grandTotal',
  'items',
  'note',
  'status',
  'updatedBy',
  'updatedAt',
  'customerBranch',
  'ownerUsername',
];

function normalizeBackorderItemsFromSheet(
  rawItems: unknown,
  rowIndex: number,
  fallbackDate: string
): BackorderItem[] {
  const baseItems = normalizeQuotationItemsFromSheet(rawItems, rowIndex);
  if (!Array.isArray(rawItems)) return [];
  const rawArr = rawItems.filter((it): it is Record<string, unknown> =>
    Boolean(it && typeof it === 'object')
  );
  return baseItems.map((it, idx) => {
    const rawDelivery = String(rawArr[idx]?.deliveryDate ?? '').trim();
    return {
      ...it,
      deliveryDate: toIsoDateInputValue(rawDelivery) || rawDelivery || fallbackDate,
    };
  });
}

export function rowsToBackorders(
  rows: string[][],
  nowIso: string = new Date().toISOString()
): BackorderRecord[] {
  if (!rows || rows.length === 0) return [];
  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    BACKORDER_HEADER_ALIASES,
    BACKORDER_COLUMN_ORDER
  );
  const startIdx = isHeader ? 1 : 0;

  const out: BackorderRecord[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = (key: BackorderColumnKey) => {
      const col = indices[key];
      return col >= 0 ? String(r[col] ?? '').trim() : '';
    };
    const rawId = get('id');
    const rawCustomerName = get('customerName');
    const rawCustomerId = get('customerId');
    const rawPo = get('poNumber');
    if (!rawId && !rawCustomerName && !rawPo) continue;

    const rawDate = get('date');
    const date = toIsoDateInputValue(rawDate) || rawDate;

    let items: BackorderItem[] = [];
    const rawItemsText = get('items');
    if (rawItemsText) {
      try {
        const parsed = JSON.parse(rawItemsText);
        items = normalizeBackorderItemsFromSheet(parsed, i + 1, date);
      } catch {
        const fallbackName = rawItemsText.trim();
        items = fallbackName
          ? [
              {
                id: `bo-plain-${i + 1}`,
                productId: `prod-bo-${i + 1}`,
                code: '-',
                name: fallbackName,
                pkg: '-',
                unit: 'รายการ',
                basePrice: 0,
                customPrice: 0,
                qty: 1,
                customDiscount: '0%',
                itemDiscVal: 0,
                statusMode: 'normal',
                includeCash: false,
                cashPercent: '3%',
                note: '-',
                deliveryDate: date,
              },
            ]
          : [];
      }
    }

    const rawTotal = get('grandTotal');
    const parsedTotal = parseFloat(
      rawTotal.replace(/,/g, '').replace(/[฿บาทTHB\s]/gi, '')
    );
    const grandTotalNum =
      rawTotal && Number.isFinite(parsedTotal)
        ? Math.round(parsedTotal * 100) / 100
        : items.length > 0
          ? computeBackorderGrandTotal(items)
          : 0;

    const rawCustomerBranch = get('customerBranch');
    const rawOwnerUsername = get('ownerUsername');
    out.push({
      id: rawId || `BO-ROW-${i + 1}`,
      date,
      poNumber: rawPo,
      customerId: rawCustomerId,
      customerName: rawCustomerName || rawCustomerId || '-',
      ...(rawCustomerBranch ? { customerBranch: rawCustomerBranch } : {}),
      customerAddress: get('customerAddress'),
      customerShipping: get('customerShipping'),
      grandTotal: grandTotalNum,
      items,
      note: get('note'),
      status: get('status') || 'ค้างส่ง',
      ...(rawOwnerUsername ? { ownerUsername: rawOwnerUsername } : {}),
      updatedBy: get('updatedBy') || undefined,
      updatedAt: get('updatedAt') || nowIso,
    });
  }
  return out;
}

export function backordersToRows(
  backorders: BackorderRecord[]
): (string | number)[][] {
  return [
    [...BACKORDER_SHEET_HEADERS],
    ...backorders.map((b) => [
      b.id,
      b.date,
      b.poNumber || '',
      b.customerId || '',
      b.customerName || '',
      b.customerAddress || '',
      b.customerShipping || '',
      b.grandTotal ?? 0,
      JSON.stringify(b.items || []),
      b.note || '',
      b.status || 'ค้างส่ง',
      b.updatedBy || '',
      b.updatedAt || '',
      b.customerBranch || '',
      b.ownerUsername || '',
    ]),
  ];
}

export function backorderImagesToRows(
  backorders: BackorderRecord[]
): string[][] {
  const rows: string[][] = [[...BACKORDER_IMAGE_SHEET_HEADERS]];
  for (const record of backorders) {
    const id = String(record.id || '').trim();
    if (!id) continue;
    const images = sanitizeBackorderImages(record.images);
    if (images.length === 0) continue;
    const updatedAt = record.updatedAt || '';
    for (let imgIdx = 0; imgIdx < images.length; imgIdx++) {
      const dataUrl = images[imgIdx];
      let chunkIdx = 0;
      for (let offset = 0; offset < dataUrl.length; offset += SHEETS_IMAGE_CHUNK_SIZE) {
        const chunk = dataUrl.slice(offset, offset + SHEETS_IMAGE_CHUNK_SIZE);
        rows.push([id, String(imgIdx), String(chunkIdx), chunk, updatedAt]);
        chunkIdx += 1;
      }
    }
  }
  return rows;
}

export function mergeBackorderImageRowsIntoRecords(
  backorders: BackorderRecord[],
  imageRows: string[][]
): BackorderRecord[] {
  if (!Array.isArray(imageRows) || imageRows.length === 0) {
    return backorders.map((record) => {
      const { images: _ignored, ...rest } = record;
      return rest;
    });
  }

  const firstCell = String(imageRows[0]?.[0] ?? '').trim().toLowerCase();
  const hasHeader =
    firstCell === BACKORDER_IMAGE_SHEET_HEADERS[0].toLowerCase() ||
    firstCell.includes('รหัส') ||
    firstCell.includes('backorder') ||
    firstCell === 'id';
  const startIdx = hasHeader ? 1 : 0;

  const grouped = new Map<
    string,
    Map<number, Array<{ chunkIdx: number; data: string }>>
  >();

  for (let i = startIdx; i < imageRows.length; i++) {
    const row = imageRows[i];
    if (!row) continue;
    const backorderId = String(row[0] ?? '').trim();
    if (!backorderId) continue;
    const imgIdx = Number.parseInt(String(row[1] ?? '0'), 10);
    const chunkIdx = Number.parseInt(String(row[2] ?? '0'), 10);
    const chunkData = String(row[3] ?? '');
    if (!chunkData) continue;

    const safeImgIdx = Number.isFinite(imgIdx) && imgIdx >= 0 ? imgIdx : 0;
    const safeChunkIdx = Number.isFinite(chunkIdx) && chunkIdx >= 0 ? chunkIdx : 0;

    let imagesMap = grouped.get(backorderId);
    if (!imagesMap) {
      imagesMap = new Map();
      grouped.set(backorderId, imagesMap);
    }
    let chunks = imagesMap.get(safeImgIdx);
    if (!chunks) {
      chunks = [];
      imagesMap.set(safeImgIdx, chunks);
    }
    chunks.push({ chunkIdx: safeChunkIdx, data: chunkData });
  }

  return backorders.map((record) => {
    const imagesMap = grouped.get(record.id);
    if (!imagesMap || imagesMap.size === 0) {
      const { images: _ignored, ...rest } = record;
      return rest;
    }

    const assembled: string[] = [];
    const sortedImgIndices = Array.from(imagesMap.keys()).sort((a, b) => a - b);
    for (const imgIdx of sortedImgIndices) {
      const chunks = imagesMap.get(imgIdx) || [];
      chunks.sort((a, b) => a.chunkIdx - b.chunkIdx);
      const joined = chunks.map((c) => c.data).join('');
      if (joined) assembled.push(joined);
    }

    const sanitized = sanitizeBackorderImages(assembled);
    if (sanitized.length === 0) {
      const { images: _ignored, ...rest } = record;
      return rest;
    }
    return { ...record, images: sanitized };
  });
}

export const CATEGORY_RULES_SHEET_HEADERS = [
  'ประเภทสินค้าหลัก',
  'คำอธิบาย',
  'คำนำหน้ารหัส',
  'คีย์เวิร์ด',
  'รหัสหมวด',
] as const;

type CategoryRuleColumnKey =
  | 'name'
  | 'description'
  | 'prefix'
  | 'keywords'
  | 'code';

const CATEGORY_RULE_HEADER_ALIASES: Record<CategoryRuleColumnKey, readonly string[]> = {
  name: [
    'ประเภทสินค้าหลัก',
    'product type',
    'producttype',
    'ประเภทสินค้า',
    'ชื่อหมวดหมู่',
    'หมวดหมู่หลัก',
    'หมวดหมู่สินค้า',
    'category',
    'main category',
    'category name',
    'ชื่อประเภท',
  ],
  description: [
    'คำอธิบาย',
    'รายละเอียด',
    'description',
    'detail',
    'details',
    'รายละเอียดประเภท',
  ],
  prefix: [
    'คำนำหน้ารหัส',
    'รหัสขึ้นต้น',
    'prefix',
    'prefixes',
    'prefix code',
    'รหัส',
  ],
  keywords: [
    'คีย์เวิร์ด',
    'คำค้นหา',
    'keywords',
    'keyword',
    'คำสำคัญ',
    'tags',
  ],
  code: [
    'รหัสหมวด',
    'category code',
    'code',
    'รหัสประเภท',
  ],
};

const CATEGORY_RULE_COLUMN_ORDER: readonly CategoryRuleColumnKey[] = [
  'name',
  'description',
  'prefix',
  'keywords',
  'code',
];

export function rowsToCategoryRules(rows: string[][]): CategoryRuleItem[] {
  if (!rows || rows.length === 0) return [];
  const { isHeader, indices } = resolveHeaderColumnMap(
    rows[0],
    CATEGORY_RULE_HEADER_ALIASES,
    CATEGORY_RULE_COLUMN_ORDER
  );
  const startIdx = isHeader ? 1 : 0;
  const out: CategoryRuleItem[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = (key: CategoryRuleColumnKey) => {
      const col = indices[key];
      return col >= 0 ? String(r[col] ?? '').trim() : '';
    };

    const name = get('name');
    if (!name) continue;

    out.push({
      id: `cat-rule-${i + 1}`,
      name,
      description: get('description') || undefined,
      prefix: get('prefix') || undefined,
      keywords: get('keywords') || undefined,
      code: get('code') || undefined,
      sortOrder: out.length + 1,
    });
  }

  return out;
}

export function categoryRulesToRows(rules: CategoryRuleItem[]): string[][] {
  return [
    [...CATEGORY_RULES_SHEET_HEADERS],
    ...rules.map((rule) => [
      rule.name,
      rule.description || '',
      rule.prefix || '',
      rule.keywords || '',
      rule.code || '',
    ]),
  ];
}




