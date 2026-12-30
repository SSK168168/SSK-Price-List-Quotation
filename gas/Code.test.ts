import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

interface MockDataValidationRule {
  criteriaType: string;
  allowedValues: string[];
  getCriteriaType: () => string;
  getCriteriaValues: () => unknown[];
}

function makeListValidationRule(allowedValues: string[]): MockDataValidationRule {
  return {
    criteriaType: 'VALUE_IN_LIST',
    allowedValues: [...allowedValues],
    getCriteriaType: () => 'VALUE_IN_LIST',
    getCriteriaValues: () => [[...allowedValues], true],
  };
}

function colNumberToLetter(col: number): string {
  let n = col;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

interface MockSheetData {
  name: string;
  rows: unknown[][];
  validations: Map<string, MockDataValidationRule>;
}

function createMockGasEnvironment(
  initialTabs: Record<string, unknown[][]>,
  options?: { omitIndexHtml?: boolean }
) {
  const sheets = new Map<string, MockSheetData>();
  for (const [name, rows] of Object.entries(initialTabs)) {
    sheets.set(name, {
      name,
      rows: rows.map((r) => [...r]),
      validations: new Map<string, MockDataValidationRule>(),
    });
  }

  const makeSheetApi = (data: MockSheetData) => ({
    getName: () => data.name,
    setName: (n: string) => {
      sheets.delete(data.name);
      data.name = n;
      sheets.set(n, data);
    },
    getLastRow: () => data.rows.length,
    getLastColumn: () =>
      data.rows.reduce((max, r) => Math.max(max, r.length), 0),
    clearContents: () => {
      data.rows = [];
    },
    appendRow: (row: unknown[]) => {
      data.rows.push([...row]);
    },
    insertRowBefore: (rowNum: number) => {
      if (rowNum >= 1 && rowNum <= data.rows.length + 1) {
        data.rows.splice(rowNum - 1, 0, []);
      }
    },
    deleteRow: (rowNum: number) => {
      if (rowNum >= 1 && rowNum <= data.rows.length) {
        data.rows.splice(rowNum - 1, 1);
      }
    },
    getRange: (row: number, col: number, numRows: number, numCols: number) => ({
      getDisplayValues: () => {
        const out: string[][] = [];
        for (let r = row - 1; r < row - 1 + numRows; r++) {
          const src = data.rows[r] || [];
          const line: string[] = [];
          for (let c = col - 1; c < col - 1 + numCols; c++) {
            line.push(src[c] === undefined || src[c] === null ? '' : String(src[c]));
          }
          out.push(line);
        }
        return out;
      },
      getValues: () => {
        const out: unknown[][] = [];
        for (let r = row - 1; r < row - 1 + numRows; r++) {
          const src = data.rows[r] || [];
          const line: unknown[] = [];
          for (let c = col - 1; c < col - 1 + numCols; c++) {
            line.push(src[c] === undefined ? '' : src[c]);
          }
          out.push(line);
        }
        return out;
      },
      getDataValidations: () => {
        const out: Array<Array<MockDataValidationRule | null>> = [];
        for (let r = row; r < row + numRows; r++) {
          const line: Array<MockDataValidationRule | null> = [];
          for (let c = col; c < col + numCols; c++) {
            line.push(data.validations.get(`${r}:${c}`) || null);
          }
          out.push(line);
        }
        return out;
      },
      clearDataValidations: () => {
        for (let r = row; r < row + numRows; r++) {
          for (let c = col; c < col + numCols; c++) {
            data.validations.delete(`${r}:${c}`);
          }
        }
      },
      setValues: (vals: unknown[][]) => {
        for (let r = 0; r < vals.length; r++) {
          const rowNum1 = row + r;
          const targetRow = rowNum1 - 1;
          for (let c = 0; c < vals[r].length; c++) {
            const colNum1 = col + c;
            const rule = data.validations.get(`${rowNum1}:${colNum1}`);
            const cellVal = vals[r][c];
            const strVal = cellVal === undefined || cellVal === null ? '' : String(cellVal);
            if (rule && rule.criteriaType === 'VALUE_IN_LIST' && strVal !== '') {
              if (!rule.allowedValues.includes(strVal)) {
                throw new Error(
                  `The data you entered in cell ${colNumberToLetter(colNum1)}${rowNum1} violates the data validation rules set on this cell. Please enter one of the following values: ${rule.allowedValues.join(', ')}.`
                );
              }
            }
          }
        }
        for (let r = 0; r < vals.length; r++) {
          const targetRow = row - 1 + r;
          while (data.rows.length <= targetRow) data.rows.push([]);
          for (let c = 0; c < vals[r].length; c++) {
            data.rows[targetRow][col - 1 + c] = vals[r][c];
          }
        }
      },
    }),
  });

  const ssObj = {
    getId: () => 'mock-sheet-id-123456789012345',
    getName: () => 'SSK Mock Sheet',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/mock-sheet-id-123456789012345/edit',
    getSheets: () => Array.from(sheets.values()).map(makeSheetApi),
    getSheetByName: (n: string) => {
      const found = sheets.get(n);
      return found ? makeSheetApi(found) : null;
    },
    insertSheet: (n: string) => {
      const created: MockSheetData = {
        name: n,
        rows: [],
        validations: new Map<string, MockDataValidationRule>(),
      };
      sheets.set(n, created);
      return makeSheetApi(created);
    },
  };

  const scriptProps = new Map<string, string>();
  const cacheMap = new Map<string, string>();

  const context: Record<string, unknown> = {
    console,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    decodeURIComponent,
    SpreadsheetApp: {
      DataValidationCriteria: {
        VALUE_IN_LIST: 'VALUE_IN_LIST',
      },
      getActiveSpreadsheet: () => ssObj,
      openById: () => ssObj,
      create: (title: string) => {
        ssObj.getName = () => title;
        return ssObj;
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => scriptProps.get(k) ?? null,
        getProperties: () => Object.fromEntries(scriptProps.entries()),
        setProperty: (k: string, v: string) => {
          if (Buffer.byteLength(String(v), 'utf8') > 9000) {
            throw new Error('Argument too large: value');
          }
          scriptProps.set(k, String(v));
        },
        setProperties: (obj: Record<string, string>) => {
          for (const [k, v] of Object.entries(obj)) {
            if (Buffer.byteLength(String(v), 'utf8') > 9000) {
              throw new Error('Argument too large: value');
            }
          }
          for (const [k, v] of Object.entries(obj)) {
            scriptProps.set(k, String(v));
          }
        },
        deleteProperty: (k: string) => scriptProps.delete(k),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cacheMap.get(k) ?? null,
        getAll: (keys: string[]) => {
          const out: Record<string, string> = {};
          for (const k of keys) {
            if (cacheMap.has(k)) {
              out[k] = cacheMap.get(k)!;
            }
          }
          return out;
        },
        putAll: (obj: Record<string, string>) => {
          for (const [k, v] of Object.entries(obj)) cacheMap.set(k, v);
        },
        remove: (k: string) => cacheMap.delete(k),
        removeAll: (keys: string[]) => keys.forEach((k) => cacheMap.delete(k)),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => undefined,
        releaseLock: () => undefined,
      }),
    },
    ScriptApp: (() => {
      const triggers: Array<{ id: number; handler: string; kind: string }> = [];
      let nextId = 1;
      return {
        _triggers: triggers,
        getProjectTriggers: () =>
          triggers.map((t) => ({
            _id: t.id,
            getHandlerFunction: () => t.handler,
          })),
        deleteTrigger: (trig: { _id: number }) => {
          const idx = triggers.findIndex((t) => t.id === trig._id);
          if (idx !== -1) triggers.splice(idx, 1);
        },
        getService: () => ({
          getUrl: () => 'https://script.google.com/macros/s/AKfycbMockDeployment/exec',
        }),
        newTrigger: (handler: string) => ({
          forSpreadsheet: () => ({
            onEdit: () => ({
              create: () => {
                triggers.push({ id: nextId++, handler, kind: 'onEdit' });
              },
            }),
            onChange: () => ({
              create: () => {
                triggers.push({ id: nextId++, handler, kind: 'onChange' });
              },
            }),
          }),
        }),
      };
    })(),
    Session: {
      getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (content: string) => ({
        _content: content,
        _mimeType: '',
        setMimeType(mime: string) {
          this._mimeType = mime;
          return this;
        },
        getContent() {
          return this._content;
        },
        getMimeType() {
          return this._mimeType;
        },
      }),
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createHtmlOutput: (rawHtml: string) => {
        const htmlOut = {
          file: '__inline__',
          title: '',
          xFrame: '',
          faviconUrl: '',
          content: String(rawHtml || ''),
          meta: [] as Array<{ name: string; content: string }>,
          setTitle(t: string) {
            this.title = t;
            return htmlOut;
          },
          setXFrameOptionsMode(m: string) {
            this.xFrame = m;
            return htmlOut;
          },
          addMetaTag(mn: string, mc: string) {
            this.meta.push({ name: mn, content: mc });
            return htmlOut;
          },
          setFaviconUrl(url: string) {
            this.faviconUrl = url;
            return htmlOut;
          },
          getContent() {
            return this.content;
          },
        };
        return htmlOut;
      },
      createHtmlOutputFromFile: (name: string) => {
        if (options?.omitIndexHtml && name === 'index') {
          throw new Error('No HTML file named index was found.');
        }
        const htmlOut = {
          file: name,
          title: '',
          xFrame: '',
          faviconUrl: '',
          content:
            '<html><head><link rel="icon" type="image/png" sizes="192x192" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" /></head></html>',
          meta: [] as Array<{ name: string; content: string }>,
          setTitle(t: string) {
            this.title = t;
            return htmlOut;
          },
          setXFrameOptionsMode(m: string) {
            this.xFrame = m;
            return htmlOut;
          },
          addMetaTag(mn: string, mc: string) {
            this.meta.push({ name: mn, content: mc });
            return htmlOut;
          },
          setFaviconUrl(url: string) {
            this.faviconUrl = url;
            return htmlOut;
          },
          getContent() {
            return this.content;
          },
        };
        return htmlOut;
      },
    },
    Utilities: {
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      base64Encode: (input: string | Buffer | number[]) =>
        (typeof input === 'string'
          ? Buffer.from(input, 'utf8')
          : Buffer.from(input as Uint8Array)
        ).toString('base64'),
      base64EncodeWebSafe: (input: string | Buffer | number[]) =>
        (typeof input === 'string'
          ? Buffer.from(input, 'utf8')
          : Buffer.from(input as Uint8Array)
        ).toString('base64url'),
      base64Decode: (b64: string) => Buffer.from(b64, 'base64'),
      computeHmacSha256Signature: (
        value: string | Buffer | number[] | Uint8Array,
        key: string | Buffer | number[] | Uint8Array
      ) => {
        const toBuf = (v: string | Buffer | number[] | Uint8Array) =>
          typeof v === 'string'
            ? Buffer.from(v, 'utf8')
            : Buffer.isBuffer(v)
              ? v
              : Buffer.from(Uint8Array.from(v as number[], (b) => b & 0xff));
        return crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest();
      },
      newBlob: (bytes: Buffer, mime: string, name: string) => ({
        bytes,
        mime,
        name,
      }),
    },
    DriveApp: (() => {
      const driveFiles: Array<{
        id: string;
        name: string;
        folderId?: string;
        access: string;
        permission: string;
        trashed: boolean;
      }> = [];
      const driveFolders: Array<{
        id: string;
        name: string;
        trashed: boolean;
      }> = [];
      let nextFileId = 1;
      let nextFolderId = 1;
      const wrapFile = (f: (typeof driveFiles)[number]) => ({
        getId: () => f.id,
        getName: () => f.name,
        isTrashed: () => f.trashed,
        setTrashed: (flag: boolean) => {
          f.trashed = Boolean(flag);
        },
        setSharing: (access: string, permission: string) => {
          f.access = access;
          f.permission = permission;
        },
      });
      const wrapFolder = (folder: (typeof driveFolders)[number]) => ({
        getId: () => folder.id,
        getName: () => folder.name,
        isTrashed: () => folder.trashed,
        createFile: (blob: { name?: string }) => {
          const created = {
            id: `mock-drive-file-${String(nextFileId++).padStart(4, '0')}`,
            name: blob.name || 'unnamed.png',
            folderId: folder.id,
            access: 'PRIVATE',
            permission: 'NONE',
            trashed: false,
          };
          driveFiles.push(created);
          return wrapFile(created);
        },
      });
      return {
        _files: driveFiles,
        _folders: driveFolders,
        Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
        Permission: { VIEW: 'VIEW' },
        getFileById: (id: string) => {
          const f = driveFiles.find((item) => item.id === id);
          if (!f) throw new Error('File not found');
          return wrapFile(f);
        },
        getFilesByName: (name: string) => {
          const matches = driveFiles.filter((f) => f.name === name);
          let idx = 0;
          return {
            hasNext: () => idx < matches.length,
            next: () => wrapFile(matches[idx++]),
          };
        },
        getFolderById: (id: string) => {
          const folder = driveFolders.find((item) => item.id === id);
          if (!folder) throw new Error('Folder not found');
          return wrapFolder(folder);
        },
        getFoldersByName: (name: string) => {
          const matches = driveFolders.filter((f) => f.name === name);
          let idx = 0;
          return {
            hasNext: () => idx < matches.length,
            next: () => wrapFolder(matches[idx++]),
          };
        },
        createFolder: (name: string) => {
          const created = {
            id: `mock-drive-folder-${nextFolderId++}`,
            name: name || 'Folder',
            trashed: false,
          };
          driveFolders.push(created);
          return wrapFolder(created);
        },
        createFile: (blob: { name?: string }) => {
          const created = {
            id: `mock-drive-file-${String(nextFileId++).padStart(4, '0')}`,
            name: blob.name || 'unnamed.png',
            access: 'PRIVATE',
            permission: 'NONE',
            trashed: false,
          };
          driveFiles.push(created);
          return wrapFile(created);
        },
      };
    })(),
    UrlFetchApp: (() => {
      const calls: Array<{ url: string; options?: Record<string, unknown> }> = [];
      return {
        _calls: calls,
        fetch: (url: string, options?: Record<string, unknown>) => {
          calls.push({ url, options });
          return {
            getResponseCode: () => 200,
            getContentText: () => JSON.stringify({ success: true, verified: true }),
          };
        },
        fetchAll: (requests: Array<{ url: string; [k: string]: unknown }>) => {
          return requests.map((req) => {
            calls.push({ url: req.url, options: req });
            return {
              getResponseCode: () => 200,
              getContentText: () => JSON.stringify({ success: true }),
            };
          });
        },
      };
    })(),
  };

  const code = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  vm.createContext(context);
  vm.runInContext(code, context);

  return {
    gas: context as {
      doGet: (e?: unknown) => {
        file?: string;
        title?: string;
        xFrame?: string;
        faviconUrl?: string;
        meta?: Array<{ name: string; content: string }>;
        getContent?: () => string;
        getMimeType?: () => string;
      };
      doPost: (e?: unknown) => {
        getContent: () => string;
        getMimeType: () => string;
      };
      onOpen: () => void;
      onEdit: (e?: unknown) => void;
      onSheetEditTrigger: (e?: unknown) => void;
      onSheetChangeTrigger: (e?: unknown) => void;
      installSyncTriggers: () => { success: boolean; triggers: string[] };
      removeSyncTriggers: () => { success: boolean; removed: number };
      installAppLogoOnDrive: () => { success: boolean; fileId: string; faviconUrl: string };
      setupBackorderDriveFolder: () => { success: boolean; folderId: string; folderName: string; folderUrl: string };
      connectSpreadsheetByUrl: (urlOrId: string) => { success: boolean; spreadsheetId: string };
      gasApiDispatch: (req: unknown) => Record<string, unknown>;
    },
    sheets,
    cacheMap,
    scriptProps,
    ss: ssObj,
    urlFetchApp: context.UrlFetchApp as {
      _calls: Array<{ url: string; options?: Record<string, unknown> }>;
    },
    driveApp: context.DriveApp as {
      _files: Array<{ id: string; name: string; folderId?: string; access: string; permission: string; trashed: boolean }>;
      _folders: Array<{ id: string; name: string; trashed: boolean }>;
    },
    scriptApp: context.ScriptApp as { _triggers: Array<{ handler: string; kind: string }> },
  };
}

