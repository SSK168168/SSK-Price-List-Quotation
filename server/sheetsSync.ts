import crypto from 'node:crypto';
import {
  BACKORDER_IMAGE_SHEET_HEADERS,
  BACKORDER_SHEET_HEADERS,
  CATEGORY_RULES_SHEET_HEADERS,
  CUSTOMER_SHEET_HEADERS,
  DEFAULT_TAB_MAPPING,
  PRODUCT_SHEET_HEADERS,
  QUOTATION_SHEET_HEADERS,
  USER_SHEET_HEADERS,
  backorderImagesToRows,
  backordersToRows,
  categoryRulesToRows,
  customersToRows,
  extractSpreadsheetId,
  mergeBackorderImageRowsIntoRecords,
  productsToRows,
  quotationsToRows,
  resolveTabMapping,
  rowsToBackorders,
  rowsToCategoryRules,
  rowsToCustomers,
  rowsToProducts,
  rowsToQuotations,
  rowsToUsers,
  usersToRows,
} from '../src/shared/sheetsSchema.ts';
import type {
  BackorderRecord,
  CategoryRuleItem,
  Customer,
  Product,
  QuotationRecord,
  SheetsSyncConfig,
  SheetsTabMapping,
  UserAccount,
} from '../src/shared/types.ts';


export class SheetsApiError extends Error {
  status: number;
  needsGoogleAuth: boolean;

  constructor(message: string, status = 500, needsGoogleAuth = false) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.needsGoogleAuth = needsGoogleAuth;
  }
}

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const CHUNK_ROWS = 4000;

// In-memory hash cache scoped by spreadsheetId + user visibility + tab mapping to avoid redundant writes & false diffs
const lastSyncedHashes = new Map<string, string>();

function getSyncHashKey(config: SheetsSyncConfig, includeUsersData: boolean): string {
  return `${config.spreadsheetId}:${includeUsersData ? 'all' : 'nouser'}:${JSON.stringify(config.tabMapping)}`;
}

function quoteTabRange(tabName: string, cellRange?: string): string {
  const escaped = `'${tabName.replace(/'/g, "''")}'`;
  return cellRange ? `${escaped}!${cellRange}` : escaped;
}

function columnIndexToLetter(colCount: number): string {
  let n = colCount;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

function computeMatrixHash(matrices: Record<string, (string | number)[][]>): string {
  const hash = crypto.createHash('sha256');
  for (const key of Object.keys(matrices).sort()) {
    hash.update(key);
    hash.update(
      JSON.stringify(
        matrices[key].map((row) => row.map((cell) => String(cell ?? '').trim()))
      )
    );
  }
  return hash.digest('hex');
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string>) || {}),
    },
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: { message: text } };
  }

  if (!res.ok) {
    const apiMessage =
      data?.error?.message || `Google Sheets API error (${res.status})`;
    if (res.status === 401) {
      throw new SheetsApiError(
        'สิทธิ์การเชื่อมต่อ Google หมดอายุ กรุณากด Sign in with Google ใหม่อีกครั้ง',
        401,
        true
      );
    }
    if (res.status === 403) {
      throw new SheetsApiError(
        `ไม่มีสิทธิ์เข้าถึง Google Sheet นี้ (${apiMessage})`,
        403,
        false
      );
    }
    if (res.status === 404) {
      throw new SheetsApiError(
        'ไม่พบ Google Sheet ตามรหัสหรือลิงก์ที่ระบุ กรุณาตรวจสอบอีกครั้ง',
        404,
        false
      );
    }
    throw new SheetsApiError(apiMessage, res.status, false);
  }

  return data as T;
}

export function validateSpreadsheetIdOrThrow(input: string): string {
  const id = extractSpreadsheetId(input);
  if (!id) {
    throw new SheetsApiError(
      'รูปแบบลิงก์หรือรหัส Google Sheet ไม่ถูกต้อง กรุณาวางลิงก์จาก Google Sheets เช่น https://docs.google.com/spreadsheets/d/...',
      400
    );
  }
  return id;
}

