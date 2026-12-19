/**
 * =====================================================================
 * SSK Price List & Quotation — Google Apps Script (Code.gs)
 * Syncs Google Sheets ("Price list") <-> Supabase (20,000+ rows)
 * Features:
 *   1. doGet / doPost Web App endpoint (receives background backups from Vercel)
 *   2. onEditSyncSingleRow(e) — Delta-syncs ONLY the edited 1 row + triggers live alert
 *   3. syncDeletedRowsOnly() — Sends active IDs to RPC cleanup_deleted_products()
 *   4. keepSupabaseAlive() — Reads 1 row (select=id&limit=1) daily to prevent auto-pause
 *   5. syncAllRowsInBatches() — Optional initial bulk upload in chunks of 500 rows
 * =====================================================================
 */

// 1. ตั้งค่าการเชื่อมต่อ Supabase (นำค่ามาจาก Supabase Dashboard -> Project Settings -> API)
var SUPABASE_URL = 'https://trbocucwmaxlrgqzcslf.supabase.co';
var SUPABASE_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRyYm9jdWN3bWF4bHJncXpjc2xmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5NzU4MDc2MywiZXhwIjoyMTEzMTU2NzYzfQ.mTuDhG_FnAlP4hM6uUIPR28zeLHSsPeMv01yjlwKyFo';

var SHEET_NAME = 'Price list';
var COLUMN_COUNT = 9; // คอลัมน์ A - I
var BATCH_SIZE = 500;

/**
 * HTTP GET endpoint สำหรับตรวจสอบสถานะ Web App
 */
function doGet(e) {
  return createJsonResponse_({
    ok: true,
    service: 'SSK Apps Script Sync Backend',
    sheet: SHEET_NAME,
    timestamp: new Date().toISOString()
  });
}

/**
 * HTTP POST endpoint สำหรับรับการบันทึกสำรองข้อมูลจากหน้าเว็บ Vercel (fetch แบบ text/plain)
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rawBody = e && e.postData && e.postData.contents ? String(e.postData.contents) : '{}';
    var payload = JSON.parse(rawBody);
    var action = String(payload.action || 'upsertProduct');

    if (action === 'upsertProduct' && payload.product) {
      var res = upsertSingleProductToSheet_(payload.product);
      return createJsonResponse_({ ok: true, action: action, result: res });
    }

    if (action === 'deleteProduct' && payload.id) {
      var delRes = deleteSingleProductFromSheet_(payload.id);
      return createJsonResponse_({ ok: true, action: action, result: delRes });
    }

    if (action === 'ping') {
      return createJsonResponse_({ ok: true, pong: new Date().toISOString() });
    }

    return createJsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return createJsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Installable Trigger: On Edit (จากสเปรดชีต -> เมื่อแก้ไข)
 * ซิงก์เฉพาะแถวที่ถูกแก้ไข (1 แถว) เข้า Supabase ทันที และส่งแจ้งเตือน Broadcast
 */
function onEditSyncSingleRow(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  if (!sheet || sheet.getName() !== SHEET_NAME) return;

  var startRow = e.range.getRow();
  var numRows = e.range.getNumRows();

  // ข้ามแถว Header (แถว 1)
  var firstDataRow = Math.max(2, startRow);
  var lastDataRow = startRow + numRows - 1;
  if (lastDataRow < firstDataRow) return;

  var rowCount = lastDataRow - firstDataRow + 1;
  var values = sheet.getRange(firstDataRow, 1, rowCount, COLUMN_COUNT).getValues();
  var records = [];

  for (var i = 0; i < values.length; i++) {
    var record = rowValuesToSupabaseProduct_(values[i]);
    if (record) {
      records.push(record);
    }
  }

  if (records.length === 0) return;

  supabaseRestRequest_(
    'POST',
    '/rest/v1/products?on_conflict=id',
    records,
    { 'Prefer': 'resolution=merge-duplicates,return=minimal' }
  );

  // ยิง Broadcast ไปยังหน้าเว็บและ PWA ให้แจ้งเตือนทันที (< 1 วินาที)
  var firstItem = records[0];
  sendRealtimeBroadcast_(
    'อัปเดตสินค้าใน Google Sheets',
    firstItem.code + ' - ' + firstItem.name + (records.length > 1 ? ' (และอีก ' + (records.length - 1) + ' รายการ)' : ''),
    firstItem.id
  );
}