function loginToken(
  gas: ReturnType<typeof createMockGasEnvironment>['gas'],
  username: string,
  password: string,
  clientId?: string
): string {
  const res = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    clientId,
    body: { username, password, clientId },
  });
  assert.equal(res.success, true, `Expected login success for ${username}`);
  const token = String(res.sessionToken || '');
  assert.ok(token.startsWith('ssk1.'), `Expected signed sessionToken for ${username}`);
  return token;
}

test('GAS Code.gs doGet configures HtmlService Web App meta tags, Drive-hosted app logo favicon, and ?manifest=1 JSON endpoint', () => {
  const { gas, driveApp } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า']],
  });
  const htmlBefore = gas.doGet();
  assert.equal(htmlBefore.file, 'index');
  assert.equal(htmlBefore.xFrame, 'ALLOWALL');
  assert.equal(htmlBefore.faviconUrl, '');
  assert.ok((htmlBefore.title || '').includes('SSK Price List & Quotation'));
  assert.ok((htmlBefore.meta || []).some((m) => m.name === 'apple-mobile-web-app-capable' && m.content === 'yes'));
  assert.ok((htmlBefore.meta || []).some((m) => m.name === 'theme-color' && m.content === '#15181E'));

  assert.ok((htmlBefore.meta || []).some((m) => m.name === 'apple-mobile-web-app-title' && m.content === 'SSK'));

  const logoRes = gas.installAppLogoOnDrive();
  assert.equal(logoRes.success, true);
  assert.equal(logoRes.fileId, 'mock-drive-file-0001');
  assert.equal(
    logoRes.faviconUrl,
    'https://drive.google.com/uc?id=mock-drive-file-0001&export=download&format=png'
  );
  assert.equal(driveApp._files.length, 1);
  assert.equal(driveApp._files[0].access, 'ANYONE_WITH_LINK');
  assert.equal(driveApp._files[0].permission, 'VIEW');

  const htmlAfter = gas.doGet();
  assert.equal(htmlAfter.faviconUrl, logoRes.faviconUrl);

  // Re-running installAppLogoOnDrive reuses existing Drive file cleanly without duplicates
  const logoRes2 = gas.installAppLogoOnDrive();
  assert.equal(logoRes2.fileId, logoRes.fileId);
  assert.equal(driveApp._files.length, 1);

  const manifestOut = gas.doGet({ parameter: { manifest: '1' } });
  assert.equal(manifestOut.getMimeType?.(), 'application/json');
  const manifestJson = JSON.parse(manifestOut.getContent?.() || '{}') as {
    name?: string;
    short_name?: string;
    description?: string;
    display?: string;
    start_url?: string;
    icons?: Array<{ src: string; type: string }>;
  };
  assert.equal(manifestJson.name, 'SSK');
  assert.equal(manifestJson.short_name, 'SSK');
  assert.equal(manifestJson.description, 'SSK Price List & Quotation');
  assert.equal(manifestJson.display, 'standalone');
  assert.equal(manifestJson.start_url, 'https://script.google.com/macros/s/AKfycbMockDeployment/exec');
  assert.equal(manifestJson.icons?.[0]?.src, logoRes.faviconUrl);
  assert.equal(manifestJson.icons?.[0]?.type, 'image/png');
});

test('GAS Code.gs login, auto tab resolution, sync, quotation save, and RBAC match Node backend', () => {
  const { gas, sheets } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'ประเภทสินค้า'],
      ['01-01-1001', 'กลอนเหล็ก CR 4"', '1 : 60', 'โหล', '65', 'net', '3%', '-', 'HARDWARE'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
      ['user1', '123', 'Users', 'พนักงานขาย', 'Active'],
    ],
  });

  // 1. Login as Users role
  const loginRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    body: { username: 'user1', password: '123' },
  });
  assert.equal(loginRes.success, true);
  assert.equal((loginRes.user as { role: string }).role, 'Sale');
  const user1Token = String(loginRes.sessionToken || '');
  assert.ok(user1Token.startsWith('ssk1.'));

  // Raw username without sessionToken is rejected with 401
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: '/api/sync', username: 'user1' }).status,
    401
  );

  // 2. Sync resolves all 4 tabs including QuotationHistory and omits user passwords
  const syncRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: user1Token,
  });
  assert.equal(syncRes.success, true);
  assert.equal((syncRes.products as unknown[]).length, 1);
  assert.equal((syncRes.serviceAccount as { mode: string }).mode, 'gas');
  assert.equal(
    ((syncRes.sheetsConfig as { tabMapping: { quotations: string } }).tabMapping).quotations,
    'QuotationHistory'
  );

  // 3. RBAC blocks Users from /api/users, /api/products POST, DELETE customer, and /api/sheets/connect
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: '/api/users', sessionToken: user1Token }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({
      method: 'POST',
      path: '/api/products',
      sessionToken: user1Token,
      body: { code: '01-99', name: 'Test' },
    }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({
      method: 'POST',
      path: '/api/sheets/connect',
      sessionToken: user1Token,
      body: { spreadsheetInput: 'mock' },
    }).status,
    403
  );

  // 4. Users CAN save a quotation and auto-sync customer to Google Sheet tabs
  const saveQuote = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: user1Token,
    body: {
      expectNew: true,
      quoteNumber: 'QT6912001',
      date: '11 ธ.ค. 2569',
      customerName: 'หจก. ทดสอบซิงค์',
      grandTotal: 650,
      items: [{ id: '1', code: '01-01-1001', name: 'กลอนเหล็ก CR 4"', qty: 10 }],
    },
  });
  assert.equal(saveQuote.success, true);
  assert.equal(sheets.get('QuotationHistory')?.rows.length, 2);
  assert.equal(sheets.get('ลูกค้า')?.rows.length, 2);

  // 5. Duplicate expectNew save returns 409 conflict with nextQuoteNumber
  const conflictSave = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: user1Token,
    body: {
      expectNew: true,
      quoteNumber: 'QT6912001',
      customerName: 'หจก. อื่น',
      items: [{ id: '1', code: '01-01-1001', name: 'กลอนเหล็ก CR 4"', qty: 1 }],
    },
  });
  assert.equal(conflictSave.status, 409);
  assert.equal(conflictSave.conflict, true);
  assert.equal(conflictSave.nextQuoteNumber, 'QT6912002');
});

test('GAS Code.gs pulls reordered/aliased headers across all 4 tabs, respects RBAC on /api/sync, and refreshes cache on ?fresh=1', () => {
  const { gas, sheets } = createMockGasEnvironment({
    'Price list': [
      ['ชื่อสินค้า', 'รหัสสินค้า', 'ราคา', 'หน่วยนับ', 'ส่วนลด', 'เงินสด'],
      ['คีมล็อค 10 นิ้ว', '04-01-001', '250', 'อัน', '5%', '3%'],
    ],
    QuotationHistory: [
      ['Quotation No.', 'วันที่', 'ชื่อร้าน / ลูกค้า', 'ยอดสุทธิ (บาท)', 'ภาษี', 'รายการสินค้า'],
      ['QT6912088', '10 ธ.ค. 2569', 'ร้านโชคชัย', '฿1,500.00', 'VAT 7%', '[{"code":"04-01-001","name":"คีมล็อค 10 นิ้ว","qty":6,"customPrice":250}]'],
    ],
    ลูกค้า: [
      ['ชื่อลูกค้า / ร้านค้า', 'เบอร์โทรศัพท์', 'รหัสลูกค้า', 'เงื่อนไขการชำระเงิน'],
      ['ร้านโชคชัย', '081-234-5678', 'CUST-088', '15 วัน'],
    ],
    Users: [
      ['ชื่อผู้ใช้', 'รหัสผ่าน', 'สิทธิ์ (Role)', 'ชื่อ-นามสกุล', 'สถานะ'],
      ['superadmin', '9999', 'super_admin', 'หัวหน้าใหญ่', 'Active'],
      ['staffadmin', '2222', 'แอดมิน', 'แอดมินขาย', 'Active'],
      ['blockeduser', '0000', 'Users', 'บัญชีปิดใช้งาน', 'ระงับ'],
    ],
  });

  const staffToken = loginToken(gas, 'staffadmin', '2222');
  const superToken = loginToken(gas, 'superadmin', '9999');

  // Admin sync: sees products, quotations, customers, but NEVER users
  const adminSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: staffToken,
  });
  assert.equal(adminSync.success, true);
  assert.equal(adminSync.users, undefined);
  assert.equal((adminSync.products as Array<{ code: string }>)[0].code, '04-01-001');
  assert.equal((adminSync.quotations as Array<{ quoteNumber: string; grandTotal: number; includeVat: boolean }>)[0].quoteNumber, 'QT6912088');
  assert.equal((adminSync.quotations as Array<{ grandTotal: number }>)[0].grandTotal, 1500);
  assert.equal((adminSync.quotations as Array<{ includeVat: boolean }>)[0].includeVat, true);
  assert.equal((adminSync.customers as Array<{ code: string; phone: string }>)[0].code, 'CUST-088');
  assert.equal((adminSync.customers as Array<{ phone: string }>)[0].phone, '081-234-5678');

  // Super Admin sync: includes users and recognizes inactive status
  const superSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: superToken,
  });
  assert.equal(superSync.success, true);
  const pulledUsers = superSync.users as Array<{ username: string; role: string; status: string }>;
  assert.equal(pulledUsers.length, 3);
  assert.equal(pulledUsers[0].role, 'Super Admin');
  assert.equal(pulledUsers[1].role, 'Admin');
  assert.equal(pulledUsers[2].status, 'Inactive');

  // Inactive user cannot sync or login
  assert.equal(
    gas.gasApiDispatch({
      method: 'POST',
      path: '/api/auth/login',
      body: { username: 'blockeduser', password: '0000' },
    }).status,
    401
  );

  // Direct sheet edit on Price list is picked up immediately by ?fresh=1 and /api/sheets/pull
  sheets.get('Price list')?.rows.push(['ไขควงแฉก', '04-02-002', '45', 'อัน', '0%', '3%']);
  const pullRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/sheets/pull',
    sessionToken: superToken,
  });
  assert.equal(pullRes.success, true);
  assert.ok(String(pullRes.summary).includes('สินค้า 2 รายการ'));
  assert.ok(String(pullRes.summary).includes('ผู้ใช้งาน 3 บัญชี'));

  const freshSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: superToken,
  });
  assert.equal((freshSync.products as unknown[]).length, 2);
});

test('GAS Code.gs enforces 9KB notification limit, aligned product writes, preserved CUST codes, and Super Admin guard', () => {
  const { gas, sheets } = createMockGasEnvironment({
    'Price list': [
      ['ชื่อสินค้า', 'รหัสสินค้า', 'ราคา', 'หน่วยนับ', 'คอลัมน์เสริม'],
      ['น็อตสกรู M6', '01-01-001', '120', 'กล่อง', 'CUSTOM-KEEP'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'เจ้าของข้อมูล (Username)'],
      ['CUST-001', 'ร้านเดิมมั่นคง', '123 กทม', '0105550001112', '081-111-1111', 'เอกชน', '30', 'user1'],
    ],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
      ['user1', '123', 'Users', 'พนักงานขาย', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234');
  const user1Token = loginToken(gas, 'user1', '123');

  // 1. Add and update product on reordered columns preserves column positions and extra custom column
  const added = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/products',
    sessionToken: adminToken,
    body: { code: '01-01-002', name: 'แหวนอีแปะ', price: 85, unit: 'ถุง' },
  });
  assert.equal(added.success, true);
  assert.equal((added.product as { id: string }).id, 'prod-row-3');
  assert.equal(sheets.get('Price list')?.rows[2][0], 'แหวนอีแปะ');
  assert.equal(sheets.get('Price list')?.rows[2][1], '01-01-002');
  assert.equal(sheets.get('Price list')?.rows[2][2], 85);

  const updated = gas.gasApiDispatch({
    method: 'PUT',
    path: '/api/products/prod-row-2',
    sessionToken: adminToken,
    body: { price: 150 },
  });
  assert.equal(updated.success, true);
  assert.equal(sheets.get('Price list')?.rows[1][0], 'น็อตสกรู M6');
  assert.equal(sheets.get('Price list')?.rows[1][2], 150);
  assert.equal(sheets.get('Price list')?.rows[1][4], 'CUSTOM-KEEP');

  // 2. Saving a quotation by customerName without customerId preserves existing CUST-001 code
  const saveExistingCustQuote = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: user1Token,
    body: {
      quoteNumber: 'QT6912555',
      customerName: 'ร้านเดิมมั่นคง',
      grandTotal: 150,
      items: [{ id: '1', code: '01-01-001', name: 'น็อตสกรู M6', qty: 1 }],
    },
  });
  assert.equal(saveExistingCustQuote.success, true);
  assert.equal(sheets.get('ลูกค้า')?.rows.length, 2);
  assert.equal(sheets.get('ลูกค้า')?.rows[1][0], 'CUST-001');

  // 3. Super Admin protection: cannot demote sole active Super Admin, and cannot collide usernames
  const demoteRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/users',
    sessionToken: adminToken,
    body: { id: 'user-row-2', username: 'admin', role: 'Admin', name: 'ผู้ดูแลสูงสุด', status: 'Active' },
  });
  assert.equal(demoteRes.success, false);
  assert.equal(demoteRes.status, 400);

  const dupRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/users',
    sessionToken: adminToken,
    body: { id: 'user-row-3', username: 'admin', role: 'Users', name: 'ซ้ำ' },
  });
  assert.equal(dupRes.success, false);
  assert.equal(dupRes.status, 400);

  // 4. Rapidly creating 35+ quotations stays strictly under GAS 9KB property size limit
  for (let i = 1; i <= 35; i++) {
    const res = gas.gasApiDispatch({
      method: 'POST',
      path: '/api/quotations',
      sessionToken: user1Token,
      body: {
        quoteNumber: 'QT6912' + String(600 + i),
        customerName: 'ร้านเดิมมั่นคง',
        grandTotal: 100 * i,
        items: [{ id: '1', code: '01-01-001', name: 'น็อตสกรู M6', qty: i }],
      },
    });
    assert.equal(res.success, true);
  }
});