export async function inspectSpreadsheet(
  spreadsheetInput: string,
  accessToken: string
): Promise<{
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  availableTabs: string[];
  suggestedMapping: SheetsTabMapping;
}> {
  const spreadsheetId = validateSpreadsheetIdOrThrow(spreadsheetInput);
  const url = `${SHEETS_API_BASE}/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets(properties(sheetId,title))`;

  const meta = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(url, accessToken);

  const availableTabs = (meta.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  return {
    spreadsheetId: meta.spreadsheetId || spreadsheetId,
    spreadsheetTitle: meta.properties?.title || 'Google Spreadsheet',
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    availableTabs,
    suggestedMapping: resolveTabMapping(availableTabs),
  };
}

async function writeTabValuesInChunks(
  spreadsheetId: string,
  tabName: string,
  rows: (string | number)[][],
  accessToken: string
): Promise<void> {
  // 1. Clear entire sheet tab first so deleted/shrunk rows are removed cleanly
  const clearRange = encodeURIComponent(quoteTabRange(tabName));
  await sheetsFetch(
    `${SHEETS_API_BASE}/${spreadsheetId}/values/${clearRange}:clear`,
    accessToken,
    { method: 'POST', body: '{}' }
  );

  if (rows.length === 0) return;
  const maxCols = Math.max(...rows.map((r) => r.length), 1);
  const endCol = columnIndexToLetter(maxCols);

  for (let start = 0; start < rows.length; start += CHUNK_ROWS) {
    const chunk = rows.slice(start, start + CHUNK_ROWS);
    const startRowNum = start + 1;
    const endRowNum = start + chunk.length;
    const rangeStr = quoteTabRange(tabName, `A${startRowNum}:${endCol}${endRowNum}`);
    const encodedRange = encodeURIComponent(rangeStr);

    await sheetsFetch(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${encodedRange}?valueInputOption=RAW`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({
          range: rangeStr,
          majorDimension: 'ROWS',
          values: chunk,
        }),
      }
    );
  }
}

export async function ensureMissingTabsOnSheet(
  spreadsheetId: string,
  availableTabs: string[],
  tabMapping: SheetsTabMapping,
  accessToken: string
): Promise<string[]> {
  const desiredTabs = [
    { title: tabMapping.products, headers: [...PRODUCT_SHEET_HEADERS] },
    { title: tabMapping.quotations, headers: [...QUOTATION_SHEET_HEADERS] },
    { title: tabMapping.customers, headers: [...CUSTOMER_SHEET_HEADERS] },
    {
      title: tabMapping.backorders || DEFAULT_TAB_MAPPING.backorders || 'รายการค้างส่ง',
      headers: [...BACKORDER_SHEET_HEADERS],
    },
    {
      title: tabMapping.backorderImages || DEFAULT_TAB_MAPPING.backorderImages || 'รูปภาพค้างส่ง',
      headers: [...BACKORDER_IMAGE_SHEET_HEADERS],
    },
    { title: tabMapping.users, headers: [...USER_SHEET_HEADERS] },
  ];

  const missing = desiredTabs.filter((t) => !availableTabs.includes(t.title));
  if (missing.length > 0) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((m) => ({
            addSheet: {
              properties: {
                title: m.title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );

    for (const m of missing) {
      await writeTabValuesInChunks(spreadsheetId, m.title, [m.headers], accessToken);
    }
  }

  // Ensure existing tabs also have header rows populated if empty (e.g. pre-created blackorders tab)
  const presentTabs = desiredTabs.filter((t) => availableTabs.includes(t.title) || missing.some(m => m.title === t.title));
  if (presentTabs.length > 0) {
    try {
      const rangesParam = presentTabs.map(t => `ranges=${encodeURIComponent(quoteTabRange(t.title, 'A1:Z1'))}`).join('&');
      const batchRes = await sheetsFetch<{
        valueRanges?: Array<{ values?: string[][] }>;
      }>(`${SHEETS_API_BASE}/${spreadsheetId}/values:batchGet?${rangesParam}`, accessToken);

      for (let i = 0; i < presentTabs.length; i++) {
        const t = presentTabs[i];
        const rowValues = batchRes.valueRanges?.[i]?.values?.[0] || [];
        const hasHeader = rowValues.some(v => String(v || '').trim() !== '');
        if (!hasHeader) {
          await writeTabValuesInChunks(spreadsheetId, t.title, [t.headers], accessToken);
        }
      }
    } catch {
      // ignore check errors
    }
  }

  return Array.from(new Set([...availableTabs, ...missing.map((m) => m.title)]));
}

export async function createNewSpreadsheetWithData(
  title: string,
  accessToken: string,
  data: {
    products: Product[];
    customers: Customer[];
    quotations: QuotationRecord[];
    backorders?: BackorderRecord[];
    users: UserAccount[];
  },
  includeUsersData: boolean
): Promise<{
  config: SheetsSyncConfig;
  summary: string;
}> {
  const cleanTitle =
    String(title || '').trim() || 'SSK Price List & Quotation Database';
  const backordersTab = DEFAULT_TAB_MAPPING.backorders || 'รายการค้างส่ง';
  const backorderImagesTab = DEFAULT_TAB_MAPPING.backorderImages || 'รูปภาพค้างส่ง';

  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: cleanTitle, locale: 'th_TH' },
      sheets: [
        {
          properties: {
            title: DEFAULT_TAB_MAPPING.products,
            gridProperties: {
              frozenRowCount: 1,
              rowCount: Math.max(data.products.length + 100, 1000),
              columnCount: 9,
            },
          },
        },
        {
          properties: {
            title: DEFAULT_TAB_MAPPING.quotations,
            gridProperties: { frozenRowCount: 1, columnCount: QUOTATION_SHEET_HEADERS.length },
          },
        },
        {
          properties: {
            title: DEFAULT_TAB_MAPPING.customers,
            gridProperties: { frozenRowCount: 1, columnCount: CUSTOMER_SHEET_HEADERS.length },
          },
        },
        {
          properties: {
            title: backordersTab,
            gridProperties: { frozenRowCount: 1, columnCount: BACKORDER_SHEET_HEADERS.length },
          },
        },
        {
          properties: {
            title: backorderImagesTab,
            gridProperties: { frozenRowCount: 1, columnCount: 6 },
          },
        },
        {
          properties: {
            title: DEFAULT_TAB_MAPPING.users,
            gridProperties: { frozenRowCount: 1, columnCount: 6 },
          },
        },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const availableTabs = (created.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  const productRows = productsToRows(data.products);
  const quotationRows = quotationsToRows(data.quotations);
  const customerRows = customersToRows(data.customers);
  const backorderRows = backordersToRows(data.backorders || []);
  const backorderImageRows = backorderImagesToRows(data.backorders || []);
  const userRows = includeUsersData
    ? usersToRows(data.users)
    : [[...USER_SHEET_HEADERS]];

  await writeTabValuesInChunks(
    spreadsheetId,
    DEFAULT_TAB_MAPPING.products,
    productRows,
    accessToken
  );
  await writeTabValuesInChunks(
    spreadsheetId,
    DEFAULT_TAB_MAPPING.quotations,
    quotationRows,
    accessToken
  );
  await writeTabValuesInChunks(
    spreadsheetId,
    DEFAULT_TAB_MAPPING.customers,
    customerRows,
    accessToken
  );
  await writeTabValuesInChunks(
    spreadsheetId,
    backordersTab,
    backorderRows,
    accessToken
  );
  await writeTabValuesInChunks(
    spreadsheetId,
    backorderImagesTab,
    backorderImageRows,
    accessToken
  );
  await writeTabValuesInChunks(
    spreadsheetId,
    DEFAULT_TAB_MAPPING.users,
    userRows,
    accessToken
  );

  const hashes: Record<string, (string | number)[][]> = {
    products: productRows,
    quotations: quotationRows,
    customers: customerRows,
    backorders: backorderRows,
    backorderImages: backorderImageRows,
  };
  if (includeUsersData) hashes.users = userRows;

  const now = new Date().toISOString();
  const summary = `สร้างสเปรดชีตและส่งข้อมูลสินค้า ${data.products.length.toLocaleString('en-US')} รายการ, ลูกค้า ${data.customers.length} รายการ, ใบเสนอราคา ${data.quotations.length} ใบ, ค้างส่ง ${(data.backorders || []).length} รายการ`;

  const config: SheetsSyncConfig = {
    spreadsheetId,
    spreadsheetTitle: created.properties?.title || cleanTitle,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    tabMapping: { ...DEFAULT_TAB_MAPPING },
    availableTabs,
    autoSyncEnabled: true,
    lastSyncedAt: now,
    lastSyncDirection: 'init',
    lastSyncSummary: summary,
    lastError: null,
  };

  lastSyncedHashes.set(getSyncHashKey(config, includeUsersData), computeMatrixHash(hashes));

  return { config, summary };
}

export type SyncTargetKey =
  | 'products'
  | 'quotations'
  | 'customers'
  | 'backorders'
  | 'backorderImages'
  | 'categoryRules'
  | 'users';


export async function pushDataToSpreadsheet(
  config: SheetsSyncConfig,
  accessToken: string,
  data: {
    products: Product[];
    customers: Customer[];
    quotations: QuotationRecord[];
    backorders?: BackorderRecord[];
    users: UserAccount[];
  },
  targets: SyncTargetKey[],
  includeUsersData: boolean
): Promise<{
  availableTabs: string[];
  tabMapping: SheetsTabMapping;
  summary: string;
  syncedAt: string;
}> {
  const inspected = await inspectSpreadsheet(config.spreadsheetId, accessToken);
  const mapping = resolveTabMapping(inspected.availableTabs, config.tabMapping);
  const updatedTabs = await ensureMissingTabsOnSheet(
    config.spreadsheetId,
    inspected.availableTabs,
    mapping,
    accessToken
  );
  const effectiveConfig: SheetsSyncConfig = { ...config, tabMapping: mapping };

  const parts: string[] = [];

  if (targets.includes('products')) {
    const rows = productsToRows(data.products);
    await writeTabValuesInChunks(
      config.spreadsheetId,
      mapping.products,
      rows,
      accessToken
    );
    parts.push(`สินค้า ${data.products.length.toLocaleString('en-US')} รายการ`);
  }

  if (targets.includes('customers')) {
    const rows = customersToRows(data.customers);
    await writeTabValuesInChunks(
      config.spreadsheetId,
      mapping.customers,
      rows,
      accessToken
    );
    parts.push(`ลูกค้า ${data.customers.length} รายการ`);
  }

  if (targets.includes('quotations')) {
    const rows = quotationsToRows(data.quotations);
    await writeTabValuesInChunks(
      config.spreadsheetId,
      mapping.quotations,
      rows,
      accessToken
    );
    parts.push(`ใบเสนอราคา ${data.quotations.length} ใบ`);
  }

  const backordersTab = mapping.backorders || DEFAULT_TAB_MAPPING.backorders || 'รายการค้างส่ง';
  const backorderImagesTab =
    mapping.backorderImages || DEFAULT_TAB_MAPPING.backorderImages || 'รูปภาพค้างส่ง';
  if (targets.includes('backorders') || targets.includes('backorderImages')) {
    const list = data.backorders || [];
    if (targets.includes('backorders')) {
      const rows = backordersToRows(list);
      await writeTabValuesInChunks(
        config.spreadsheetId,
        backordersTab,
        rows,
        accessToken
      );
      parts.push(`รายการค้างส่ง ${list.length} รายการ`);
    }
    const imageRows = backorderImagesToRows(list);
    await writeTabValuesInChunks(
      config.spreadsheetId,
      backorderImagesTab,
      imageRows,
      accessToken
    );
    const totalImages = Math.max(0, imageRows.length - 1);
    if (targets.includes('backorderImages') && !targets.includes('backorders')) {
      parts.push(`รูปภาพค้างส่ง ${totalImages} ชิ้นส่วน`);
    }
  }

  if (targets.includes('users') && includeUsersData) {
    const rows = usersToRows(data.users);
    await writeTabValuesInChunks(
      config.spreadsheetId,
      mapping.users,
      rows,
      accessToken
    );
    parts.push(`ผู้ใช้งาน ${data.users.length} บัญชี`);
  }

  // Update hash snapshot using full state so subsequent 12s poll matches cleanly
  const matrices: Record<string, (string | number)[][]> = {
    products: productsToRows(data.products),
    customers: customersToRows(data.customers),
    quotations: quotationsToRows(data.quotations),
    backorders: backordersToRows(data.backorders || []),
    backorderImages: backorderImagesToRows(data.backorders || []),
  };
  if (includeUsersData) matrices.users = usersToRows(data.users);
  lastSyncedHashes.set(getSyncHashKey(effectiveConfig, includeUsersData), computeMatrixHash(matrices));

  return {
    availableTabs: updatedTabs,
    tabMapping: mapping,
    summary: `ส่งข้อมูลไป Google Sheets (${parts.join(', ')})`,
    syncedAt: new Date().toISOString(),
  };
}

export async function pullDataFromSpreadsheet(
  config: SheetsSyncConfig,
  accessToken: string,
  currentData: {
    products: Product[];
    customers: Customer[];
    quotations: QuotationRecord[];
    backorders?: BackorderRecord[];
    categoryRules?: CategoryRuleItem[];
    users: UserAccount[];
  },
  includeUsersData: boolean,
  forceApply = false
): Promise<{
  changed: boolean;
  availableTabs: string[];
  tabMapping: SheetsTabMapping;
  products?: Product[];
  customers?: Customer[];
  quotations?: QuotationRecord[];
  backorders?: BackorderRecord[];
  categoryRules?: CategoryRuleItem[];
  users?: UserAccount[];
  summary: string;
  syncedAt: string;
}> {
  const inspected = await inspectSpreadsheet(config.spreadsheetId, accessToken);
  const availableTabs = inspected.availableTabs;
  const mapping = resolveTabMapping(availableTabs, config.tabMapping);
  const effectiveConfig: SheetsSyncConfig = { ...config, tabMapping: mapping };
  const backordersTab = mapping.backorders || DEFAULT_TAB_MAPPING.backorders || 'รายการค้างส่ง';
  const backorderImagesTab =
    mapping.backorderImages || DEFAULT_TAB_MAPPING.backorderImages || 'รูปภาพค้างส่ง';
  const categoryRulesTab = mapping.categoryRules || DEFAULT_TAB_MAPPING.categoryRules || 'Category_Rules';

  const rangesToFetch: Array<{ key: SyncTargetKey; tab: string }> = [];
  if (availableTabs.includes(mapping.products)) {
    rangesToFetch.push({ key: 'products', tab: mapping.products });
  }
  if (availableTabs.includes(mapping.customers)) {
    rangesToFetch.push({ key: 'customers', tab: mapping.customers });
  }
  if (availableTabs.includes(mapping.quotations)) {
    rangesToFetch.push({ key: 'quotations', tab: mapping.quotations });
  }
  if (availableTabs.includes(backordersTab)) {
    rangesToFetch.push({ key: 'backorders', tab: backordersTab });
  }
  if (availableTabs.includes(backorderImagesTab)) {
    rangesToFetch.push({ key: 'backorderImages', tab: backorderImagesTab });
  }
  if (availableTabs.includes(categoryRulesTab)) {
    rangesToFetch.push({ key: 'categoryRules', tab: categoryRulesTab });
  }
  if (includeUsersData && availableTabs.includes(mapping.users)) {
    rangesToFetch.push({ key: 'users', tab: mapping.users });
  }


  if (rangesToFetch.length === 0) {
    throw new SheetsApiError(
      `ไม่พบแท็บ "${mapping.products}" ใน Google Sheet กรุณาตรวจสอบชื่อแท็บ`,
      400
    );
  }

  const queryParams = rangesToFetch
    .map((r) => `ranges=${encodeURIComponent(quoteTabRange(r.tab))}`)
    .join('&');

  const batchRes = await sheetsFetch<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(
    `${SHEETS_API_BASE}/${config.spreadsheetId}/values:batchGet?${queryParams}`,
    accessToken
  );

  const rawByKey: Partial<Record<SyncTargetKey, string[][]>> = {};
  rangesToFetch.forEach((item, idx) => {
    rawByKey[item.key] = batchRes.valueRanges?.[idx]?.values || [];
  });

  const nowIso = new Date().toISOString();
  let nextProducts: Product[] | undefined;
  let nextCustomers: Customer[] | undefined;
  let nextQuotations: QuotationRecord[] | undefined;
  let nextBackorders: BackorderRecord[] | undefined;
  let nextUsers: UserAccount[] | undefined;

  const normalizedMatrices: Record<string, (string | number)[][]> = {};
  const summaryParts: string[] = [];

  if (rawByKey.products) {
    const parsed = rowsToProducts(rawByKey.products, currentData.products, nowIso);
    if (parsed.length > 0) {
      nextProducts = parsed;
      normalizedMatrices.products = productsToRows(parsed);
      summaryParts.push(`สินค้า ${parsed.length.toLocaleString('en-US')} รายการ`);
    }
  }

  if (rawByKey.customers) {
    const parsed = rowsToCustomers(rawByKey.customers, currentData.customers, nowIso);
    if (parsed.length > 0 || rawByKey.customers.length > 1 || !currentData.customers || currentData.customers.length === 0) {
      nextCustomers = parsed;
      normalizedMatrices.customers = customersToRows(parsed);
      summaryParts.push(`ลูกค้า ${parsed.length} รายการ`);
    }
  }

  if (rawByKey.quotations) {
    const parsed = rowsToQuotations(rawByKey.quotations, nowIso);
    if (parsed.length > 0 || rawByKey.quotations.length > 1 || !currentData.quotations || currentData.quotations.length === 0) {
      nextQuotations = parsed;
      normalizedMatrices.quotations = quotationsToRows(parsed);
      summaryParts.push(`ใบเสนอราคา ${parsed.length} ใบ`);
    }
  }

  if (rawByKey.backorders) {
    const parsed = rowsToBackorders(rawByKey.backorders, nowIso);
    if (parsed.length > 0 || rawByKey.backorders.length > 1 || !currentData.backorders || currentData.backorders.length === 0) {
      let merged = parsed;
      if (rawByKey.backorderImages) {
        merged = mergeBackorderImageRowsIntoRecords(parsed, rawByKey.backorderImages);
        normalizedMatrices.backorderImages = backorderImagesToRows(merged);
      } else if (Array.isArray(currentData.backorders) && currentData.backorders.length > 0) {
        const existingImagesById = new Map<string, string[]>();
        for (const existing of currentData.backorders) {
          if (existing.images && existing.images.length > 0) {
            existingImagesById.set(existing.id, existing.images);
          }
        }
        merged = parsed.map((record) => {
          const prevImages = existingImagesById.get(record.id);
          return prevImages && prevImages.length > 0
            ? { ...record, images: prevImages }
            : record;
        });
      }
      nextBackorders = merged;
      normalizedMatrices.backorders = backordersToRows(merged);
      summaryParts.push(`รายการค้างส่ง ${merged.length} รายการ`);
    }
  }

  let nextCategoryRules: CategoryRuleItem[] | undefined;
  if (rawByKey.categoryRules) {
    const parsed = rowsToCategoryRules(rawByKey.categoryRules);
    if (parsed.length > 0 || rawByKey.categoryRules.length > 1 || !currentData.categoryRules || currentData.categoryRules.length === 0) {
      nextCategoryRules = parsed;
      normalizedMatrices.categoryRules = categoryRulesToRows(parsed);
      summaryParts.push(`ประเภทสินค้าหลัก ${parsed.length} ประเภท`);
    }
  }

  if (includeUsersData && rawByKey.users) {
    const parsed = rowsToUsers(rawByKey.users, currentData.users, nowIso);
    if (parsed.length > 0) {
      nextUsers = parsed;
      normalizedMatrices.users = usersToRows(parsed);
      summaryParts.push(`ผู้ใช้งาน ${parsed.length} บัญชี`);
    }
  }


  const nextHash = computeMatrixHash(normalizedMatrices);
  const hashKey = getSyncHashKey(effectiveConfig, includeUsersData);
  const prevHash = lastSyncedHashes.get(hashKey);

  if (!forceApply && prevHash && prevHash === nextHash) {
    return {
      changed: false,
      availableTabs,
      tabMapping: mapping,
      summary: 'ข้อมูลตรงกับ Google Sheets ล่าสุดแล้ว',
      syncedAt: nowIso,
    };
  }

  lastSyncedHashes.set(hashKey, nextHash);

  const summary =
    summaryParts.length > 0
      ? `ดึงข้อมูลจาก Google Sheets (${summaryParts.join(', ')})`
      : 'ดึงข้อมูลจาก Google Sheets สำเร็จ';

  return {
    changed: true,
    availableTabs,
    tabMapping: mapping,
    products: nextProducts,
    customers: nextCustomers,
    quotations: nextQuotations,
    backorders: nextBackorders,
    categoryRules: nextCategoryRules,
    users: nextUsers,
    summary,
    syncedAt: nowIso,
  };
}