/**
 * Installable Trigger: On Change (เมื่อลบแถวในชีต) หรือรันซิงก์รายการที่ถูกลบ
 * ดึงเฉพาะคอลัมน์รหัส ID (คอลัมน์ A) ส่งเข้า RPC cleanup_deleted_products เพื่อลบแถวที่หายไปอย่างปลอดภัย
 */
function syncDeletedRowsOnly(e) {
  if (e && e.changeType && e.changeType !== 'REMOVE_ROW' && e.changeType !== 'OTHER') {
    return;
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return;

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  // อ่านเฉพาะคอลัมน์ A (รหัสสินค้า/ID) ทั้งหมดในครั้งเดียวเพื่อความเร็วสูงสุด
  var idValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  var seen = {};
  var activeIds = [];

  for (var i = 0; i < idValues.length; i++) {
    var id = normalizeId_(idValues[i][0]);
    if (id && !seen[id]) {
      seen[id] = true;
      activeIds.push(id);
    }
  }

  if (activeIds.length === 0) return;

  var deletedCount = supabaseRestRequest_(
    'POST',
    '/rest/v1/rpc/cleanup_deleted_products',
    { active_ids: activeIds }
  );

  if (Number(deletedCount) > 0) {
    sendRealtimeBroadcast_(
      'ลบรายการสินค้าที่ไม่มีในชีตแล้ว',
      'อัปเดตลบข้อมูลออกจำนวน ' + deletedCount + ' รายการ',
      ''
    );
  }
}

/**
 * Installable Trigger: Time-driven -> Day timer (รายวัน)
 * อ่านข้อมูลแค่ 1 แถว (select=id&limit=1) เพื่อป้องกัน Supabase Free Tier หยุดพัก (Auto-Pause)
 */
function keepSupabaseAlive() {
  var result = supabaseRestRequest_('GET', '/rest/v1/products?select=id&limit=1', null);
  Logger.log('Keep-alive ping OK at ' + new Date().toISOString() + ' rows=' + (Array.isArray(result) ? result.length : 0));
  return result;
}

/**
 * รันด้วยตนเองครั้งแรก (Manual Run) เพื่อส่งสินค้าทั้งหมด 20,000+ แถวเข้า Supabase แบบแบ่งชุดละ 500 แถว
 */
function syncAllRowsInBatches() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('ไม่พบชีต: ' + SHEET_NAME);

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  var values = sheet.getRange(2, 1, lastRow - 1, COLUMN_COUNT).getValues();
  var allRecords = [];
  var activeIds = [];
  var seen = {};

  for (var i = 0; i < values.length; i++) {
    var rec = rowValuesToSupabaseProduct_(values[i]);
    if (rec && !seen[rec.id]) {
      seen[rec.id] = true;
      allRecords.push(rec);
      activeIds.push(rec.id);
    }
  }

  for (var offset = 0; offset < allRecords.length; offset += BATCH_SIZE) {
    var chunk = allRecords.slice(offset, offset + BATCH_SIZE);
    supabaseRestRequest_(
      'POST',
      '/rest/v1/products?on_conflict=id',
      chunk,
      { 'Prefer': 'resolution=merge-duplicates,return=minimal' }
    );
  }

  if (activeIds.length > 0) {
    supabaseRestRequest_(
      'POST',
      '/rest/v1/rpc/cleanup_deleted_products',
      { active_ids: activeIds }
    );
  }

  Logger.log('Synced total records: ' + allRecords.length);
  return allRecords.length;
}

/* ==================== Internal Helpers ==================== */