test('GAS Code.gs delta-hash sync skips unchanged arrays and tracks real multi-user online presence', () => {
  const { gas, sheets, cacheMap } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา'],
      ['01-01-1001', 'กลอนเหล็ก CR 4"', '65'],
    ],
    QuotationHistory: [
      ['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'คอลัมน์พิเศษ'],
      ['QT6912001', '12 ธ.ค. 2569', 'CUST-001', 'ร้านเดิม', 'KEEP-QUOTE-EXTRA'],
    ],
    ลูกค้า: [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เบอร์โทร'],
      ['CUST-001', 'ร้านเดิม', 'กทม.', '081-000-0000'],
    ],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
      ['staff1', '123', 'Admin', 'พนักงาน 1', 'Active'],
    ],
  });

  // 1. Login admin on tab-a and staff1 on tab-b
  const loginAdmin = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    clientId: 'tab-a',
    body: { username: 'admin', password: '1234', clientId: 'tab-a' },
  });
  assert.equal(loginAdmin.success, true);
  assert.equal((loginAdmin.onlineUsers as unknown[]).length, 1);
  const adminToken = String(loginAdmin.sessionToken || '');

  const firstSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
    clientId: 'tab-a',
  });
  assert.equal(firstSync.success, true);
  assert.equal((firstSync.products as unknown[]).length, 1);
  assert.equal(firstSync.nextQuoteNumber, 'QT6912002');
  const hashes = firstSync.hashes as Record<string, string>;
  assert.ok(hashes.products && hashes.customers && hashes.quotations && hashes.users);

  // 2. Second user logs in & syncs -> onlineUsers count rises to 2, and matching knownHashes omits large arrays
  const staffToken = loginToken(gas, 'staff1', '123', 'tab-b');
  const staffSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: staffToken,
    clientId: 'tab-b',
    body: { knownHashes: hashes },
  });
  assert.equal(staffSync.success, true);
  assert.equal(staffSync.productsUnchanged, true);
  assert.equal(staffSync.products, undefined);
  assert.equal(staffSync.customersUnchanged, true);
  assert.equal(staffSync.quotationsUnchanged, true);
  assert.equal((staffSync.onlineUsers as Array<{ username: string }>).length, 2);

  // 3. Surgical quotation update preserves extra custom column
  const editQuote = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: staffToken,
    clientId: 'tab-b',
    body: {
      quoteNumber: 'QT6912001',
      date: '12 ธ.ค. 2569',
      customerId: 'CUST-001',
      customerName: 'ร้านเดิม',
      grandTotal: 130,
      items: [{ id: '1', code: '01-01-1001', name: 'กลอนเหล็ก CR 4"', qty: 2 }],
    },
  });
  assert.equal(editQuote.success, true);
  assert.equal(sheets.get('QuotationHistory')?.rows[1][4], 'KEEP-QUOTE-EXTRA');

  // 4. Re-sync with old hashes now detects changed quotations while keeping productsUnchanged
  const deltaAfterQuote = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
    clientId: 'tab-a',
    body: { knownHashes: hashes },
  });
  assert.equal(deltaAfterQuote.productsUnchanged, true);
  assert.equal(deltaAfterQuote.quotationsUnchanged, undefined);
  assert.equal((deltaAfterQuote.quotations as Array<{ grandTotal: number }>)[0].grandTotal, 130);

  // 5. Spreadsheet onEdit trigger invalidates product cache so app detects direct sheet edit cleanly
  sheets.get('Price list')?.rows.push(['01-01-1002', 'บานพับสแตนเลส', '95']);
  gas.onEdit({ range: { getSheet: () => ({ getName: () => 'Price list' }) } });
  const deltaAfterSheetEdit = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
    clientId: 'tab-a',
    body: { knownHashes: deltaAfterQuote.hashes },
  });
  assert.equal(deltaAfterSheetEdit.productsUnchanged, undefined);
  assert.equal((deltaAfterSheetEdit.products as unknown[]).length, 2);

  // 6. Logout removes user from onlineUsers, and stale (>45s) presence entries prune cleanly
  const logoutRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/logout',
    sessionToken: staffToken,
    clientId: 'tab-b',
  });
  assert.equal(logoutRes.success, true);
  assert.equal((logoutRes.onlineUsers as Array<{ username: string }>).length, 1);
  assert.equal((logoutRes.onlineUsers as Array<{ username: string }>)[0].username, 'admin');

  // Simulate expired presence timestamp in cache
  const presenceRaw = cacheMap.get('SSK_GAS_ONLINE_USERS_V1');
  assert.ok(presenceRaw);
  const parsedPresence = JSON.parse(presenceRaw) as Record<string, { lastSeenMs: number }>;
  for (const key of Object.keys(parsedPresence)) {
    parsedPresence[key].lastSeenMs = Date.now() - 60000;
  }
  cacheMap.set('SSK_GAS_ONLINE_USERS_V1', JSON.stringify(parsedPresence));
  const pingAfterExpire = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/presence/ping',
    sessionToken: staffToken,
    clientId: 'tab-b',
  });
  assert.equal(pingAfterExpire.success, true);
  assert.equal((pingAfterExpire.onlineUsers as Array<{ username: string }>).length, 1);
  assert.equal((pingAfterExpire.onlineUsers as Array<{ username: string }>)[0].username, 'staff1');
});

test('GAS Code.gs installSyncTriggers installs idempotent onEdit/onChange triggers and invalidates cache on structural sheet change', () => {
  const { gas, sheets, scriptApp } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา'],
      ['01-01-1001', 'กลอนเหล็ก CR 4"', '65'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เบอร์โทร']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  // Installing twice stays idempotent (2 triggers total, never duplicated)
  const firstInstall = gas.installSyncTriggers();
  assert.equal(firstInstall.success, true);
  const secondInstall = gas.installSyncTriggers();
  assert.equal(secondInstall.success, true);
  assert.equal(scriptApp._triggers.length, 2);
  assert.deepEqual(
    scriptApp._triggers.map((t) => `${t.handler}:${t.kind}`),
    ['onSheetEditTrigger:onEdit', 'onSheetChangeTrigger:onChange']
  );

  const adminToken = loginToken(gas, 'admin', '1234', 't1');

  // Prime cache via sync
  const snap1 = gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: adminToken, clientId: 't1' });
  const hashes1 = snap1.hashes as Record<string, string>;

  // Simulate structural INSERT_ROW change in Customers sheet via onSheetChangeTrigger
  sheets.get('ลูกค้า')?.rows.push(['CUST-099', 'ร้านใหม่จากชีต', 'นนทบุรี', '089-999-9999']);
  gas.onSheetChangeTrigger({ changeType: 'INSERT_ROW' });

  const snap2 = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
    clientId: 't1',
    body: { knownHashes: hashes1 },
  });
  assert.equal(snap2.customersUnchanged, undefined);
  assert.equal((snap2.customers as Array<{ code: string }>)[0].code, 'CUST-099');

  const removed = gas.removeSyncTriggers();
  assert.equal(removed.success, true);
  assert.equal(removed.removed, 2);
  assert.equal(scriptApp._triggers.length, 0);
});

test('GAS Code.gs appends quotations in O(1), orders newest-first on read, and uses compactResponse + webAppUrl', () => {
  const { gas, sheets } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา'],
      ['01-01-1001', 'กลอนเหล็ก CR 4"', '65'],
    ],
    QuotationHistory: [
      ['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'รวมเป็นเงินสุทธิ', 'ข้อมูลสินค้า(JSON)'],
      ['QT6912001', '10 ธ.ค. 2569', 'CUST-001', 'ร้านเดิม', '100', '[{"code":"01-01-1001","name":"กลอนเหล็ก CR 4\\"","qty":1,"customPrice":100}]'],
    ],
    ลูกค้า: [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ'],
      ['CUST-001', 'ร้านเดิม', '', '', '', '', '30'],
    ],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234', 'c1');
  const syncRes = gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: adminToken, clientId: 'c1' });
  assert.equal(
    (syncRes.serviceAccount as { webAppUrl?: string }).webAppUrl,
    'https://script.google.com/macros/s/AKfycbMockDeployment/exec'
  );

  // Save new quotation with compactResponse: true for existing unchanged customer
  const saveRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    clientId: 'c1',
    body: {
      expectNew: true,
      compactResponse: true,
      quoteNumber: 'QT6912002',
      date: '12 ธ.ค. 2569',
      customerId: 'CUST-001',
      customerName: 'ร้านเดิม',
      paymentTerm: '30',
      grandTotal: 250,
      items: [{ id: '1', code: '01-01-1001', name: 'กลอนเหล็ก CR 4"', qty: 2 }],
    },
  });
  assert.equal(saveRes.success, true);
  assert.equal(saveRes.quotations, undefined);
  assert.equal(saveRes.customers, undefined);
  assert.equal(saveRes.nextQuoteNumber, 'QT6912003');
  assert.equal((saveRes.quotation as { quoteNumber: string }).quoteNumber, 'QT6912002');

  // Sheet appended at bottom (row 3) without shifting row 2
  const sheetRows = sheets.get('QuotationHistory')?.rows || [];
  assert.equal(sheetRows.length, 3);
  assert.equal(sheetRows[1][0], 'QT6912001');
  assert.equal(sheetRows[2][0], 'QT6912002');

  // Fresh read returns newest-first (QT6912002 at index 0)
  const freshSync = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: adminToken, clientId: 'c1' });
  const freshQuotes = freshSync.quotations as Array<{ quoteNumber: string }>;
  assert.equal(freshQuotes[0].quoteNumber, 'QT6912002');
  assert.equal(freshQuotes[1].quoteNumber, 'QT6912001');
});

test('GAS Code.gs supports ?ping=1 and doPost remote JSON dispatch for GitHub Pages / PWA clients', () => {
  const { gas } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา']],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'รวมเป็นเงินสุทธิ', 'ข้อมูลสินค้า(JSON)']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  const pingOut = gas.doGet({ parameter: { ping: '1' } });
  assert.equal(pingOut.getMimeType?.(), 'application/json');
  const pingJson = JSON.parse(pingOut.getContent?.() || '{}') as {
    success: boolean;
    mode: string;
    service: string;
  };
  assert.equal(pingJson.success, true);
  assert.equal(pingJson.mode, 'gas');
  assert.equal(pingJson.service, 'ssk-gas-backend');

  const loginOut = gas.doPost({
    postData: {
      contents: JSON.stringify({
        method: 'POST',
        path: '/api/auth/login',
        body: { username: 'admin', password: '1234', clientId: 'gh-pages-1' },
      }),
    },
  });
  assert.equal(loginOut.getMimeType(), 'application/json');
  const loginJson = JSON.parse(loginOut.getContent()) as {
    success: boolean;
    user?: { username: string; role: string };
  };
  assert.equal(loginJson.success, true);
  assert.equal(loginJson.user?.username, 'admin');
  assert.equal(loginJson.user?.role, 'Super Admin');

  const invalidOut = gas.doPost({ postData: { contents: '{bad-json' } });
  const invalidJson = JSON.parse(invalidOut.getContent()) as { success: boolean; status: number };
  assert.equal(invalidJson.success, false);
  assert.equal(invalidJson.status, 400);
});

test('GAS Code.gs preserves 90-day & cash terms, aliased QuotationHistory headers, and single-notification read', () => {
  const sampleItems = [
    {
      id: 'qi-90',
      code: '01-01-1001',
      name: 'กลอนเหล็ก',
      qty: 3,
      basePrice: 100,
      customPrice: 100,
      customDiscount: '0%',
      itemDiscVal: 0,
      statusMode: 'normal',
      includeCash: false,
      cashPercent: '3%',
    },
  ];
  const { gas } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา']],
    QuotationHistory: [
      [
        'เลขที่เอกสาร',
        'วันที่เอกสาร',
        'รหัสลูกค้า',
        'เรียน / ชื่อลูกค้า',
        'ที่อยู่ลูกค้า',
        'เบอร์ติดต่อ',
        'วิธีจัดส่ง',
        'เลขประจำตัวผู้เสียภาษีลูกค้า',
        'คิดภาษี',
        'วันยืนราคา',
        'เงื่อนไขการชำระ',
        'หมายเหตุใบเสนอราคา',
        'รายการสินค้า(JSON)',
        'ยอดสุทธิ',
      ],
      [
        'QT6912020',
        '14 ธ.ค. 2569',
        'CUST-020',
        'ร้านเก้าสิบวัน',
        '50 ถ.พระราม 3',
        '02-555-0000',
        'ขนส่งเอกชน',
        '0105551112223',
        'มี',
        '45 วัน',
        '90 วัน',
        'หมายเหตุครบ',
        JSON.stringify(sampleItems),
        '',
      ],
      [
        'QT6912021',
        '14 ธ.ค. 2569',
        'CUST-021',
        'ร้านเงินสด',
        '51 ถ.พระราม 3',
        '02-555-1111',
        'รับเอง',
        '0105551112224',
        'FALSE',
        '60',
        'เงินสด (มีส่วนลดเงินสด)',
        '',
        JSON.stringify(sampleItems),
        '300',
      ],
    ],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
      ['staff', '1234', 'Users', 'พนักงานขาย', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234', 'a1');
  const staffToken = loginToken(gas, 'staff', '1234', 's1');

  const adminSyncRes = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: adminToken, clientId: 'a1' });
  const quotes = adminSyncRes.quotations as Array<{
    quoteNumber: string;
    validDays: string;
    paymentTerm: string;
    includeVat: boolean;
    customerTaxId: string;
    grandTotal: number;
    note: string;
  }>;
  const qCash = quotes.find((q) => q.quoteNumber === 'QT6912021');
  const q90 = quotes.find((q) => q.quoteNumber === 'QT6912020');
  assert.ok(q90 && qCash);
  assert.equal(q90.validDays, '45');
  assert.equal(q90.paymentTerm, '90');
  assert.equal(q90.includeVat, true);
  assert.equal(q90.customerTaxId, '0105551112223');
  assert.equal(q90.note, 'หมายเหตุครบ');
  assert.equal(q90.grandTotal, 321);
  assert.equal(qCash.paymentTerm, 'เงินสด');
  assert.equal(qCash.validDays, '60');

  // Sale role does NOT see unowned legacy quotations on /api/sync
  const staffSyncRes = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: staffToken, clientId: 's1' });
  assert.equal((staffSyncRes.quotations as unknown[]).length, 0);

  // Admin creates quotation -> creates unread notification for staff's customer -> staff marks single notification read
  const saveRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    clientId: 'a1',
    body: {
      expectNew: true,
      quoteNumber: 'QT6912022',
      date: '14 ธ.ค. 2569',
      customerName: 'ร้านทดสอบแจ้งเตือน',
      ownerUsername: 'staff',
      paymentTerm: '90',
      validDays: '45',
      grandTotal: 100,
      items: sampleItems,
    },
  });
  const notifs = saveRes.notifications as Array<{ id: string; readBy: string[] }>;
  assert.ok(notifs.length >= 1);
  assert.equal(notifs[0].readBy.includes('staff'), false);

  const markOneRes = gas.gasApiDispatch({
    method: 'POST',
    path: `/api/notifications/${encodeURIComponent(notifs[0].id)}/read`,
    sessionToken: staffToken,
    clientId: 's1',
  });
  const updatedNotifs = markOneRes.notifications as Array<{ id: string; readBy: string[] }>;
  assert.equal(updatedNotifs[0].readBy.includes('staff'), true);
});

test('GAS Code.gs handles API-only doGet fallback, ?health=1, comma-formatted prices, ID-first dash-code updates, and CSV import hashes', () => {
  const { gas, sheets, cacheMap } = createMockGasEnvironment(
    {
      'Price list': [
        ['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'ประเภทสินค้า'],
        ['-', 'สินค้าไม่มีรหัส ชิ้นที่ 1', '-', 'ชิ้น', '100', '0%', '3%', '-', 'HARDWARE'],
        ['-', 'สินค้าไม่มีรหัส ชิ้นที่ 2', '-', 'ชิ้น', '200', '0%', '3%', '-', 'HARDWARE'],
      ],
      QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'รวมเป็นเงินสุทธิ', 'ข้อมูลสินค้า(JSON)']],
      ลูกค้า: [
        ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ'],
        ['CUST-001', 'ร้านหนึ่ง', '', '', '', '', '30'],
        ['CUST-002', 'ร้านสอง', '', '', '', '', '30'],
      ],
      Users: [
        ['Username', 'Password', 'Role', 'Name', 'Status'],
        ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
      ],
    },
    { omitIndexHtml: true }
  );

  // 1. Pure API-only deployment without index.html renders a clean HTML status page on doGet(), and JSON on ?health=1 / ?format=json
  const apiOnlyOut = gas.doGet();
  assert.equal(apiOnlyOut.file, '__inline__');
  const apiOnlyHtml = apiOnlyOut.getContent?.() || '';
  assert.ok(apiOnlyHtml.includes('GAS API Backend พร้อมใช้งาน'));
  assert.ok(apiOnlyHtml.includes('https://script.google.com/macros/s/AKfycbMockDeployment/exec'));
  assert.ok(apiOnlyHtml.includes('SSK Mock Sheet'));

  const healthOut = gas.doGet({ parameter: { health: '1' } });
  assert.equal(healthOut.getMimeType?.(), 'application/json');
  assert.equal(JSON.parse(healthOut.getContent?.() || '{}').service, 'ssk-gas-backend');
  const jsonFmtOut = gas.doGet({ parameter: { format: 'json' } });
  assert.equal(JSON.parse(jsonFmtOut.getContent?.() || '{}').mode, 'gas');

  // 2. doPost supports e.parameter.payload fallback cleanly
  const paramPost = gas.doPost({
    parameter: {
      payload: JSON.stringify({ method: 'GET', path: '/api/health' }),
    },
  });
  assert.equal(JSON.parse(paramPost.getContent()).success, true);

  const adminToken = loginToken(gas, 'admin', '1234');

  // 3. Updating prod-row-3 when multiple rows share code '-' updates row 3 specifically, not row 2
  const updateSecondDash = gas.gasApiDispatch({
    method: 'PUT',
    path: '/api/products/prod-row-3',
    sessionToken: adminToken,
    body: { code: '-', price: '1,250.50' },
  });
  assert.equal(updateSecondDash.success, true);
  assert.equal((updateSecondDash.product as { id: string; price: number }).id, 'prod-row-3');
  assert.equal((updateSecondDash.product as { price: number }).price, 1250.5);
  assert.equal(sheets.get('Price list')?.rows[1][4], '100');
  assert.equal(sheets.get('Price list')?.rows[2][4], 1250.5);

  // 4. Adding product and saving quotation parse comma/baht formatted numbers accurately
  const addCommaProd = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/products',
    sessionToken: adminToken,
    body: { code: '01-99-001', name: 'สินค้าทดสอบตัวเลข', price: '฿3,450.75' },
  });
  assert.equal(addCommaProd.success, true);
  assert.equal((addCommaProd.product as { price: number }).price, 3450.75);

  const saveCommaQuote = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    body: {
      expectNew: true,
      quoteNumber: 'QT6912901',
      customerName: 'ร้านหนึ่ง',
      grandTotal: '12,345.67',
      items: [{ id: '1', code: '01-99-001', name: 'สินค้าทดสอบตัวเลข', qty: 1 }],
    },
  });
  assert.equal(saveCommaQuote.success, true);
  assert.equal((saveCommaQuote.quotation as { grandTotal: number }).grandTotal, 12345.67);

  // 5. Batch cache getAll + CSV import warms cache and returns hashes.products
  const csvRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/products/import-csv',
    sessionToken: adminToken,
    body: {
      csvText: 'รหัสสินค้า,ชื่อสินค้า,ราคา,หน่วยนับ\n02-01-001,รายการจากCSV,"2,500.00",กล่อง',
    },
  });
  assert.equal(csvRes.success, true);
  assert.equal(csvRes.count, 1);
  assert.ok((csvRes.hashes as { products?: string }).products);
  assert.ok(cacheMap.size > 0);

  const cachedSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
    clientId: 'cache-check',
  });
  assert.equal((cachedSync.products as Array<{ code: string; price: number }>)[0].code, '02-01-001');
  assert.equal((cachedSync.products as Array<{ price: number }>)[0].price, 2500);

  // 6. Customer update matches by id first even if name matches another row, and connectSpreadsheetByUrl binds cleanly
  const custRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: adminToken,
    body: { id: 'cust-row-3', code: 'CUST-002', name: 'ร้านสองอัปเดต', phone: '089-111-2222' },
  });
  assert.equal(custRes.success, true);
  assert.equal((custRes.customer as { id: string }).id, 'cust-row-3');

  const bound = gas.connectSpreadsheetByUrl(
    'https://docs.google.com/spreadsheets/d/mock-sheet-id-123456789012345/edit'
  );
  assert.equal(bound.success, true);
  assert.equal(bound.spreadsheetId, 'mock-sheet-id-123456789012345');
});

test('GAS Code.gs enforces Super Admin & Admin RBAC for backorders CRUD and sync visibility', () => {
  const { gas } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา']],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ']],
    รายการค้างส่ง: [[
      'รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า',
      'ที่อยู่', 'การขนส่ง', 'ยอดรวม', 'ข้อมูลสินค้า(JSON)', 'หมายเหตุ',
      'สถานะ', 'ผู้บันทึก', 'อัปเดตล่าสุด',
    ]],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['super', '1234', 'Super Admin', 'Super', 'Active'],
      ['admin1', '1234', 'Admin', 'Admin', 'Active'],
      ['staff1', '1234', 'Users', 'Staff', 'Active'],
    ],
  });

  const superToken = loginToken(gas, 'super', '1234', 's1');
  const adminToken = loginToken(gas, 'admin1', '1234', 'a1');
  const saleToken = loginToken(gas, 'staff1', '1234', 'u1');

  // 1. Admin creates backorder -> succeeds and keeps deliveryDate
  const saveRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: adminToken,
    clientId: 'a1',
    body: {
      date: '2026-12-20',
      poNumber: 'PO-2026-01',
      customerId: 'CUST-009',
      customerName: 'ร้านทดสอบค้างส่ง',
      customerAddress: 'กทม.',
      customerShipping: 'รถบริษัท',
      grandTotal: 450,
      note: 'นัดส่งเช้า',
      items: [
        {
          id: 'i1',
          code: 'P001',
          name: 'กลอนประตู',
          qty: 3,
          customPrice: 150,
          deliveryDate: '2026-12-18',
        },
      ],
    },
  });
  assert.equal(saveRes.success, true);
  const savedBo = saveRes.backorder as { id: string; poNumber: string; items: Array<{ deliveryDate: string }> };
  assert.equal(savedBo.poNumber, 'PO-2026-01');
  assert.equal(savedBo.items[0].deliveryDate, '2026-12-18');

  // 2. Admin sees unowned backorder; Sale receives ONLY backorders belonging to Sale's own customers
  const syncAdmin = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: adminToken, clientId: 'a1' });
  assert.equal(Array.isArray(syncAdmin.backorders), true);
  assert.equal((syncAdmin.backorders as unknown[]).length, 1);

  const syncUserBeforeOwn = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleToken, clientId: 'u1' });
  assert.equal(Array.isArray(syncUserBeforeOwn.backorders), true);
  assert.equal((syncUserBeforeOwn.backorders as unknown[]).length, 0);

  // When customer CUST-009 is assigned to staff1 (Sale), staff1 sees that backorder in /api/sync (read-only)
  const saleCustRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: saleToken,
    clientId: 'u1',
    body: { code: 'CUST-009', name: 'ร้านทดสอบค้างส่ง' },
  });
  assert.equal(saleCustRes.success, true);
  const syncUserAfterOwn = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleToken, clientId: 'u1' });
  assert.equal((syncUserAfterOwn.backorders as unknown[]).length, 1);

  // 3. Users role cannot save or delete backorders (403)
  const forbiddenSave = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: saleToken,
    body: { customerName: 'ร้านทดสอบ', items: [{ id: 'x', name: 'A', qty: 1 }] },
  });
  assert.equal(forbiddenSave.status, 403);

  const forbiddenDel = gas.gasApiDispatch({
    method: 'DELETE',
    path: `/api/backorders/${encodeURIComponent(savedBo.id)}`,
    sessionToken: saleToken,
  });
  assert.equal(forbiddenDel.status, 403);

  // 4. Super Admin can delete backorder
  const delRes = gas.gasApiDispatch({
    method: 'DELETE',
    path: `/api/backorders/${encodeURIComponent(savedBo.id)}`,
    sessionToken: superToken,
    clientId: 's1',
  });
  assert.equal(delRes.success, true);
  assert.equal((delRes.backorders as unknown[]).length, 0);
});

test('GAS Code.gs writes and syncs cleanly with custom 7-column backorders tab (รหัสลูกค้า..รายการ)', () => {
  const { gas, sheets, cacheMap } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา']],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ']],
    backorders: [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'การขนส่ง', 'วันที่', 'เลขที่ PO', 'รายการ']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin1', '1234', 'Admin', 'Admin', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin1', '1234', 'browser-1');

  // Browser 1 saves a backorder
  const saveRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: adminToken,
    clientId: 'browser-1',
    body: {
      date: '2026-12-16',
      poNumber: 'PO-123',
      customerId: '15-0210024',
      customerName: 'ทู แมน อินเตอร์เทรด จำกัด',
      customerAddress: 'กทม.',
      customerShipping: 'SSK',
      grandTotal: 2442,
      items: [
        {
          id: 'i1',
          code: '35-0014',
          name: 'ระดับน้ำแม่เหล็ก Pumpkin 24B-24"',
          unit: 'อัน',
          customPrice: 203.5,
          qty: 12,
          deliveryDate: '2026-12-16',
        },
      ],
    },
  });
  assert.equal(saveRes.success, true);
  const saved = saveRes.backorder as { id: string };
  assert.equal(saved.id, 'BO-ROW-2');

  // Verify exact 7-column alignment in the Google Sheet row
  const boSheet = sheets.get('backorders')!;
  assert.equal(boSheet.rows.length, 2);
  assert.equal(boSheet.rows[1].length, 7);
  assert.equal(boSheet.rows[1][0], '15-0210024');
  assert.equal(boSheet.rows[1][1], 'ทู แมน อินเตอร์เทรด จำกัด');
  assert.equal(boSheet.rows[1][3], 'SSK');
  assert.equal(boSheet.rows[1][5], 'PO-123');

  // Browser 2 syncs after cache clear (fresh sheet read)
  cacheMap.clear();
  const browser2Sync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: adminToken,
    clientId: 'browser-2',
  });
  const syncedList = browser2Sync.backorders as Array<{
    id: string;
    customerName: string;
    grandTotal: number;
    items: Array<{ name: string; qty: number }>;
  }>;
  assert.equal(syncedList.length, 1);
  assert.equal(syncedList[0].id, 'BO-ROW-2');
  assert.equal(syncedList[0].customerName, 'ทู แมน อินเตอร์เทรด จำกัด');
  assert.equal(syncedList[0].items.length, 1);
  assert.equal(syncedList[0].items[0].name, 'ระดับน้ำแม่เหล็ก Pumpkin 24B-24"');
  assert.equal(syncedList[0].items[0].qty, 12);
  assert.equal(syncedList[0].grandTotal, 2442);

  // Edit existing row cleanly in-place
  const editRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: adminToken,
    clientId: 'browser-2',
    body: {
      id: 'BO-ROW-2',
      date: '2026-12-16',
      poNumber: 'PO-123-REV',
      customerId: '15-0210024',
      customerName: 'ทู แมน อินเตอร์เทรด จำกัด',
      customerAddress: 'กทม.',
      customerShipping: 'SSK',
      grandTotal: 2442,
      items: [
        {
          id: 'i1',
          code: '35-0014',
          name: 'ระดับน้ำแม่เหล็ก Pumpkin 24B-24"',
          unit: 'อัน',
          customPrice: 203.5,
          qty: 12,
          deliveryDate: '2026-12-16',
        },
      ],
    },
  });
  assert.equal(editRes.success, true);
  assert.equal(boSheet.rows.length, 2);
  assert.equal(boSheet.rows[1][5], 'PO-123-REV');
});

test('GAS Code.gs permanently deletes and clears audit logs with tombstones', () => {
  const { gas } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา'],
      ['P-1', 'ค้อน', '100'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234');

  gas.gasApiDispatch({
    method: 'PUT',
    path: '/api/products/prod-row-2',
    sessionToken: adminToken,
    body: { price: 110 },
  });
  gas.gasApiDispatch({
    method: 'PUT',
    path: '/api/products/prod-row-2',
    sessionToken: adminToken,
    body: { price: 120 },
  });

  const beforeRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  });
  const beforeLogs = beforeRes.auditLogs as Array<{ id: string }>;
  assert.equal(beforeLogs.length, 2);

  const delOneRes = gas.gasApiDispatch({
    method: 'DELETE',
    path: `/api/audit-logs/${encodeURIComponent(beforeLogs[1].id)}`,
    sessionToken: adminToken,
  });
  assert.equal(delOneRes.success, true);
  assert.equal((delOneRes.auditLogs as Array<{ id: string }>).length, 1);

  const afterOneRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  });
  assert.deepEqual(
    Array.from(afterOneRes.auditLogs as Array<{ id: string }>, (x) => x.id),
    [beforeLogs[0].id]
  );

  const clearRes = gas.gasApiDispatch({
    method: 'DELETE',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  });
  assert.equal(clearRes.success, true);
  assert.equal((clearRes.auditLogs as unknown[]).length, 0);

  const afterClearRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  });
  assert.equal((afterClearRes.auditLogs as unknown[]).length, 0);
});

test('GAS Web Push Relay fires on Price list edits without Supabase and exposes pushServerUrl in /api/sync', () => {
  const { gas, scriptProps, ss, urlFetchApp } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุภัณฑ์', 'หน่วย', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'หมวดหมู่'],
      ['P-1', 'ค้อน', '-', 'อัน', '100', '0%', '3%', '-', 'เครื่องมือ'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  scriptProps.set('PUSH_SERVER_URL', 'https://ssk-push.onrender.com/api/push');
  scriptProps.set('GAS_PUSH_SECRET', 'super-secret-token-1234');

  const adminToken = loginToken(gas, 'admin', '1234');
  const syncRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
  }) as { pushServerUrl?: string; [k: string]: unknown };
  assert.equal(syncRes.pushServerUrl, 'https://ssk-push.onrender.com');
  assert.equal(JSON.stringify(syncRes).includes('super-secret-token-1234'), false);

  const productSheet = ss.getSheetByName('Price list');
  gas.onSheetEditTrigger({
    source: ss,
    oldValue: '100',
    value: '125',
    range: {
      getSheet: () => productSheet,
      getRow: () => 2,
      getColumn: () => 5,
      getNumRows: () => 1,
      getNumColumns: () => 1,
    },
  });

  const pushCall = urlFetchApp._calls.find(
    (c) => c.url === 'https://ssk-push.onrender.com/api/push/gas-event'
  );
  assert.ok(pushCall, 'expected Web Push Relay request to /api/push/gas-event even without Supabase');
  const headers = (pushCall.options?.headers || {}) as Record<string, string>;
  assert.equal(headers['x-gas-webhook-secret'], 'super-secret-token-1234');
});

test('GAS Price list edits on ราคา, ส่วนลด, เงินสด record product_price audit logs with before/after values and deduplicate dual triggers', () => {
  const { gas, ss, sheets } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุภัณฑ์', 'หน่วย', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'หมวดหมู่'],
      ['P-100', 'ตะกั่วบัดกรี 60/40', '-', 'ม้วน', '43', 'net', '3%', '-', 'เชื่อม'],
      ['P-200', 'คีมตัดสายไฟ', '-', 'อัน', '120', '5%', '3%', '-', 'เครื่องมือ'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234');
  // Prime product cache via /api/sync so multi-cell diffs have before snapshots
  gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: adminToken });

  const productSheet = ss.getSheetByName('Price list');
  const rawRows = sheets.get('Price list')!.rows;

  // 1) Edit ราคา on P-100 via BOTH simple onEdit and installable onSheetEditTrigger (must log ONCE)
  rawRows[1][4] = '45';
  const priceEditEvent = {
    source: ss,
    oldValue: '43',
    value: '45',
    range: {
      getSheet: () => productSheet,
      getRow: () => 2,
      getColumn: () => 5,
      getNumRows: () => 1,
      getNumColumns: () => 1,
    },
  };
  gas.onEdit(priceEditEvent);
  gas.onSheetEditTrigger(priceEditEvent);

  // 2) Edit ส่วนลด on P-200 (cold cache fallback using e.oldValue)
  rawRows[2][5] = '10%';
  gas.onSheetEditTrigger({
    source: ss,
    oldValue: '5%',
    value: '10%',
    range: {
      getSheet: () => productSheet,
      getRow: () => 3,
      getColumn: () => 6,
      getNumRows: () => 1,
      getNumColumns: () => 1,
    },
  });

  // 3) Edit เงินสด on P-100 (cold cache fallback using e.oldValue)
  rawRows[1][6] = '0%';
  gas.onSheetEditTrigger({
    source: ss,
    oldValue: '3%',
    value: '0%',
    range: {
      getSheet: () => productSheet,
      getRow: () => 2,
      getColumn: () => 7,
      getNumRows: () => 1,
      getNumColumns: () => 1,
    },
  });

  // 4) Edit หมายเหตุ column -> should NOT add an audit entry
  rawRows[1][7] = 'หมายเหตุใหม่';
  gas.onSheetEditTrigger({
    source: ss,
    oldValue: '-',
    value: 'หมายเหตุใหม่',
    range: {
      getSheet: () => productSheet,
      getRow: () => 2,
      getColumn: () => 8,
      getNumRows: () => 1,
      getNumColumns: () => 1,
    },
  });

  const logsRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  }) as { auditLogs: Array<{ category: string; targetLabel: string; summary: string; actorName: string; actorRole: string; before: Record<string, unknown>; after: Record<string, unknown> }> };

  assert.equal(logsRes.auditLogs.length, 3);

  const cashLog = logsRes.auditLogs[0];
  assert.equal(cashLog.category, 'product_price');
  assert.equal(cashLog.targetLabel, '[P-100] ตะกั่วบัดกรี 60/40');
  assert.equal(cashLog.actorName, 'Google Sheets');
  assert.equal(cashLog.actorRole, 'Admin');
  assert.equal(cashLog.before.cashPercent, '3%');
  assert.equal(cashLog.after.cashPercent, '0%');
  assert.match(cashLog.summary, /เงินสด 3% → 0%/);

  const discLog = logsRes.auditLogs[1];
  assert.equal(discLog.category, 'product_price');
  assert.equal(discLog.targetLabel, '[P-200] คีมตัดสายไฟ');
  assert.equal(discLog.before.discount, '5%');
  assert.equal(discLog.after.discount, '10%');
  assert.match(discLog.summary, /ส่วนลด 5% → 10%/);

  const priceLog = logsRes.auditLogs[2];
  assert.equal(priceLog.category, 'product_price');
  assert.equal(priceLog.targetLabel, '[P-100] ตะกั่วบัดกรี 60/40');
  assert.equal(priceLog.before.price, 43);
  assert.equal(priceLog.after.price, 45);
  assert.match(priceLog.summary, /ราคา 43\.00 → 45\.00 ฿/);
});