function upsertSingleProductToSheet_(product) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('ไม่พบชีต: ' + SHEET_NAME);

  var id = normalizeId_(product.id || product.code);
  var code = String(product.code || id).trim();
  if (!id) throw new Error('Product ID / Code is required');

  var rowValues = [
    code,
    String(product.name || '').trim(),
    String(product.pkg || '-').trim() || '-',
    String(product.unit || 'ชิ้น').trim() || 'ชิ้น',
    Number(product.price || 0),
    String(product.discount || '0%').trim() || '0%',
    String(product.cash_percent || product.cashPercent || '3%').trim() || '3%',
    String(product.note || '-').trim() || '-',
    String(product.category || 'อื่นๆ').trim() || 'อื่นๆ'
  ];

  var lastRow = sheet.getLastRow();
  var targetRow = -1;

  if (lastRow >= 2) {
    var codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < codes.length; i++) {
      if (normalizeId_(codes[i][0]) === id) {
        targetRow = i + 2;
        break;
      }
    }
  }

  if (targetRow > 0) {
    sheet.getRange(targetRow, 1, 1, COLUMN_COUNT).setValues([rowValues]);
    return { mode: 'updated', row: targetRow, id: id };
  } else {
    var appendRow = Math.max(2, lastRow + 1);
    sheet.getRange(appendRow, 1, 1, COLUMN_COUNT).setValues([rowValues]);
    return { mode: 'inserted', row: appendRow, id: id };
  }
}

function deleteSingleProductFromSheet_(rawId) {
  var id = normalizeId_(rawId);
  if (!id) return { deleted: false };

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return { deleted: false };

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { deleted: false };

  var codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = codes.length - 1; i >= 0; i--) {
    if (normalizeId_(codes[i][0]) === id) {
      sheet.deleteRow(i + 2);
      return { deleted: true, row: i + 2, id: id };
    }
  }
  return { deleted: false, id: id };
}

function rowValuesToSupabaseProduct_(row) {
  var code = String(row[0] !== undefined && row[0] !== null ? row[0] : '').trim();
  var name = String(row[1] !== undefined && row[1] !== null ? row[1] : '').trim();
  if (!code && !name) return null;

  var id = normalizeId_(code || name);
  var rawPrice = String(row[4] !== undefined && row[4] !== null ? row[4] : '0').replace(/,/g, '').trim();
  var parsedPrice = Number(rawPrice);
  if (!isFinite(parsedPrice)) parsedPrice = 0;

  return {
    id: id,
    code: code || id,
    name: name || code,
    pkg: String(row[2] || '-').trim() || '-',
    unit: String(row[3] || 'ชิ้น').trim() || 'ชิ้น',
    price: parsedPrice,
    discount: formatPercentCell_(row[5], '0%'),
    cash_percent: formatPercentCell_(row[6], '3%'),
    note: String(row[7] || '-').trim() || '-',
    category: String(row[8] || 'อื่นๆ').trim() || 'อื่นๆ',
    updated_by: 'Google Sheets',
    updated_at: new Date().toISOString()
  };
}

function formatPercentCell_(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') {
    var pct = val > 0 && val <= 1 ? Math.round(val * 10000) / 100 : val;
    return pct + '%';
  }
  return String(val).trim() || fallback;
}

function normalizeId_(val) {
  return String(val !== undefined && val !== null ? val : '').trim();
}

function supabaseRestRequest_(method, path, bodyObj, extraHeaders) {
  var url = SUPABASE_URL.replace(/\/+$/, '') + path;
  var headers = {
    'apikey': SUPABASE_SERVICE_ROLE_KEY,
    'Authorization': 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY,
    'Content-Type': 'application/json'
  };

  if (extraHeaders) {
    for (var k in extraHeaders) {
      if (Object.prototype.hasOwnProperty.call(extraHeaders, k)) {
        headers[k] = extraHeaders[k];
      }
    }
  }

  var options = {
    method: method,
    headers: headers,
    muteHttpExceptions: true
  };

  if (bodyObj !== null && bodyObj !== undefined) {
    options.payload = JSON.stringify(bodyObj);
  }

  var response = UrlFetchApp.fetch(url, options);
  var status = response.getResponseCode();
  var text = response.getContentText();

  if (status < 200 || status >= 300) {
    throw new Error('Supabase HTTP ' + status + ': ' + text);
  }

  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return text;
  }
}

function sendRealtimeBroadcast_(title, body, productId) {
  try {
    supabaseRestRequest_('POST', '/realtime/v1/api/broadcast', {
      messages: [
        {
          topic: 'realtime:live-alerts',
          event: 'product-alert',
          payload: {
            title: title,
            body: body,
            productId: productId || '',
            sender: 'Google Sheets',
            timestamp: new Date().toISOString()
          }
        }
      ]
    });
  } catch (e) {
    Logger.log('Broadcast warning: ' + e);
  }
}

function createJsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