test('GAS AuditLogs sheet tab persists over 10,000 entries without PropertiesService 9KB truncation and migrates legacy logs', () => {
  const { gas, scriptProps, sheets } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุภัณฑ์', 'หน่วย', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'หมวดหมู่'],
      ['P-1', 'ค้อน', '-', 'อัน', '100', '0%', '3%', '-', 'เครื่องมือ'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  // Seed legacy PropertiesService log entry (old ~10-item cap storage)
  scriptProps.set(
    'GAS_AUDIT_LOGS',
    JSON.stringify([
      {
        id: 'audit-legacy-1',
        category: 'product_price',
        action: 'updated',
        targetType: 'product',
        targetId: 'P-OLD',
        targetLabel: '[P-OLD] สินค้าเดิม',
        summary: 'แก้ไขราคา 10.00 → 20.00 ฿',
        actorUsername: 'google-sheets',
        actorName: 'Google Sheets',
        actorRole: 'Admin',
        before: { code: 'P-OLD', name: 'สินค้าเดิม', unit: 'อัน', price: 10, discount: '0%', cashPercent: '3%' },
        after: { code: 'P-OLD', name: 'สินค้าเดิม', unit: 'อัน', price: 20, discount: '0%', cashPercent: '3%' },
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  );

  const adminToken = loginToken(gas, 'admin', '1234');

  // Reading audit logs automatically migrates legacy entry into AuditLogs sheet tab and clears legacy property
  const migratedRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  }) as { auditLogs: Array<{ id: string }> };
  assert.equal(migratedRes.auditLogs.length, 1);
  assert.equal(migratedRes.auditLogs[0].id, 'audit-legacy-1');
  assert.equal(scriptProps.has('GAS_AUDIT_LOGS'), false);
  assert.ok(sheets.has('AuditLogs'), 'expected AuditLogs tab to be auto-created');

  // Seed 10,050 additional rows directly into AuditLogs tab to confirm >10,000 retrieval & ordering
  const auditSheet = sheets.get('AuditLogs')!;
  const baseMs = Date.parse('2026-01-02T00:00:00.000Z');
  for (let i = 0; i < 10050; i++) {
    auditSheet.rows.push([
      `audit-bulk-${i}`,
      new Date(baseMs + i * 1000).toISOString(),
      'product_price',
      'updated',
      'product',
      `P-${i}`,
      `[P-${i}] สินค้าทดสอบ ${i}`,
      'แก้ไขราคา 10.00 → 15.00 ฿',
      'google-sheets',
      'Google Sheets',
      'Admin',
      JSON.stringify({ price: 10, discount: '0%', cashPercent: '3%' }),
      JSON.stringify({ price: 15, discount: '0%', cashPercent: '3%' }),
      '',
    ]);
  }

  const bulkRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/audit-logs',
    sessionToken: adminToken,
  }) as { auditLogs: Array<{ id: string }> };
  assert.equal(bulkRes.auditLogs.length, 10051);
  assert.equal(bulkRes.auditLogs[0].id, 'audit-bulk-10049');
  assert.equal(bulkRes.auditLogs[10050].id, 'audit-legacy-1');
});

test('GAS Code.gs persists, updates, clears, hashes internalNote and omits it for legacy sheets without the column', () => {
  const { gas, sheets, cacheMap } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา'],
      ['P-1', 'ค้อน', '100'],
    ],
    QuotationHistory: [
      [
        'เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่',
        'เบอร์โทร', 'การขนส่ง', 'รวมเป็นเงินสุทธิ', 'ข้อมูลสินค้า(JSON)',
        'เลขผู้เสียภาษี', 'คิดVAT', 'ยืนราคา(วัน)', 'เงื่อนไขชำระ', 'หมายเหตุเอกสาร',
        'ผู้ดูแล', 'เบอร์โทรผู้ดูแล', 'สาขา',
      ],
      [
        'QT6912001', '1 ธ.ค. 2569', 'C-1', 'ร้านเดิม', 'กทม.',
        '081-111-1111', 'SSK', '100', '[]',
        '', 'FALSE', '30', '30', 'หมายเหตุลูกค้า',
        '', '', '',
      ],
    ],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234', 'c1');

  // 1) Legacy sheet WITHOUT 'หมายเหตุภายใน' column must omit internalNote property
  const legacySync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: adminToken,
    clientId: 'c1',
  });
  const legacyQuote = (legacySync.quotations as Array<Record<string, unknown>>).find(
    (q) => q.quoteNumber === 'QT6912001'
  );
  assert.ok(legacyQuote);
  assert.equal(Object.prototype.hasOwnProperty.call(legacyQuote, 'internalNote'), false);

  // 2) Saving a quotation with internalNote auto-adds 'หมายเหตุภายใน' header and persists the note
  const saveRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    clientId: 'c1',
    body: {
      expectNew: true,
      quoteNumber: 'QT6912002',
      customerName: 'ร้านทดสอบโน้ต',
      grandTotal: 100,
      note: 'แสดงบน A4',
      internalNote: 'ลดพิเศษลูกค้าประจำ · นัดส่งศุกร์',
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 1, customPrice: 100 }],
    },
  });
  assert.equal(saveRes.success, true);
  assert.equal(
    (saveRes.quotation as { internalNote?: string }).internalNote,
    'ลดพิเศษลูกค้าประจำ · นัดส่งศุกร์'
  );
  assert.ok(sheets.get('QuotationHistory')!.rows[0].includes('หมายเหตุภายใน'));
  const hashWithNote = (saveRes.hashes as { quotations?: string }).quotations;
  assert.ok(hashWithNote);

  // 3) After cache clear (fresh sheet read), internalNote comes back intact
  cacheMap.clear();
  const afterSaveSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: adminToken,
    clientId: 'c2',
  });
  const fetchedQuote = (afterSaveSync.quotations as Array<Record<string, unknown>>).find(
    (q) => q.quoteNumber === 'QT6912002'
  );
  assert.ok(fetchedQuote);
  assert.equal(fetchedQuote.internalNote, 'ลดพิเศษลูกค้าประจำ · นัดส่งศุกร์');

  // 4) Updating ONLY internalNote changes the sync hash and persists after cache clear
  const updateRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    clientId: 'c1',
    body: {
      expectNew: false,
      quoteNumber: 'QT6912002',
      customerName: 'ร้านทดสอบโน้ต',
      grandTotal: 100,
      note: 'แสดงบน A4',
      internalNote: 'อัปเดตโน้ตใหม่',
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 1, customPrice: 100 }],
    },
  });
  assert.equal(updateRes.success, true);
  const hashUpdated = (updateRes.hashes as { quotations?: string }).quotations;
  assert.notEqual(hashUpdated, hashWithNote);

  // 5) Clearing internalNote to '' persists explicit empty string property so clients clear it
  const clearRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    clientId: 'c1',
    body: {
      expectNew: false,
      quoteNumber: 'QT6912002',
      customerName: 'ร้านทดสอบโน้ต',
      grandTotal: 100,
      note: 'แสดงบน A4',
      internalNote: '',
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 1, customPrice: 100 }],
    },
  });
  assert.equal(clearRes.success, true);
  cacheMap.clear();
  const afterClearSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: adminToken,
    clientId: 'c2',
  });
  const clearedQuote = (afterClearSync.quotations as Array<Record<string, unknown>>).find(
    (q) => q.quoteNumber === 'QT6912002'
  );
  assert.ok(clearedQuote);
  assert.equal(Object.prototype.hasOwnProperty.call(clearedQuote, 'internalNote'), true);
  assert.equal(clearedQuote.internalNote, '');
});

test('GAS backorder Drive image sync uploads multiple images, omits images on legacy sheet, trashes removed image on update, and trashes all on delete', () => {
  const { gas, sheets, cacheMap, driveApp } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status', 'เบอร์โทร'],
      ['admin', '1234', 'Super Admin', 'Admin', 'Active', ''],
    ],
    'รายการค้างส่ง': [
      [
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
      ],
      [
        'BO-LEGACY-1',
        '2026-12-20',
        'PO-OLD',
        'C1',
        'ร้านเก่า',
        '',
        '',
        100,
        '[]',
        'เก่า',
        'ค้างส่ง',
        'admin',
        '2026-12-20T00:00:00Z',
        'สำนักงานใหญ่',
      ],
    ],
  });

  const adminToken = loginToken(gas, 'admin', '1234', 'c1');

  // 1) Legacy sheet without 'รูปภาพ' column omits `images` key so client images are never wiped
  const initialSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: adminToken,
    clientId: 'c1',
  });
  const legacyBo = (initialSync.backorders as Array<Record<string, unknown>>).find(
    (b) => b.id === 'BO-LEGACY-1'
  );
  assert.ok(legacyBo);
  assert.equal(Object.prototype.hasOwnProperty.call(legacyBo, 'images'), false);

  // 2) setupBackorderDriveFolder creates SSK_Backorder_Images folder once
  const folderRes = gas.setupBackorderDriveFolder();
  assert.equal(folderRes.success, true);
  assert.equal(folderRes.folderName, 'SSK_Backorder_Images');
  assert.equal(driveApp._folders.length, 1);

  // 3) Saving a backorder with 2 data URL images auto-adds 'รูปภาพ' header & uploads both to Drive folder
  const img1 = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const img2 = 'data:image/png;base64,iVBORw0KGgo=';
  const saveRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: adminToken,
    clientId: 'c1',
    body: {
      id: 'BO-DRIVE-1',
      date: '2026-12-24',
      poNumber: 'PO-IMG-99',
      customerName: 'ร้านทดสอบรูป Drive',
      grandTotal: 500,
      images: [img1, img2],
      items: [{ id: '1', code: 'P-1', name: 'สินค้าทดสอบ', qty: 1, customPrice: 500 }],
    },
  });
  assert.equal(saveRes.success, true);
  const headers = sheets.get('รายการค้างส่ง')!.rows[0];
  assert.ok(headers.includes('รูปภาพ'));
  assert.equal(driveApp._files.length, 2);
  assert.equal(driveApp._files[0].folderId, folderRes.folderId);
  assert.equal(driveApp._files[1].folderId, folderRes.folderId);
  assert.equal(driveApp._files[0].access, 'ANYONE_WITH_LINK');
  const savedBo = saveRes.backorder as { id: string; images: string[] };
  assert.equal(savedBo.images.length, 2);
  assert.ok(savedBo.images[0].startsWith('https://drive.google.com/thumbnail?id='));
  assert.equal((saveRes.driveSync as { uploaded: number; trashed: number }).uploaded, 2);

  // 4) Reload after cache clear returns Drive URLs cleanly
  cacheMap.clear();
  const afterSaveSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?fresh=1',
    sessionToken: adminToken,
    clientId: 'c2',
  });
  const syncedBo = (afterSaveSync.backorders as Array<{ id: string; images: string[] }>).find(
    (b) => b.id === 'BO-DRIVE-1'
  );
  assert.ok(syncedBo);
  assert.deepEqual(syncedBo.images, savedBo.images);

  // 5) Removing 1 image on update automatically trashes ONLY the removed Drive file
  const updateRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: adminToken,
    clientId: 'c1',
    body: {
      id: 'BO-DRIVE-1',
      date: '2026-12-24',
      poNumber: 'PO-IMG-99',
      customerName: 'ร้านทดสอบรูป Drive',
      grandTotal: 500,
      images: [savedBo.images[0]],
      items: [{ id: '1', code: 'P-1', name: 'สินค้าทดสอบ', qty: 1, customPrice: 500 }],
    },
  });
  assert.equal(updateRes.success, true);
  assert.equal((updateRes.driveSync as { uploaded: number; trashed: number }).trashed, 1);
  assert.equal(driveApp._files[0].trashed, false);
  assert.equal(driveApp._files[1].trashed, true);

  // 6) Deleting the backorder automatically trashes all remaining Drive images
  const delRes = gas.gasApiDispatch({
    method: 'DELETE',
    path: '/api/backorders/BO-DRIVE-1',
    sessionToken: adminToken,
    clientId: 'c1',
  });
  assert.equal(delRes.success, true);
  assert.equal(delRes.trashedDriveFiles, 1);
  assert.equal(driveApp._files[0].trashed, true);
  assert.equal(driveApp._files[1].trashed, true);
});

test('GAS Code.gs enforces signed session tokens, per-Sale data isolation, cascade owner reassignment, and Super Admin-only notification deletion', () => {
  const { gas } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'ราคา'],
      ['P-1', 'ค้อน', '100'],
    ],
    QuotationHistory: [
      [
        'เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ',
        'ข้อมูลสินค้า(JSON)', 'เจ้าของข้อมูล (Username)', 'ผู้สร้าง (Username)',
      ],
      ['QT-LEGACY', '10 ธ.ค. 2569', 'CUST-OLD', 'ร้านเก่าไม่มีเจ้าของ', '500', '[]', '', ''],
    ],
    ลูกค้า: [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เบอร์โทร', 'เจ้าของข้อมูล (Username)'],
      ['CUST-OLD', 'ร้านเก่าไม่มีเจ้าของ', 'กทม.', '02-000-0000', ''],
    ],
    รายการค้างส่ง: [
      [
        'รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า',
        'ยอดรวม', 'ข้อมูลสินค้า(JSON)', 'สถานะ', 'เจ้าของข้อมูล (Username)',
      ],
      ['BO-OLD', '2026-12-10', 'PO-OLD', 'CUST-OLD', 'ร้านเก่าไม่มีเจ้าของ', '500', '[]', 'ค้างส่ง', ''],
    ],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['super1', '1234', 'Super Admin', 'ซูเปอร์แอดมิน', 'Active'],
      ['admin1', '1234', 'Admin', 'แอดมิน', 'Active'],
      ['saleA', '123', 'Sale', 'เซลล์เอ', 'Active'],
      ['saleB', '123', 'Sale', 'เซลล์บี', 'Active'],
    ],
  });

  // 1) Unsigned / tampered session tokens fail with 401
  assert.equal(gas.gasApiDispatch({ method: 'GET', path: '/api/sync', username: 'saleA' }).status, 401);
  assert.equal(gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: 'ssk1.bad.token' }).status, 401);

  const superToken = loginToken(gas, 'super1', '1234', 's1');
  const adminToken = loginToken(gas, 'admin1', '1234', 'a1');
  const saleAToken = loginToken(gas, 'saleA', '123', 'sa1');
  const saleBToken = loginToken(gas, 'saleB', '123', 'sb1');

  // 2) Legacy unowned data visible ONLY to Admin / Super Admin, hidden from Sale A & Sale B
  const adminSync0 = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: adminToken });
  assert.equal((adminSync0.customers as unknown[]).length, 1);
  assert.equal((adminSync0.quotations as unknown[]).length, 1);
  assert.equal((adminSync0.backorders as unknown[]).length, 1);

  const saleASync0 = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleAToken });
  assert.equal((saleASync0.customers as unknown[]).length, 0);
  assert.equal((saleASync0.quotations as unknown[]).length, 0);
  assert.equal((saleASync0.backorders as unknown[]).length, 0);
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: '/api/quotations/QT-LEGACY', sessionToken: saleAToken }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: '/api/backorders/BO-OLD', sessionToken: saleAToken }).status,
    403
  );

  // 3) Sale A creates a customer & quotation -> auto-owned by saleA; createdBy stays saleA forever
  const createCustA = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: saleAToken,
    body: { code: 'CUST-A1', name: 'ร้านเอหนึ่ง' },
  });
  assert.equal(createCustA.success, true);
  const custA = createCustA.customer as { id: string; code: string; ownerUsername?: string };
  assert.equal(custA.ownerUsername, 'saleA');

  const createQuoteA = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: saleAToken,
    body: {
      expectNew: true,
      quoteNumber: 'QT-A001',
      customerId: custA.id,
      customerName: custA.code ? 'ร้านเอหนึ่ง' : 'ร้านเอหนึ่ง',
      grandTotal: 1000,
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 10, customPrice: 100 }],
    },
  });
  assert.equal(createQuoteA.success, true);
  const quoteA = createQuoteA.quotation as { quoteNumber: string; ownerUsername?: string; createdBy?: string };
  assert.equal(quoteA.ownerUsername, 'saleA');
  assert.equal(quoteA.createdBy, 'saleA');

  // Admin creates a backorder for CUST-A1 -> Sale A sees it, Sale B does NOT
  const createBoA = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/backorders',
    sessionToken: adminToken,
    body: {
      id: 'BO-A1',
      poNumber: 'PO-A1',
      customerId: custA.id,
      customerName: 'ร้านเอหนึ่ง',
      grandTotal: 500,
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 5 }],
    },
  });
  assert.equal(createBoA.success, true);

  // Admin edits QT-A001 trying to tamper createdBy -> createdBy stays 'saleA'
  const editQuoteAByAdmin = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    body: {
      expectNew: false,
      quoteNumber: 'QT-A001',
      customerId: custA.id,
      customerName: 'ร้านเอหนึ่ง',
      createdBy: 'admin1',
      grandTotal: 1200,
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 12, customPrice: 100 }],
    },
  });
  assert.equal(editQuoteAByAdmin.success, true);
  assert.equal((editQuoteAByAdmin.quotation as { createdBy?: string }).createdBy, 'saleA');

  // 4) Sale B cannot see or access Sale A's customer, quotation, or backorder
  const saleBSync = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleBToken });
  assert.equal((saleBSync.customers as unknown[]).length, 0);
  assert.equal((saleBSync.quotations as unknown[]).length, 0);
  assert.equal((saleBSync.backorders as unknown[]).length, 0);
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: `/api/customers/${encodeURIComponent(custA.id)}`, sessionToken: saleBToken }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: '/api/quotations/QT-A001', sessionToken: saleBToken }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({ method: 'GET', path: '/api/backorders/BO-A1', sessionToken: saleBToken }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({ method: 'DELETE', path: '/api/quotations/QT-A001', sessionToken: saleBToken }).status,
    403
  );

  // 5) Sale cannot call bulk-assign-owner (403); Admin CAN and cascades customer/quotation/backorder
  assert.equal(
    gas.gasApiDispatch({
      method: 'POST',
      path: '/api/customers/bulk-assign-owner',
      sessionToken: saleAToken,
      body: { customerIds: ['cust-row-2'], ownerUsername: 'saleB' },
    }).status,
    403
  );
  const bulkMove = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: adminToken,
    body: { customerIds: ['cust-row-2', custA.id], ownerUsername: 'saleB' },
  });
  assert.equal(bulkMove.success, true);
  assert.equal(bulkMove.assignedCount, 2);

  // Sale B now sees both moved customers, QT-LEGACY, QT-A001, BO-OLD, and BO-A1
  const saleBSyncAfter = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleBToken });
  assert.equal((saleBSyncAfter.customers as unknown[]).length, 2);
  assert.equal((saleBSyncAfter.quotations as unknown[]).length, 2);
  assert.equal((saleBSyncAfter.backorders as unknown[]).length, 2);

  // Sale A still sees QT-A001 (createdBy === 'saleA') and can delete own created quotation with audit log
  const saleASyncAfterMove = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleAToken });
  assert.equal((saleASyncAfterMove.customers as unknown[]).length, 0);
  assert.equal((saleASyncAfterMove.quotations as Array<{ quoteNumber: string }>).map((q) => q.quoteNumber).includes('QT-A001'), true);
  assert.equal((saleASyncAfterMove.backorders as unknown[]).length, 0);

  const saleADelOwn = gas.gasApiDispatch({
    method: 'DELETE',
    path: '/api/quotations/QT-A001',
    sessionToken: saleAToken,
  });
  assert.equal(saleADelOwn.success, true);

  // 6) Notification deletion restricted strictly to Super Admin (403 for Admin and Sale); all can mark read
  const saleASyncNotifs = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: saleAToken });
  const saleANotifs = saleASyncNotifs.notifications as Array<{ id: string }>;
  assert.ok(saleANotifs.length >= 1);
  // Sale A should NOT see admin/user notifications about saleB's move or another user's private records
  assert.equal(
    gas.gasApiDispatch({
      method: 'POST',
      path: `/api/notifications/${encodeURIComponent(saleANotifs[0].id)}/read`,
      sessionToken: saleAToken,
    }).success,
    true
  );

  const adminSyncNotifs = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: adminToken });
  const firstNotifId = (adminSyncNotifs.notifications as Array<{ id: string }>)[0].id;

  assert.equal(
    gas.gasApiDispatch({
      method: 'DELETE',
      path: `/api/notifications/${encodeURIComponent(firstNotifId)}`,
      sessionToken: adminToken,
    }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({
      method: 'DELETE',
      path: '/api/notifications',
      sessionToken: adminToken,
    }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({
      method: 'DELETE',
      path: `/api/notifications/${encodeURIComponent(firstNotifId)}`,
      sessionToken: saleAToken,
    }).status,
    403
  );
  assert.equal(
    gas.gasApiDispatch({
      method: 'DELETE',
      path: '/api/notifications',
      sessionToken: saleAToken,
    }).status,
    403
  );

  // Super Admin deletes one, then clears all
  const superDelOne = gas.gasApiDispatch({
    method: 'DELETE',
    path: `/api/notifications/${encodeURIComponent(firstNotifId)}`,
    sessionToken: superToken,
  });
  assert.equal(superDelOne.success, true);

  const superClearAll = gas.gasApiDispatch({
    method: 'DELETE',
    path: '/api/notifications',
    sessionToken: superToken,
  });
  assert.equal(superClearAll.success, true);
  assert.equal((superClearAll.notifications as unknown[]).length, 0);
});

test('bulk-assign-owner heals stale payment-term validation on column I while keeping real paymentTerm validation intact', () => {
  const paymentRule = makeListValidationRule(['90', '30', '30', 'เงินสด']);
  const customerRows: unknown[][] = [
    ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)'],
    ['C-1', 'ร้าน 1', '', '', '', '', '30', '', ''],
    ['C-2', 'ร้าน 2', '', '', '', '', '30', '', ''],
    ['C-3', 'ร้าน 3', '', '', '', '', '90', '', ''],
    ['C-4', 'ร้าน 4', '', '', '', '', 'เงินสด', '', ''],
    ['C-5', 'ร้าน 5', '', '', '', '', '30', '', ''],
    ['C-6', 'ร้าน 6', '', '', '', '', '30', '', ''],
    ['C-7', 'ร้าน 7', '', '', '', '', '90', '', ''],
  ];

  const { gas, sheets } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'Sale A', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': customerRows,
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ']],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });

  const custSheet = sheets.get('ลูกค้า')!;
  // Real paymentTerm validation on col G (7) + stale copied validation on col I (9) including cell I8
  for (let r = 2; r <= 8; r++) {
    custSheet.validations.set(`${r}:7`, paymentRule);
    custSheet.validations.set(`${r}:9`, paymentRule);
  }

  const adminToken = loginToken(gas, 'admin', '1234');
  const res = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: adminToken,
    body: { customerIds: ['cust-row-8'], ownerUsername: 'saleA' },
  });
  assert.equal(res.success, true);
  assert.equal(res.assignedCount, 1);
  assert.equal(custSheet.rows[7][8], 'saleA');
  // Stale payment validation on col I was cleared
  assert.equal(custSheet.validations.has('8:9'), false);
  // Real payment validation on col G is strictly preserved
  assert.equal(custSheet.validations.has('8:7'), true);
});

test('bulk-assign-owner appends ownerUsername header to I1 and clears stale payment-term validation on I8', () => {
  const paymentRule = makeListValidationRule(['90', '30', '30', 'เงินสด']);
  const customerRows: unknown[][] = [
    ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา'],
    ['C-1', 'ร้าน 1', '', '', '', '', '30', ''],
    ['C-2', 'ร้าน 2', '', '', '', '', '30', ''],
    ['C-3', 'ร้าน 3', '', '', '', '', '90', ''],
    ['C-4', 'ร้าน 4', '', '', '', '', 'เงินสด', ''],
    ['C-5', 'ร้าน 5', '', '', '', '', '30', ''],
    ['C-6', 'ร้าน 6', '', '', '', '', '30', ''],
    ['C-7', 'ร้าน 7', '', '', '', '', '60', ''],
  ];

  const { gas, sheets } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'Sale A', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': customerRows,
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ']],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });

  const custSheet = sheets.get('ลูกค้า')!;
  for (let r = 2; r <= 8; r++) {
    custSheet.validations.set(`${r}:9`, paymentRule);
  }
  // Row 8 paymentTerm is '60' which isn't in ['90','30','30','เงินสด']; single-column update avoids touching unrelated cols
  custSheet.validations.set('8:7', paymentRule);

  const adminToken = loginToken(gas, 'admin', '1234');
  const res = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: adminToken,
    body: { customerIds: ['cust-row-8'], ownerUsername: 'saleA' },
  });
  assert.equal(res.success, true);
  assert.equal(custSheet.rows[0][8], 'เจ้าของข้อมูล (Username)');
  assert.equal(custSheet.rows[7][8], 'saleA');
  assert.equal(custSheet.rows[7][6], '60');
  assert.equal(custSheet.validations.has('8:7'), true);
});

test('bulk-assign-owner does not touch column I when paymentTerm is in column I and appends ownerUsername to column J', () => {
  const paymentRule = makeListValidationRule(['90', '30', '30', 'เงินสด']);
  const customerRows: unknown[][] = [
    ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'สาขา', 'หมายเหตุเดิม', 'เงื่อนไขชำระ'],
    ['C-1', 'ร้าน 1', '', '', '', '', '', '', '30'],
    ['C-2', 'ร้าน 2', '', '', '', '', '', '', '30'],
    ['C-3', 'ร้าน 3', '', '', '', '', '', '', '90'],
    ['C-4', 'ร้าน 4', '', '', '', '', '', '', 'เงินสด'],
    ['C-5', 'ร้าน 5', '', '', '', '', '', '', '30'],
    ['C-6', 'ร้าน 6', '', '', '', '', '', '', '30'],
    ['C-7', 'ร้าน 7', '', '', '', '', '', '', '60'],
  ];

  const { gas, sheets } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'Sale A', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': customerRows,
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ']],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });

  const custSheet = sheets.get('ลูกค้า')!;
  for (let r = 2; r <= 8; r++) {
    custSheet.validations.set(`${r}:9`, paymentRule);
  }

  const adminToken = loginToken(gas, 'admin', '1234');
  const res = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: adminToken,
    body: { customerIds: ['cust-row-8'], ownerUsername: 'saleA' },
  });
  assert.equal(res.success, true);
  assert.equal(custSheet.rows[0][8], 'เงื่อนไขชำระ');
  assert.equal(custSheet.rows[0][9], 'เจ้าของข้อมูล (Username)');
  assert.equal(custSheet.rows[7][8], '60');
  assert.equal(custSheet.rows[7][9], 'saleA');
  assert.equal(custSheet.validations.has('8:9'), true);
});

test('bulk-assign-owner avoids hijacking a blank-header column containing payment-term values and preserves username dropdowns', () => {
  const paymentRule = makeListValidationRule(['90', '30', '30', 'เงินสด']);
  const customerRows: unknown[][] = [
    ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', ''],
    ['C-1', 'ร้าน 1', '', '', '', '', '30', '', '90'],
    ['C-2', 'ร้าน 2', '', '', '', '', '30', '', '30'],
  ];

  const env1 = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'Sale A', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': customerRows,
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ']],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });
  const sheet1 = env1.sheets.get('ลูกค้า')!;
  sheet1.validations.set('2:9', paymentRule);
  sheet1.validations.set('3:9', paymentRule);
  const token1 = loginToken(env1.gas, 'admin', '1234');
  const res1 = env1.gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: token1,
    body: { customerIds: ['cust-row-2'], ownerUsername: 'saleA' },
  });
  assert.equal(res1.success, true);
  assert.equal(sheet1.rows[0][8], '');
  assert.equal(sheet1.rows[1][8], '90');
  assert.equal(sheet1.validations.has('2:9'), true);
  assert.equal(sheet1.rows[0][9], 'เจ้าของข้อมูล (Username)');
  assert.equal(sheet1.rows[1][9], 'saleA');

  // Genuine username dropdown rule is preserved
  const userDropdown = makeListValidationRule(['saleA', 'saleB']);
  const env2 = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'Sale A', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)'],
      ['C-1', 'ร้าน 1', '', '', '', '', '30', '', ''],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ']],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });
  const sheet2 = env2.sheets.get('ลูกค้า')!;
  sheet2.validations.set('2:9', userDropdown);
  const token2 = loginToken(env2.gas, 'admin', '1234');
  const res2 = env2.gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: token2,
    body: { customerIds: ['cust-row-2'], ownerUsername: 'saleA' },
  });
  assert.equal(res2.success, true);
  assert.equal(sheet2.rows[1][8], 'saleA');
  assert.equal(sheet2.validations.has('2:9'), true);
});

test('GAS enforces owner filter authorization on GET /api/customers and GET /api/sync and returns inactive assignable users', () => {
  const { gas } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['super', '1234', 'Super Admin', 'Super', 'Active'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'สมชาย', 'Active'],
      ['saleB', '123', 'Sale', 'สมชาย', 'Active'],
      ['saleOld', '123', 'Sale', 'อดีตเซลส์', 'Inactive'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)'],
      ['C-A', 'ร้าน A', '', '', '', '', '30', '', 'saleA'],
      ['C-B', 'ร้าน B', '', '', '', '', '30', '', 'saleB'],
      ['C-OLD', 'ร้านเก่า', '', '', '', '', '30', '', 'saleOld'],
      ['C-NONE', 'ร้านไม่มีเจ้าของ', '', '', '', '', '30', '', ''],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ']],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });

  const adminToken = loginToken(gas, 'admin', '1234');
  const saleAToken = loginToken(gas, 'saleA', '123');

  // Admin sync includes inactive users with status in assignableUsers
  const adminSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: adminToken,
  });
  assert.equal(adminSync.success, true);
  const assignable = adminSync.assignableUsers as Array<{ username: string; status: string }>;
  assert.equal(assignable.find((u) => u.username === 'saleOld')?.status, 'Inactive');

  // Admin filters by username (case-insensitive) and unassigned
  const bySaleB = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/customers?owner=SALEB',
    sessionToken: adminToken,
  });
  assert.equal(bySaleB.success, true);
  assert.deepEqual(Array.from((bySaleB.customers as Array<{ code: string }>).map((c) => c.code)), ['C-B']);

  const byUnassigned = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/customers?owner=__unassigned__',
    sessionToken: adminToken,
  });
  assert.equal(byUnassigned.success, true);
  assert.deepEqual(Array.from((byUnassigned.customers as Array<{ code: string }>).map((c) => c.code)), ['C-NONE']);

  // Display name must not match
  const byDisplayName = gas.gasApiDispatch({
    method: 'GET',
    path: `/api/customers?owner=${encodeURIComponent('สมชาย')}`,
    sessionToken: adminToken,
  });
  assert.equal(byDisplayName.success, true);
  assert.deepEqual(Array.from(byDisplayName.customers as unknown[]), []);

  // Sale calling GET /api/customers without owner param sees own only
  const saleOwn = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/customers',
    sessionToken: saleAToken,
  });
  assert.equal(saleOwn.success, true);
  assert.deepEqual(Array.from((saleOwn.customers as Array<{ code: string }>).map((c) => c.code)), ['C-A']);

  // Sale attempting owner query on /api/customers or /api/sync is rejected with 403
  const saleCrossCust = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/customers?owner=saleB',
    sessionToken: saleAToken,
  });
  assert.equal(saleCrossCust.success, false);
  assert.equal(saleCrossCust.status, 403);

  const saleCrossSync = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync?owner=__unassigned__',
    sessionToken: saleAToken,
  });
  assert.equal(saleCrossSync.success, false);
  assert.equal(saleCrossSync.status, 403);
});

test('GAS POST /api/customers cascades owner changes to quotations and backorders, heals stale payment validation, refreshes Users cache on miss, and rejects unknown owner', () => {
  const { gas, sheets } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['saleA', '123', 'Sale', 'Sale A', 'Active'],
      ['saleB', '123', 'Sale', 'Sale B', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)'],
      ['19-7670002', 'ประเสริฐ การค้า 2002 จำกัด', 'ภูเก็ต', '', '', '', '90', 'ราไวย์', ''],
    ],
    QuotationHistory: [
      ['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เบอร์โทร', 'การขนส่ง', 'รวมเป็นเงินสุทธิ', 'ข้อมูลสินค้า(JSON)', 'เลขผู้เสียภาษี', 'คิดVAT', 'ยืนราคา(วัน)', 'เงื่อนไขชำระ', 'หมายเหตุเอกสาร', 'ผู้ดูแล', 'เบอร์โทรผู้ดูแล', 'สาขา', 'หมายเหตุภายใน', 'เจ้าของข้อมูล (Username)', 'ผู้สร้าง (Username)'],
      ['QT6912021', '2026-12-26', '19-7670002', 'ประเสริฐ การค้า 2002 จำกัด', '', '', '', 599.39, '[]', '', 'TRUE', '30', '90', '', '', '', 'ราไวย์', '', '', 'admin'],
    ],
    'รายการค้างส่ง': [
      ['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'การขนส่ง', 'ยอดรวม', 'ข้อมูลสินค้า(JSON)', 'หมายเหตุ', 'สถานะ', 'ผู้บันทึก', 'อัปเดตล่าสุด', 'สาขา', 'รูปภาพ', 'เจ้าของข้อมูล (Username)'],
      ['BO-001', '2026-12-26', 'PO-1', '19-7670002', 'ประเสริฐ การค้า 2002 จำกัด', '', '', 599.39, '[]', '', 'รอดำเนินการ', 'admin', '', 'ราไวย์', '', ''],
    ],
  });

  // Put stale payment-term Data Validation on customer owner column I2 (row 2, col 9)
  const custSheet = sheets.get('ลูกค้า')!;
  custSheet.validations.set('2:9', makeListValidationRule(['เงินสด', '30', '60', '90']));

  const adminToken = loginToken(gas, 'admin', '1234');

  // 1. Unknown owner must return 400 (never silently blank)
  const badOwner = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: adminToken,
    body: {
      id: 'cust-row-2',
      code: '19-7670002',
      name: 'ประเสริฐ การค้า 2002 จำกัด',
      ownerUsername: 'ghost_user',
      compactResponse: true,
    },
  });
  assert.equal(badOwner.success, false);
  assert.equal(badOwner.status, 400);

  // 2. Add a brand-new user directly to the Users sheet while Users cache is still warm (60s TTL)
  sheets.get('Users')!.rows.push(['Sale03', '123', 'Sale', 'ธนัช', 'Active']);

  // 3. Assign customer owner to Sale03 via Edit Customer (POST /api/customers) with compactResponse: true
  const assignRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: adminToken,
    body: {
      id: 'cust-row-2',
      code: '19-7670002',
      name: 'ประเสริฐ การค้า 2002 จำกัด',
      branch: 'ราไวย์',
      paymentTerm: '90',
      ownerUsername: 'sale03',
      compactResponse: true,
    },
  });
  assert.equal(assignRes.success, true);
  assert.equal(assignRes.ownerChanged, true);
  assert.equal(assignRes.updatedQuotationsCount, 1);
  assert.equal(assignRes.updatedBackordersCount, 1);
  assert.equal((assignRes.customer as { ownerUsername?: string }).ownerUsername, 'Sale03');
  assert.equal(custSheet.rows[1][8], 'Sale03');
  assert.equal(sheets.get('QuotationHistory')!.rows[1][18], 'Sale03');
  assert.equal(sheets.get('รายการค้างส่ง')!.rows[1][15], 'Sale03');
  assert.equal(custSheet.validations.has('2:9'), false);
  assert.equal((assignRes.quotations as Array<{ ownerUsername?: string }>)[0]?.ownerUsername, 'Sale03');
  assert.equal((assignRes.backorders as Array<{ ownerUsername?: string }>)[0]?.ownerUsername, 'Sale03');

  // 4. Clearing ownerUsername cascades clearing to quotation & backorder rows
  const clearRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: adminToken,
    body: {
      id: 'cust-row-2',
      code: '19-7670002',
      name: 'ประเสริฐ การค้า 2002 จำกัด',
      ownerUsername: '',
      compactResponse: true,
    },
  });
  assert.equal(clearRes.success, true);
  assert.equal(clearRes.ownerChanged, true);
  assert.equal(clearRes.updatedQuotationsCount, 1);
  assert.equal(clearRes.updatedBackordersCount, 1);
  assert.equal(custSheet.rows[1][8], '');
  assert.equal(sheets.get('QuotationHistory')!.rows[1][18], '');
  assert.equal(sheets.get('รายการค้างส่ง')!.rows[1][15], '');
});

test('GAS bulk-assign-owner falls back to customerRefs.code when Express ID differs without colliding same-name branches', () => {
  const { gas, sheets } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['Sale03', '123', 'Sale', 'ธนัช', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)'],
      ['19-7670001', 'ประเสริฐ การค้า 2002 จำกัด', 'ภูเก็ต', '', '', '', '90', 'เมือง', ''],
      ['19-7670002', 'ประเสริฐ การค้า 2002 จำกัด', 'ภูเก็ต', '', '', '', '90', 'ราไวย์', ''],
    ],
    QuotationHistory: [
      ['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ยอดสุทธิ', 'เจ้าของข้อมูล (Username)', 'ผู้สร้าง (Username)'],
      ['QT-A', '2026-12-26', '19-7670001', 'ประเสริฐ การค้า 2002 จำกัด', 100, '', 'admin'],
      ['QT-B', '2026-12-26', '19-7670002', 'ประเสริฐ การค้า 2002 จำกัด', 200, '', 'admin'],
    ],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'เจ้าของข้อมูล (Username)']],
  });

  const adminToken = loginToken(gas, 'admin', '1234');
  const bulkRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers/bulk-assign-owner',
    sessionToken: adminToken,
    body: {
      customerIds: ['cust-express-id-999'],
      customerRefs: [{ id: 'cust-express-id-999', code: '19-7670002', name: 'ประเสริฐ การค้า 2002 จำกัด' }],
      ownerUsername: 'sale03',
    },
  });
  assert.equal(bulkRes.success, true);
  assert.equal(bulkRes.assignedCount, 1);
  assert.equal(bulkRes.updatedQuotationsCount, 1);
  // Branch 1 must stay untouched; only branch 2 (19-7670002) moves to Sale03
  assert.equal(sheets.get('ลูกค้า')!.rows[1][8], '');
  assert.equal(sheets.get('ลูกค้า')!.rows[2][8], 'Sale03');
  assert.equal(sheets.get('QuotationHistory')!.rows[1][5], '');
  assert.equal(sheets.get('QuotationHistory')!.rows[2][5], 'Sale03');
});

test('GAS POST /api/customers syncs customer fields into QuotationHistory sheet (fill_and_changed & overwrite) without clobbering items/totals/notes and skips sync on quote auto-upsert', () => {
  const sampleItemsJson = JSON.stringify([
    { id: '1', code: 'P-1', name: 'ค้อน', pkg: '1', unit: 'อัน', basePrice: 100, customPrice: 100, qty: 2 },
  ]);
  const { gas, sheets } = createMockGasEnvironment({
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Admin', 'Admin', 'Active'],
      ['Sale03', '123', 'Sale', 'ธนัช', 'Active'],
    ],
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา']],
    'ลูกค้า': [
      ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)'],
      ['19-7670002', 'ประเสริฐ การค้า 2002 จำกัด', 'ที่อยู่เดิม', '', '', '', '30', 'ราไวย์', 'Sale03'],
    ],
    QuotationHistory: [
      ['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เบอร์โทร', 'การขนส่ง', 'รวมเป็นเงินสุทธิ', 'ข้อมูลสินค้า(JSON)', 'เลขผู้เสียภาษี', 'คิดVAT', 'ยืนราคา(วัน)', 'เงื่อนไขชำระ', 'หมายเหตุเอกสาร', 'ผู้ดูแล', 'เบอร์โทรผู้ดูแล', 'สาขา', 'หมายเหตุภายใน', 'เจ้าของข้อมูล (Username)', 'ผู้สร้าง (Username)'],
      ['QT6912021', '2026-12-26', '19-7670002', 'ประเสริฐการค้า', 'ที่อยู่เดิม', '', '', 214, sampleItemsJson, '-', 'TRUE', '30', '90', 'หมายเหตุเดิม', 'ธนัช', '081-368-3815', 'ราไวย์', 'โน้ตภายในห้ามหาย', 'Sale03', 'admin'],
    ],
    'รายการค้างส่ง': [['รหัสอ้างอิง', 'วันที่', 'เลขที่ PO', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
  });

  const adminToken = loginToken(gas, 'admin', '1234');
  const qSheet = sheets.get('QuotationHistory')!;

  // 1) Creating a new quotation (which auto-upserts customer internally) must NOT rewrite existing QT6912021
  const newQuoteRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/quotations',
    sessionToken: adminToken,
    body: {
      expectNew: true,
      quoteNumber: 'QT6912099',
      date: '2026-12-27',
      customerId: '19-7670002',
      customerName: 'ชื่อชั่วคราวตอนสร้างใบใหม่',
      customerAddress: 'ที่อยู่ชั่วคราว',
      customerTaxId: '9999999999999',
      customerContact: '099-999-9999',
      customerShipping: 'ขนส่งชั่วคราว',
      paymentTerm: '60',
      includeVat: true,
      grandTotal: 107,
      items: [{ id: '1', code: 'P-1', name: 'ค้อน', qty: 1, customPrice: 100 }],
    },
  });
  assert.equal(newQuoteRes.success, true);
  assert.equal(qSheet.rows[1][3], 'ประเสริฐการค้า');
  assert.equal(qSheet.rows[1][4], 'ที่อยู่เดิม');
  assert.equal(qSheet.rows[1][9], '-');

  // 2) Edit Customer with fill_and_changed + compactResponse: true updates QuotationHistory cells & returns quotations
  const fillRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: adminToken,
    body: {
      id: 'cust-row-2',
      code: '19-7670002',
      name: 'ประเสริฐ การค้า 2002 จำกัด (ใหม่)',
      branch: 'ราไวย์',
      address: '28/3 หมู่ 2 ต.ราไวย์ จ.ภูเก็ต',
      taxId: '0835560018646',
      phone: '076-111-222',
      shipping: 'ภูเก็ตมิตรธรรม',
      paymentTerm: '30',
      ownerUsername: 'Sale03',
      syncQuotationsMode: 'fill_and_changed',
      compactResponse: true,
    },
  });
  assert.equal(fillRes.success, true);
  assert.ok(Number(fillRes.syncedQuotationsCount) >= 1);
  assert.ok(Array.isArray(fillRes.quotations));
  // Blank fields filled on QT6912021
  assert.equal(qSheet.rows[1][5], '076-111-222');
  assert.equal(qSheet.rows[1][6], 'ภูเก็ตมิตรธรรม');
  assert.equal(qSheet.rows[1][9], '0835560018646');
  // Differing name, address (vs auto-upserted 'ที่อยู่ชั่วคราว'), and custom paymentTerm preserved under fill_and_changed
  assert.equal(qSheet.rows[1][3], 'ประเสริฐการค้า');
  assert.equal(qSheet.rows[1][4], 'ที่อยู่เดิม');
  assert.equal(qSheet.rows[1][12], '90');
  // QT6912099 (which matched the auto-upserted customer address 'ที่อยู่ชั่วคราว') IS updated to the new address
  assert.equal(qSheet.rows[2][4], '28/3 หมู่ 2 ต.ราไวย์ จ.ภูเก็ต');
  // Protected fields preserved
  assert.equal(qSheet.rows[1][7], 214);
  assert.equal(qSheet.rows[1][8], sampleItemsJson);
  assert.equal(qSheet.rows[1][17], 'โน้ตภายในห้ามหาย');
  assert.equal(qSheet.rows[1][18], 'Sale03');
  assert.equal(qSheet.rows[1][19], 'admin');

  // 3) Overwrite mode runs even when the customer row itself is unchanged
  const overwriteRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/customers',
    sessionToken: adminToken,
    body: {
      id: 'cust-row-2',
      code: '19-7670002',
      name: 'ประเสริฐ การค้า 2002 จำกัด (ใหม่)',
      branch: 'ราไวย์',
      address: '28/3 หมู่ 2 ต.ราไวย์ จ.ภูเก็ต',
      taxId: '0835560018646',
      phone: '076-111-222',
      shipping: 'ภูเก็ตมิตรธรรม',
      paymentTerm: '30',
      ownerUsername: 'Sale03',
      syncQuotationsMode: 'overwrite',
      compactResponse: true,
    },
  });
  assert.equal(overwriteRes.success, true);
  assert.ok(Number(overwriteRes.syncedQuotationsCount) >= 1);
  assert.equal(qSheet.rows[1][3], 'ประเสริฐ การค้า 2002 จำกัด (ใหม่)');
  assert.equal(qSheet.rows[1][12], '30');
  assert.equal(qSheet.rows[1][8], sampleItemsJson);
  assert.equal(qSheet.rows[1][17], 'โน้ตภายในห้ามหาย');
});

test('GAS security: GAS_MIRROR_SECRET isolation, PBKDF2 Node parity, stripped CacheService/API passwords, login rate limiting, tokenVersion revocation, and /api/sheets/pull RBAC', () => {
  const { gas, scriptProps, cacheMap, sheets } = createMockGasEnvironment({
    'Price list': [
      ['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ/ลัง', 'หน่วยนับ', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'ประเภทสินค้า'],
      ['P-1', 'ค้อน', '-', 'อัน', '100', 'net', '3%', '-', 'เครื่องมือ'],
    ],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า']],
    ลูกค้า: [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร', 'การขนส่ง', 'เงื่อนไขชำระ', 'สาขา', 'เจ้าของข้อมูล (Username)']],
    Users: [
      ['Username', 'Password', 'Role', 'Name', 'Status'],
      ['admin', '1234', 'Super Admin', 'ผู้ดูแลสูงสุด', 'Active'],
      ['sale1', 'pw-sale1', 'Sale', 'พนักงานขาย 1', 'Active'],
      ['throttle1', 'pw-throttle1', 'Sale', 'ทดสอบล็อก', 'Active'],
    ],
  });

  // 1. Node crypto.pbkdf2Sync === GAS pbkdf2HmacSha256Gas_ parity
  const saltBytes = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const nodeDerived = crypto.pbkdf2Sync('สวัสดี-Test!123', saltBytes, 10000, 32, 'sha256').toString('hex');
  const gasHash = (gas as unknown as { hashPasswordGas_: (p: string) => string }).hashPasswordGas_('สวัสดี-Test!123');
  assert.ok(gasHash.startsWith('$ssk-pbkdf2$10000$'));
  assert.equal(
    (gas as unknown as { verifyPasswordGas_: (p: string, s: string) => boolean }).verifyPasswordGas_('สวัสดี-Test!123', gasHash),
    true
  );
  assert.equal(
    (gas as unknown as { verifyPasswordGas_: (p: string, s: string) => boolean }).verifyPasswordGas_('wrong', gasHash),
    false
  );
  const gasParityDerived = (gas as unknown as {
    bytesToHexGas_: (b: number[]) => string;
    pbkdf2HmacSha256Gas_: (p: string, s: number[], i: number, d: number) => number[];
  });
  assert.equal(
    gasParityDerived.bytesToHexGas_(gasParityDerived.pbkdf2HmacSha256Gas_('สวัสดี-Test!123', Array.from(saltBytes), 10000, 32)),
    nodeDerived
  );

  // 2. SEC-CRIT-01: GAS_MIRROR_SECRET must NOT fall back to GAS_PUSH_SECRET
  scriptProps.set('GAS_PUSH_SECRET', 'push-secret-0123456789abcdef');
  scriptProps.set('GAS_MIRROR_SECRET', 'mirror-secret-0123456789abcdef');

  const mirrorWithPushSecret = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    username: 'admin',
    clientId: 'express-mirror',
    mirrorSecret: 'push-secret-0123456789abcdef',
  });
  assert.equal(mirrorWithPushSecret.success, false);
  assert.equal(mirrorWithPushSecret.status, 401);

  const mirrorWithValidSecret = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    username: 'admin',
    clientId: 'express-mirror',
    mirrorSecret: 'mirror-secret-0123456789abcdef',
  });
  assert.equal(mirrorWithValidSecret.success, true);

  // 3. SEC-HIGH-02: Unified login error message + 429 rate limit after 10 failures
  const unknownFail = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    body: { username: 'no_such_user', password: 'abc' },
    clientId: 'brute-client',
  });
  const wrongPwFail = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    body: { username: 'sale1', password: 'wrong' },
    clientId: 'brute-client',
  });
  assert.equal(unknownFail.status, 401);
  assert.equal(wrongPwFail.status, 401);
  assert.equal(unknownFail.message, wrongPwFail.message);

  for (let i = 0; i < 10; i++) {
    gas.gasApiDispatch({
      method: 'POST',
      path: '/api/auth/login',
      body: { username: 'throttle1', password: `wrong-${i}` },
      clientId: `brute-client-${i}`,
    });
  }
  const throttled = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    body: { username: 'throttle1', password: 'pw-throttle1' },
    clientId: 'fresh-rotating-client',
  });
  assert.equal(throttled.success, false);
  assert.equal(throttled.status, 429);

  // Different username can still log in cleanly
  const saleLogin = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    body: { username: 'sale1', password: 'pw-sale1' },
    clientId: 'clean-client',
  }) as { success: boolean; sessionToken: string };
  assert.equal(saleLogin.success, true);
  const saleToken = saleLogin.sessionToken;

  // 4. SEC-HIGH-04: Sale cannot call POST /api/sheets/pull (403)
  const salePullRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/sheets/pull',
    sessionToken: saleToken,
  });
  assert.equal(salePullRes.success, false);
  assert.equal(salePullRes.status, 403);

  // 5. SEC-CRIT-02 + SEC-HIGH-03: Create/update user hashes password in Sheet, strips passwords in CacheService & API, and revokes old session token
  const adminToken = loginToken(gas, 'admin', '1234');
  const createUserRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/users',
    sessionToken: adminToken,
    body: {
      username: 'newuser',
      password: 'newuser-pass-99',
      role: 'Sale',
      name: 'New User',
      status: 'Active',
    },
  }) as { success: boolean; user: Record<string, unknown>; users: Array<Record<string, unknown>> };
  assert.equal(createUserRes.success, true);
  assert.equal('password' in createUserRes.user, false);
  assert.equal(createUserRes.users.some((u) => 'password' in u), false);

  const usersSheetRows = sheets.get('Users')!.rows;
  const newUserRow = usersSheetRows.find((r) => r[0] === 'newuser');
  assert.ok(newUserRow);
  assert.ok(String(newUserRow[1]).startsWith('$ssk-pbkdf2$10000$'));

  const getUsersRes = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/users',
    sessionToken: adminToken,
  }) as { users: Array<Record<string, unknown>> };
  assert.equal(getUsersRes.users.some((u) => 'password' in u), false);

  // Ensure CacheService holds zero passwords or hashes
  for (const [k, v] of cacheMap.entries()) {
    assert.equal(v.includes('pw-sale1'), false, `cache key ${k} leaked plaintext password`);
    assert.equal(v.includes('$ssk-pbkdf2$'), false, `cache key ${k} leaked password hash`);
  }

  // Admin resets sale1 password -> existing saleToken must be revoked with 401
  const resetSaleRes = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/users',
    sessionToken: adminToken,
    body: {
      id: 'user-row-3',
      username: 'sale1',
      password: 'brand-new-password',
      role: 'Sale',
      name: 'พนักงานขาย 1',
      status: 'Active',
    },
  });
  assert.equal(resetSaleRes.success, true);

  const staleSaleCall = gas.gasApiDispatch({
    method: 'GET',
    path: '/api/sync',
    sessionToken: saleToken,
  });
  assert.equal(staleSaleCall.success, false);
  assert.equal(staleSaleCall.status, 401);
});

test('GAS security & parity: login throttle ignores clientId, legacy password auto-upgrades to PBKDF2, min 8 chars enforced, and quotation math matches TS', async () => {
  const { calculateQuotationTotals } = await import('../src/shared/quotationMath.ts');
  const code = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const hashFnMatch = code.match(/function hashPasswordGas_\(plaintext\)\s*\{[\s\S]*?\n\}/);
  assert.ok(hashFnMatch, 'expected hashPasswordGas_ function');
  assert.equal(hashFnMatch[0].includes('Math.random'), false, 'hashPasswordGas_ should not use Math.random()');

  const { gas, sheets } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ', 'หน่วย', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'หมวด']],
    'ลูกค้า': [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์ติดต่อ', 'ขนส่ง', 'เครดิต', 'สาขา', 'ผู้รับผิดชอบ']],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'รวมสุทธิ', 'VAT', 'รายการสินค้า']],
    Users: [
      ['username', 'password', 'role', 'name', 'status', 'phone'],
      ['admin', 'StrongAdmin!1', 'Super Admin', 'Admin', 'Active', ''],
      ['legacyuser', 'LegacyPlain!9', 'Sale', 'Legacy User', 'Active', ''],
    ],
  });

  // 1. Plaintext password auto-upgrades to PBKDF2 hash upon successful login
  const legacyLogin = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    clientId: 'client-1',
    body: { username: 'legacyuser', password: 'LegacyPlain!9' },
  }) as { success: boolean; sessionToken?: string };
  assert.equal(legacyLogin.success, true);
  const upgradedRow = sheets.get('Users')!.rows.find((r) => r[0] === 'legacyuser');
  assert.ok(String(upgradedRow?.[1] || '').startsWith('$ssk-pbkdf2$10000$'));

  // 2. Login brute-force throttle ignores rotating clientId values
  let lastStatus = 200;
  for (let i = 0; i < 12; i += 1) {
    const failRes = gas.gasApiDispatch({
      method: 'POST',
      path: '/api/auth/login',
      clientId: `rotating-attacker-${i}`,
      body: { username: 'admin', password: `WrongPass!${i}` },
    }) as { success: boolean; status: number };
    lastStatus = failRes.status;
  }
  assert.equal(lastStatus, 429);

  // 3. handleSaveUser_ rejects short passwords (< 8 chars) and upgraded legacy password still logs in
  const legacyRelogin = gas.gasApiDispatch({
    method: 'POST',
    path: '/api/auth/login',
    clientId: 'fresh-client',
    body: { username: 'legacyuser', password: 'LegacyPlain!9' },
  }) as { success: boolean };
  assert.equal(legacyRelogin.success, true);

  // Use a separate admin account that is not throttled
  const { gas: gas2 } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ', 'หน่วย', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'หมวด']],
    'ลูกค้า': [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์ติดต่อ', 'ขนส่ง', 'เครดิต', 'สาขา', 'ผู้รับผิดชอบ']],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'รวมสุทธิ', 'VAT', 'รายการสินค้า']],
    Users: [
      ['username', 'password', 'role', 'name', 'status', 'phone'],
      ['admin2', 'StrongAdmin!2', 'Super Admin', 'Admin 2', 'Active', ''],
    ],
  });
  const admin2Token = loginToken(gas2, 'admin2', 'StrongAdmin!2', 'admin2-c');
  const shortPwRes = gas2.gasApiDispatch({
    method: 'POST',
    path: '/api/users',
    sessionToken: admin2Token,
    body: {
      username: 'shortu',
      password: '123',
      role: 'Sale',
      name: 'Short Pw',
      status: 'Active',
    },
  }) as { success: boolean; status: number };
  assert.equal(shortPwRes.success, false);
  assert.equal(shortPwRes.status, 400);

  // 4. Parity test: GAS computeQuotationGrandTotalFallback_ matches TS calculateQuotationTotals
  const sampleItems = [
    {
      id: 'i1',
      productId: 'p1',
      code: '01-01',
      name: 'Item 1',
      pkg: '1',
      unit: 'pcs',
      basePrice: 100,
      customPrice: 100,
      qty: 5,
      customDiscount: '10%',
      itemDiscVal: 5,
      statusMode: 'normal' as const,
      includeCash: true,
      cashPercent: '3%',
      note: '',
    },
    {
      id: 'i2',
      productId: 'p2',
      code: '01-02',
      name: 'Free Item',
      pkg: '1',
      unit: 'pcs',
      basePrice: 50,
      customPrice: 50,
      qty: 2,
      customDiscount: '',
      itemDiscVal: 0,
      statusMode: 'free' as const,
      includeCash: false,
      cashPercent: '',
      note: '',
    },
  ];
  const gasTotalVat = (
    gas as unknown as { computeQuotationGrandTotalFallback_: (items: unknown[], vat: boolean) => number }
  ).computeQuotationGrandTotalFallback_(sampleItems, true);
  const tsTotalVat = calculateQuotationTotals(sampleItems, true).grandTotal;
  assert.equal(gasTotalVat, tsTotalVat);

  const gasTotalNoVat = (
    gas as unknown as { computeQuotationGrandTotalFallback_: (items: unknown[], vat: boolean) => number }
  ).computeQuotationGrandTotalFallback_(sampleItems, false);
  const tsTotalNoVat = calculateQuotationTotals(sampleItems, false).grandTotal;
  assert.equal(gasTotalNoVat, tsTotalNoVat);
});

test('GAS session TTL is 1 day (23h valid, 25h expired) and auto-renews via renewedSessionToken after 1h safely', () => {
  const { gas, sheets } = createMockGasEnvironment({
    'Price list': [['รหัสสินค้า', 'ชื่อสินค้า', 'บรรจุ', 'หน่วย', 'ราคา', 'ส่วนลด', 'เงินสด', 'หมายเหตุ', 'หมวด']],
    'ลูกค้า': [['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์ติดต่อ', 'ขนส่ง', 'เครดิต', 'สาขา', 'ผู้รับผิดชอบ']],
    QuotationHistory: [['เลขที่ใบเสนอราคา', 'วันที่', 'รหัสลูกค้า', 'ชื่อลูกค้า', 'รวมสุทธิ', 'VAT', 'รายการสินค้า']],
    Users: [
      ['username', 'password', 'role', 'name', 'status', 'phone'],
      ['admin', 'StrongAdmin!1', 'Super Admin', 'Admin', 'Active', ''],
      ['sale1', 'StrongSale!1', 'Sale', 'Sale 1', 'Active', ''],
    ],
  });

  const gasInternals = gas as unknown as {
    SESSION_TOKEN_TTL_MS: number;
    SESSION_TOKEN_RENEW_AFTER_MS: number;
    base64UrlEncodeStr_: (s: string) => string;
    base64UrlEncodeBytes_: (b: Buffer | number[]) => string;
    getGasSessionSecret_: () => string;
    verifyGasSessionToken_: (t: string) => { valid: boolean; reason?: string; username?: string; iat?: number | null };
    bumpUserTokenVersionGas_: (u: string) => number;
  };
  const utilities = (gas as unknown as {
    Utilities: { computeHmacSha256Signature: (v: string, k: string) => Buffer };
  }).Utilities;

  const ONE_HOUR = 60 * 60 * 1000;
  assert.equal(gasInternals.SESSION_TOKEN_TTL_MS, 24 * ONE_HOUR);
  assert.equal(gasInternals.SESSION_TOKEN_RENEW_AFTER_MS, ONE_HOUR);

  const mintWithTimes = (username: string, iat: number, exp: number, ver = 1) => {
    const payload = { sub: username, role: 'Sale', ver, iat, exp, iss: 'ssk-gas' };
    const seg = gasInternals.base64UrlEncodeStr_(JSON.stringify(payload));
    const signingInput = `ssk1.${seg}`;
    const sig = gasInternals.base64UrlEncodeBytes_(
      utilities.computeHmacSha256Signature(signingInput, gasInternals.getGasSessionSecret_())
    );
    return `${signingInput}.${sig}`;
  };

  const now = Date.now();

  // 1. Fresh token (10 min old) -> 200 OK, NO renewedSessionToken
  const freshTok = mintWithTimes('sale1', now - 10 * 60 * 1000, now - 10 * 60 * 1000 + 24 * ONE_HOUR);
  const freshRes = gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: freshTok });
  assert.equal(freshRes.success, true);
  assert.equal(freshRes.renewedSessionToken, undefined);

  // 2. 23h-old token -> still valid AND returns renewedSessionToken
  const h23Tok = mintWithTimes('sale1', now - 23 * ONE_HOUR, now + ONE_HOUR);
  const h23Res = gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: h23Tok });
  assert.equal(h23Res.success, true);
  const renewedTok = String(h23Res.renewedSessionToken || '');
  assert.ok(renewedTok.startsWith('ssk1.'));
  assert.notEqual(renewedTok, h23Tok);
  const verifiedRenewed = gasInternals.verifyGasSessionToken_(renewedTok);
  assert.equal(verifiedRenewed.valid, true);
  assert.equal(verifiedRenewed.username, 'sale1');

  // 3. Logout never emits renewedSessionToken
  const logoutRes = gas.gasApiDispatch({ method: 'POST', path: '/api/auth/logout', sessionToken: h23Tok });
  assert.equal(logoutRes.success, true);
  assert.equal(logoutRes.renewedSessionToken, undefined);

  // 4. 25h-old token -> 401 and NO renewedSessionToken
  const h25Tok = mintWithTimes('sale1', now - 25 * ONE_HOUR, now - ONE_HOUR);
  const h25Res = gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: h25Tok });
  assert.equal(h25Res.success, false);
  assert.equal(h25Res.status, 401);
  assert.equal(h25Res.renewedSessionToken, undefined);

  // 5. tokenVersion mismatch -> 401 and NO renewedSessionToken
  gasInternals.bumpUserTokenVersionGas_('sale1');
  const mismatchRes = gas.gasApiDispatch({ method: 'GET', path: '/api/sync', sessionToken: h23Tok });
  assert.equal(mismatchRes.success, false);
  assert.equal(mismatchRes.status, 401);
  assert.equal(mismatchRes.renewedSessionToken, undefined);

  // 6. Inactive account -> 401 and NO renewedSessionToken
  const newVerTok = mintWithTimes('sale1', now - 2 * ONE_HOUR, now + 22 * ONE_HOUR, 2);
  sheets.get('Users')!.rows[2][4] = 'Inactive';
  (gas as unknown as { invalidateEntityCache_: (ssId: string, kind: string, tabName: string) => void }).invalidateEntityCache_(
    'mock-sheet-id-123456789012345',
    'users',
    'Users'
  );
  const inactiveRes = gas.gasApiDispatch({ method: 'GET', path: '/api/sync?fresh=1', sessionToken: newVerTok });
  assert.equal(inactiveRes.success, false);
  assert.equal(inactiveRes.status, 401);
  assert.equal(inactiveRes.renewedSessionToken, undefined);
});


