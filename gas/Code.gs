/**
 * SSK Price List & Quotation — Google Apps Script Web App Backend
 * High-speed two-way sync, surgical row writes, delta-hash polling, and live user presence
 * Maps directly to Spreadsheet tabs: Price list, QuotationHistory, ลูกค้า, Users
 */

var PRODUCT_HEADERS = [
  'รหัสสินค้า',
  'ชื่อสินค้า',
  'บรรจุ/ลัง',
  'หน่วยนับ',
  'ราคา',
  'ส่วนลด',
  'เงินสด',
  'หมายเหตุ',
  'ประเภทสินค้า'
];

var QUOTATION_HEADERS = [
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
  'ผู้สร้าง (Username)'
];

var CUSTOMER_HEADERS = [
  'รหัสลูกค้า',
  'ชื่อลูกค้า',
  'ที่อยู่',
  'เลขผู้เสียภาษี',
  'เบอร์โทร',
  'การขนส่ง',
  'เงื่อนไขชำระ',
  'สาขา',
  'เจ้าของข้อมูล (Username)'
];

var USER_HEADERS = ['Username', 'Password', 'Role', 'Name', 'Status', 'เบอร์โทร'];

var BACKORDER_HEADERS = [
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
  'รูปภาพ',
  'เจ้าของข้อมูล (Username)'
];

var CATEGORY_RULES_HEADERS = [
  'ประเภทสินค้าหลัก',
  'คำอธิบาย',
  'คำนำหน้ารหัส',
  'คีย์เวิร์ด',
  'รหัสหมวด'
];

var DEFAULT_MAPPING = {
  products: 'Price list',
  quotations: 'QuotationHistory',
  customers: 'ลูกค้า',
  backorders: 'รายการค้างส่ง',
  categoryRules: 'Category_Rules',
  users: 'Users'
};


var DEFAULT_SPREADSHEET_ID = '';
var PROP_SPREADSHEET_ID = 'SPREADSHEET_ID';
var PROP_SHEETS_CONFIG = 'GAS_SHEETS_CONFIG';
var PROP_NOTIFICATIONS = 'GAS_NOTIFICATIONS';
var PROP_AUDIT_LOGS = 'GAS_AUDIT_LOGS';
var PROP_AUDIT_LOGS_META = 'GAS_AUDIT_LOGS_META';
var AUDIT_LOG_SHEET_NAME = 'AuditLogs';
var MAX_AUDIT_LOGS_GAS = 20000;
var AUDIT_LOG_HEADERS = [
  'ID',
  'CreatedAt',
  'Category',
  'Action',
  'TargetType',
  'TargetId',
  'TargetLabel',
  'Summary',
  'ActorUsername',
  'ActorName',
  'ActorRole',
  'BeforeJSON',
  'AfterJSON',
  'ItemsPreviewJSON'
];
var PROP_FAVICON_URL = 'SSK_FAVICON_URL';
var PROP_FAVICON_FILE_ID = 'SSK_FAVICON_FILE_ID';
var PROP_BACKORDER_IMAGES_FOLDER_ID = 'SSK_BACKORDER_IMAGES_FOLDER_ID';
var BACKORDER_IMAGES_FOLDER_NAME = 'SSK_Backorder_Images';
var MAX_BACKORDER_IMAGES_ = 10;
var DEFAULT_SUPABASE_URL = 'https://trbocucwmaxlrgqzcslf.supabase.co';
var PROP_SUPABASE_URL = 'SUPABASE_URL';
var PROP_SUPABASE_SERVICE_ROLE_KEY = 'SUPABASE_SERVICE_ROLE_KEY';
var PROP_PUSH_SERVER_URL = 'PUSH_SERVER_URL';
var PROP_GAS_PUSH_SECRET = 'GAS_PUSH_SECRET';
var PROP_GAS_MIRROR_SECRET = 'GAS_MIRROR_SECRET';
var PROP_SESSION_SECRET = 'SSK_SESSION_SECRET';
var PROP_USER_TOKEN_VERSIONS = 'SSK_USER_TOKEN_VERSIONS';
var SESSION_TOKEN_PREFIX = 'ssk1';
var SESSION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
var SESSION_TOKEN_RENEW_AFTER_MS = 60 * 60 * 1000;
var PASSWORD_HASH_PREFIX_ = '$ssk-pbkdf2$';
var PASSWORD_PBKDF2_ITERATIONS_ = 10000;
var SUPABASE_BATCH_SIZE = 500;

var CACHE_PRODUCTS_PREFIX = 'SSK_PRODUCTS_V3';
var CACHE_ENTITY_PREFIX = 'SSK_ENTITY_V2';
var CACHE_HEADER_PREFIX = 'SSK_HDR_V1';
var CACHE_TABS_PREFIX = 'SSK_TABS_V1';
var CACHE_PRESENCE_KEY = 'SSK_GAS_ONLINE_USERS_V1';
var CACHE_FAVICON_KEY = 'SSK_FAVICON_URL_V1';

var PRODUCTS_CACHE_TTL_SEC = 180;
var SMALL_ENTITY_CACHE_TTL_SEC = 60;
var METADATA_CACHE_TTL_SEC = 120;
var PRESENCE_TTL_MS = 45000;

var REQ_MEMO_ = null;
var FALLBACK_PRESENCE_ = {};

function getAppFaviconUrl_() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get(CACHE_FAVICON_KEY);
    if (cached === 'NONE') return '';
    if (cached && /^https:\/\//i.test(cached)) return cached;
  } catch (e) {
    // ignore cache errors
  }

  var url = '';
  try {
    url = String(PropertiesService.getScriptProperties().getProperty(PROP_FAVICON_URL) || '').trim();
  } catch (e) {
    url = '';
  }
  if (!/^https:\/\//i.test(url)) {
    url = '';
  }
  try {
    var map = {};
    map[CACHE_FAVICON_KEY] = url || 'NONE';
    CacheService.getScriptCache().putAll(map, METADATA_CACHE_TTL_SEC);
  } catch (e) {
    // ignore cache errors
  }
  return url;
}

function saveAppFaviconUrl_(url, fileId) {
  var cleanUrl = String(url || '').trim();
  var props = PropertiesService.getScriptProperties();
  var nextProps = {};
  nextProps[PROP_FAVICON_URL] = cleanUrl;
  if (fileId !== undefined && fileId !== null) {
    nextProps[PROP_FAVICON_FILE_ID] = String(fileId).trim();
  }
  if (typeof props.setProperties === 'function') {
    props.setProperties(nextProps);
  } else {
    props.setProperty(PROP_FAVICON_URL, cleanUrl);
    if (fileId !== undefined && fileId !== null) {
      props.setProperty(PROP_FAVICON_FILE_ID, String(fileId).trim());
    }
  }
  try {
    var cacheMap = {};
    cacheMap[CACHE_FAVICON_KEY] = cleanUrl || 'NONE';
    CacheService.getScriptCache().putAll(cacheMap, METADATA_CACHE_TTL_SEC);
  } catch (e) {
    // ignore cache errors
  }
}

function extractEmbeddedAppIconBase64_() {
  try {
    var html = HtmlService.createHtmlOutputFromFile('index').getContent();
    if (!html) return null;
    var match = String(html).match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/);
    if (match && match[1]) {
      return { mime: 'image/png', base64: match[1] };
    }
  } catch (e) {
    // ignore missing/unreadable html
  }
  return null;
}

/**
 * One-click helper (run from Sheet menu or Apps Script Editor) that publishes the
 * built-in SSK 192x192 PNG app icon to Google Drive with link-view sharing so
 * HtmlOutput.setFaviconUrl() displays the real SSK logo on browser tabs & installed apps.
 */
function installAppLogoOnDrive() {
  var iconData = extractEmbeddedAppIconBase64_();
  if (!iconData) {
    throw new Error('ไม่พบไฟล์โลโก้ SSK (PNG) ในหน้า index.html กรุณาอัปเดต index.html ก่อน');
  }

  var fileName = 'ssk-quote-app-icon.png';
  var file = null;
  var savedFileId = '';
  try {
    savedFileId = String(PropertiesService.getScriptProperties().getProperty(PROP_FAVICON_FILE_ID) || '').trim();
  } catch (e) {
    savedFileId = '';
  }

  if (savedFileId) {
    try {
      var candidate = DriveApp.getFileById(savedFileId);
      if (candidate && (!candidate.isTrashed || !candidate.isTrashed())) {
        file = candidate;
      }
    } catch (e) {
      file = null;
    }
  }

  if (!file) {
    try {
      var iter = DriveApp.getFilesByName(fileName);
      while (iter.hasNext()) {
        var nextFile = iter.next();
        if (!nextFile.isTrashed || !nextFile.isTrashed()) {
          file = nextFile;
          break;
        }
      }
    } catch (e) {
      file = null;
    }
  }

  if (!file) {
    var bytes = Utilities.base64Decode(iconData.base64);
    var blob = Utilities.newBlob(bytes, iconData.mime, fileName);
    file = DriveApp.createFile(blob);
  }

  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var fileId = file.getId();
  var faviconUrl = 'https://drive.google.com/uc?id=' + fileId + '&export=download&format=png';
  saveAppFaviconUrl_(faviconUrl, fileId);

  try {
    SpreadsheetApp.getUi().alert(
      'ติดตั้งโลโก้แอป SSK บน Google Drive เรียบร้อยแล้ว\n\n' +
        'หากเคย Deploy เวอร์ชันเว็บแอปไว้แล้ว กรุณากด Deploy → Manage deployments → แก้ไขเป็น New version 1 ครั้งเพื่อให้ลิงก์ /exec อัปเดตโลโก้ทันที'
    );
  } catch (err) {
    // ignore when invoked outside Spreadsheet UI
  }
  return { success: true, fileId: fileId, faviconUrl: faviconUrl };
}

/**
 * Optional menu helper allowing an admin to paste an external HTTPS .png/.ico URL directly.
 */
function setCustomAppLogoUrl() {
  var ui = SpreadsheetApp.getUi();
  var current = getAppFaviconUrl_();
  var res = ui.prompt(
    'ตั้งค่าลิงก์โลโก้แอป (Favicon / App Icon)',
    'วางลิงก์ HTTPS ของรูปโลโก้ (.png หรือ .ico) ที่เปิดสาธารณะ' +
      (current ? '\n\nลิงก์ปัจจุบัน: ' + current : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return { success: false, cancelled: true };
  var input = String(res.getResponseText() || '').trim();
  if (!/^https:\/\//i.test(input)) {
    ui.alert('กรุณาระบุลิงก์ที่ขึ้นต้นด้วย https:// เท่านั้น');
    return { success: false };
  }
  saveAppFaviconUrl_(input, '');
  ui.alert('บันทึกลิงก์โลโก้แอปเรียบร้อยแล้ว กรุณารีเฟรชหน้าเว็บแอปหรือ Deploy เวอร์ชันใหม่');
  return { success: true, faviconUrl: input };
}

function buildGasManifest_() {
  var serviceUrl = '';
  try {
    if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getService === 'function') {
      serviceUrl = ScriptApp.getService().getUrl() || '';
    }
  } catch (e) {
    serviceUrl = '';
  }
  var startUrl = serviceUrl || '/';
  var manifest = {
    id: startUrl,
    name: 'SSK',
    short_name: 'SSK',
    description: 'SSK Price List & Quotation',
    start_url: startUrl,
    scope: serviceUrl ? serviceUrl.replace(/[^/]*$/, '') : '/',
    display: 'standalone',
    theme_color: '#0F213A',
    background_color: '#0B111B',
    lang: 'th'
  };
  var faviconUrl = getAppFaviconUrl_();
  if (faviconUrl) {
    manifest.icons = [
      {
        src: faviconUrl,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any'
      }
    ];
  }
  return manifest;
}

function escapeHtml_(raw) {
  return String(raw === undefined || raw === null ? '' : raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildApiOnlyStatusHtml_() {
  var serviceUrl = '';
  try {
    if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getService === 'function') {
      serviceUrl = ScriptApp.getService().getUrl() || '';
    }
  } catch (e) {
    serviceUrl = '';
  }

  var ssName = '';
  var ssId = '';
  try {
    REQ_MEMO_ = {};
    var ss = getTargetSpreadsheet_();
    if (ss) {
      ssName = ss.getName() || '';
      ssId = ss.getId() || '';
    }
  } catch (e2) {
    ssName = '';
    ssId = '';
  } finally {
    REQ_MEMO_ = null;
  }

  var safeUrl = escapeHtml_(serviceUrl);
  var sheetStatusHtml = ssId
    ? '<div class="ok-box">เชื่อมต่อ Google Sheet แล้ว: <strong>' +
      escapeHtml_(ssName || 'Google Sheet') +
      '</strong><div class="mono">ID: ' +
      escapeHtml_(ssId) +
      '</div></div>'
    : '<div class="warn-box">ยังไม่ได้ผูกกับไฟล์ Google Sheet (หากสร้างสคริปต์แบบ Standalone ให้รันฟังก์ชัน <code>connectSpreadsheetByUrl("ลิงก์ชีต")</code> ใน Apps Script Editor หรือกำหนดค่า <code>SPREADSHEET_ID</code> ใน Script Properties)</div>';

  var urlBlockHtml = serviceUrl
    ? '<div class="url-box"><div class="label">ลิงก์ Web App API (/exec) สำหรับนำไปฝังในเว็บ (Vercel / GitHub Pages):</div><input id="execUrl" class="url-input" readonly value="' +
      safeUrl +
      '" /><button type="button" class="btn" onclick="copyExec()">คัดลอกลิงก์ /exec</button><span id="copied" class="copied"></span></div>'
    : '<div class="url-box"><div class="label">ลิงก์ Web App API (/exec):</div><div class="hint">คัดลอก URL ที่ลงท้ายด้วย <code>/exec</code> จากหน้าต่าง Deploy ใน Google Apps Script เพื่อนำไปฝังเป็น API ของหน้าเว็บ</div></div>';

  var html =
    '<!doctype html><html lang="th"><head><meta charset="utf-8" />' +
    '<style>' +
    'body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#0b111b;color:#e2e8f0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}' +
    '.card{max-width:640px;width:100%;background:#121c2d;border:1px solid #24324a;border-radius:16px;padding:28px;box-shadow:0 20px 50px rgba(0,0,0,.45)}' +
    '.badge{display:inline-flex;align-items:center;gap:8px;background:rgba(16,185,129,.14);color:#34d399;border:1px solid rgba(52,211,153,.3);padding:6px 12px;border-radius:999px;font-size:13px;font-weight:600}' +
    'h1{margin:14px 0 6px;font-size:21px;color:#fff}' +
    'p{margin:0 0 16px;color:#94a3b8;font-size:14px;line-height:1.6}' +
    '.ok-box{background:rgba(16,185,129,.1);border:1px solid rgba(16,185,129,.3);border-radius:12px;padding:12px 14px;font-size:13px;color:#a7f3d0;margin-bottom:16px}' +
    '.warn-box{background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.35);border-radius:12px;padding:12px 14px;font-size:13px;color:#fde68a;margin-bottom:16px;line-height:1.6}' +
    '.url-box{background:#0b1220;border:1px solid #24324a;border-radius:12px;padding:14px;margin-bottom:16px}' +
    '.label{font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:600}' +
    '.url-input{width:100%;box-sizing:border-box;background:#162235;border:1px solid #334155;color:#f8fafc;border-radius:8px;padding:10px 12px;font-size:13px;font-family:monospace;margin-bottom:10px}' +
    '.btn{background:#2563eb;color:#fff;border:none;border-radius:8px;padding:9px 14px;font-size:13px;font-weight:600;cursor:pointer}' +
    '.btn:hover{background:#1d4ed8}' +
    '.copied{margin-left:10px;font-size:12px;color:#34d399}' +
    '.mono{font-family:monospace;font-size:12px;opacity:.9;margin-top:4px;word-break:break-all}' +
    '.steps{background:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:14px 16px;font-size:13px;color:#cbd5e1;line-height:1.65}' +
    '.steps strong{color:#fff}' +
    'code{background:#1e293b;padding:2px 6px;border-radius:4px;font-size:12px;color:#93c5fd}' +
    '</style></head><body><div class="card">' +
    '<div class="badge">● GAS API Backend พร้อมใช้งาน</div>' +
    '<h1>SSK Price List &amp; Quotation API</h1>' +
    '<p>Google Apps Script ของคุณถูก Deploy และเปิดใช้งานในโหมด API เรียบร้อยแล้ว (กำลังทำงานแบบ API-only เนื่องจากยังไม่มีไฟล์ <code>index.html</code> ในโปรเจกต์ Apps Script)</p>' +
    sheetStatusHtml +
    urlBlockHtml +
    '<div class="steps"><strong>วิธีใช้งานต่อ:</strong><br/>' +
    '1. <strong>กรณีใช้เว็บผ่าน Vercel / GitHub Pages:</strong> คัดลอกลิงก์ <code>/exec</code> ไปฝังในโค้ดเว็บได้เลย ไม่ต้องใส่ไฟล์ <code>index.html</code> ใน Apps Script<br/>' +
    '2. <strong>กรณีต้องการเปิดหน้าแอปจากลิงก์นี้โดยตรง:</strong> เพิ่มไฟล์ HTML ชื่อ <code>index</code> ใน Apps Script แล้วนำโค้ดจากไฟล์ <code>gas/index.html</code> มาวาง จากนั้นกด Deploy เวอร์ชันใหม่</div>' +
    '</div><script>function copyExec(){var el=document.getElementById("execUrl");if(!el)return;el.select();el.setSelectionRange(0,99999);try{navigator.clipboard.writeText(el.value);}catch(e){document.execCommand("copy");}document.getElementById("copied").textContent="คัดลอกแล้ว";}</script></body></html>';

  return HtmlService.createHtmlOutput(html)
    .setTitle('SSK Price List & Quotation — GAS API Ready')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
}

function doGet(e) {
  var params = e && e.parameter ? e.parameter : {};
  if (
    String(params.ping || '') === '1' ||
    String(params.health || '') === '1' ||
    String(params.api || '').toLowerCase() === 'health' ||
    String(params.format || '').toLowerCase() === 'json'
  ) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        status: 200,
        mode: 'gas',
        service: 'ssk-gas-backend'
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
  if (String(params.manifest || '') === '1') {
    return ContentService.createTextOutput(JSON.stringify(buildGasManifest_()))
      .setMimeType(ContentService.MimeType.JSON);
  }
  try {
    var output = HtmlService.createHtmlOutputFromFile('index')
      .setTitle('SSK Price List & Quotation — ระบบบริหารรายการสินค้าและใบเสนอราคา')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
      .addMetaTag('theme-color', '#15181E')
      .addMetaTag('mobile-web-app-capable', 'yes')
      .addMetaTag('apple-mobile-web-app-capable', 'yes')
      .addMetaTag('apple-mobile-web-app-status-bar-style', 'default')
      .addMetaTag('apple-mobile-web-app-title', 'SSK');
    var faviconUrl = getAppFaviconUrl_();
    if (faviconUrl && typeof output.setFaviconUrl === 'function') {
      try {
        output.setFaviconUrl(faviconUrl);
      } catch (err) {
        // ignore unsupported favicon url errors
      }
    }
    return output;
  } catch (htmlErr) {
    // When deployed without index.html in Apps Script, render a clear HTML status page in browsers
    return buildApiOnlyStatusHtml_();
  }
}

/**
 * Remote HTTP JSON RPC endpoint (POST text/plain from Vercel / GitHub Pages / standalone PWA frontend).
 * Uses ContentService JSON output so Google Apps Script serves CORS headers without preflight.
 */
function doPost(e) {
  try {
    var raw =
      e && e.postData && e.postData.contents
        ? String(e.postData.contents).trim()
        : e && e.parameter && e.parameter.payload
          ? String(e.parameter.payload).trim()
          : '{}';
    if (!raw) raw = '{}';
    var req = JSON.parse(raw);
    if (
      req &&
      (req.action === 'upsertProduct' || req.action === 'deleteProduct' || req.action === 'ping')
    ) {
      var supaActionRes = handleSupabaseBackupAction_(req);
      return ContentService.createTextOutput(JSON.stringify(supaActionRes))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var result = gasApiDispatch(req);
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        status: 400,
        message: err && err.message ? err.message : String(err),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Google Sheets custom menu for one-click trigger installation, app icon setup, and cache refresh.
 */
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    ui.createMenu('SSK ระบบซิงค์')
      .addItem('ติดตั้ง Trigger อัตโนมัติ (onEdit / onChange / Keep-Alive)', 'installSyncTriggers')
      .addItem('ล้างแคชและซิงค์ข้อมูลล่าสุด', 'refreshAllSyncCaches')
      .addSeparator()
      .addItem('ตั้งค่า Supabase Realtime (URL & Service Key)', 'configureSupabaseRealtime')
      .addItem('ตั้งค่าแจ้งเตือนปิดแอป (Web Push Relay)', 'configurePushRelay')
      .addItem('ซิงค์สินค้าทั้งหมดเข้า Supabase (ทีละ 500 แถว)', 'syncAllProductsToSupabaseInBatches')
      .addSeparator()
      .addItem('ติดตั้งโลโก้แอป (Google Drive)', 'installAppLogoOnDrive')
      .addItem('ตั้งค่าลิงก์โลโก้แอปเอง (HTTPS)', 'setCustomAppLogoUrl')
      .addItem('ตั้งค่าโฟลเดอร์รูปค้างส่ง (Google Drive)', 'setupBackorderDriveFolder')
      .addSeparator()
      .addItem('ถอนการติดตั้ง Trigger', 'removeSyncTriggers')
      .addToUi();
  } catch (err) {
    // ignore when invoked outside Spreadsheet UI
  }
}

/**
 * Shared edit/change invalidation handler used by simple onEdit and installable triggers.
 */
function handleSheetEditTrigger_(e, allowExternalCalls) {
  var canCallExternal = allowExternalCalls !== false;
  REQ_MEMO_ = {};
  try {
    var range = e && e.range ? e.range : null;
    var sheet = range && typeof range.getSheet === 'function' ? range.getSheet() : null;
    var ss =
      (e && e.source) ||
      (sheet && typeof sheet.getParent === 'function' ? sheet.getParent() : null) ||
      getTargetSpreadsheet_();
    if (!ss) return;

    var mapping = getResolvedMapping_(ss);
    var editedName = sheet ? sheet.getName() : '';
    var changeType = e && e.changeType ? String(e.changeType) : '';

    // Structural changes (insert/remove row, rename sheet, format) invalidate all tabs safely
    if (!editedName || (changeType && changeType !== 'EDIT')) {
      invalidateAllCaches_(ss, mapping);
      if (canCallExternal && changeType === 'REMOVE_ROW') {
        syncDeletedProductRowsToSupabase_(ss, mapping);
      }
      return;
    }

    if (editedName === mapping.products) {
      var prevProductsCache = sheet && range ? getCachedProducts_(ss.getId(), mapping.products) : null;
      var prevHeaderRow = sheet && range ? getCachedHeaderRow_(ss.getId(), mapping.products) : null;
      invalidateProductsCache_(ss, mapping);
      if (sheet && range) {
        recordPriceListEditAuditLogs_(sheet, range, e, prevProductsCache, prevHeaderRow);
      }
      if (canCallExternal && sheet && range) {
        syncEditedProductRangeToSupabase_(sheet, range, e);
      }
    } else if (editedName === mapping.customers) {
      invalidateEntityCache_(ss.getId(), 'customers', mapping.customers);
      if (canCallExternal && sheet && range) {
        notifyDirectSheetTabEdit_('customer', 'อัปเดตข้อมูลลูกค้าใน Google Sheets', sheet, range);
      }
    } else if (editedName === mapping.quotations) {
      invalidateEntityCache_(ss.getId(), 'quotations', mapping.quotations);
      if (canCallExternal && sheet && range) {
        notifyDirectSheetTabEdit_('quotation', 'อัปเดตใบเสนอราคาใน Google Sheets', sheet, range);
      }
    } else if (editedName === mapping.backorders) {
      invalidateEntityCache_(ss.getId(), 'backorders', mapping.backorders);
      if (canCallExternal && sheet && range) {
        notifyDirectSheetTabEdit_('backorder', 'อัปเดตรายการค้างส่งใน Google Sheets', sheet, range);
      }
    } else if (editedName === mapping.users) {
      invalidateEntityCache_(ss.getId(), 'users', mapping.users);
      if (canCallExternal && sheet && range) {
        notifyDirectSheetTabEdit_('user', 'อัปเดตผู้ใช้งานใน Google Sheets', sheet, range);
      }
    }
  } catch (err) {
    // ignore trigger errors so Sheet editing stays instant
  } finally {
    REQ_MEMO_ = null;
  }
}

/**
 * Simple Trigger: fires automatically on direct cell edits when bound to Google Sheets.
 * Cannot invoke UrlFetchApp.fetch, so external sync/push is skipped here.
 */
function onEdit(e) {
  handleSheetEditTrigger_(e, false);
}

/**
 * Installable onEdit Trigger: works even for standalone Web Apps via SPREADSHEET_ID.
 */
function onSheetEditTrigger(e) {
  handleSheetEditTrigger_(e, true);
}

/**
 * Installable onChange Trigger: catches row inserts, deletions, pastes, and tab changes.
 */
function onSheetChangeTrigger(e) {
  handleSheetEditTrigger_(e, true);
}

/**
 * Installs idempotent onEdit + onChange triggers for the connected Spreadsheet.
 * Run this once from Apps Script Editor or from the "SSK ระบบซิงค์" menu in Google Sheets.
 */
function installSyncTriggers() {
  REQ_MEMO_ = {};
  try {
    var ss = getTargetSpreadsheet_();
    if (!ss) {
      throw new Error('ไม่พบไฟล์ Google Sheet สำหรับติดตั้ง Trigger');
    }
    var existing = ScriptApp.getProjectTriggers();
    for (var i = 0; i < existing.length; i++) {
      var fn = existing[i].getHandlerFunction();
      if (
        fn === 'onSheetEditTrigger' ||
        fn === 'onSheetChangeTrigger' ||
        fn === 'keepSupabaseAlive'
      ) {
        ScriptApp.deleteTrigger(existing[i]);
      }
    }
    ScriptApp.newTrigger('onSheetEditTrigger').forSpreadsheet(ss).onEdit().create();
    ScriptApp.newTrigger('onSheetChangeTrigger').forSpreadsheet(ss).onChange().create();
    if (getSupabaseServerConfig_()) {
      ScriptApp.newTrigger('keepSupabaseAlive').timeBased().everyDays(1).atHour(8).create();
    }
    invalidateAllCaches_(ss);
    try {
      SpreadsheetApp.getUi().alert(
        'ติดตั้ง Trigger อัตโนมัติ (onEdit + onChange) สำเร็จแล้ว\nระบบจะอัปเดตข้อมูลเข้าเว็บแอปทันทีเมื่อมีการแก้ไขในชีตนี้'
      );
    } catch (uiErr) {
      // ignore if run headlessly
    }
    return { success: true, spreadsheetId: ss.getId(), triggers: ['onSheetEditTrigger', 'onSheetChangeTrigger'] };
  } finally {
    REQ_MEMO_ = null;
  }
}

/**
 * Removes installable sync triggers created by installSyncTriggers().
 */
function removeSyncTriggers() {
  var existing = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < existing.length; i++) {
    var fn = existing[i].getHandlerFunction();
    if (fn === 'onSheetEditTrigger' || fn === 'onSheetChangeTrigger') {
      ScriptApp.deleteTrigger(existing[i]);
      removed += 1;
    }
  }
  try {
    SpreadsheetApp.getUi().alert('ถอนการติดตั้ง Trigger จำนวน ' + removed + ' รายการเรียบร้อยแล้ว');
  } catch (uiErr) {
    // ignore if run headlessly
  }
  return { success: true, removed: removed };
}

/**
 * Clears all cached tabs immediately so the next Web App poll pulls fresh Sheet values.
 */
function refreshAllSyncCaches() {
  REQ_MEMO_ = {};
  try {
    var ss = getTargetSpreadsheet_();
    if (!ss) return { success: false };
    invalidateAllCaches_(ss);
    try {
      SpreadsheetApp.getUi().alert('ล้างแคชเรียบร้อยแล้ว ระบบจะซิงค์ข้อมูลล่าสุดเข้าเว็บแอปภายในไม่กี่วินาที');
    } catch (uiErr) {
      // ignore
    }
    return { success: true };
  } finally {
    REQ_MEMO_ = null;
  }
}

function getGasSessionSecret_() {
  if (REQ_MEMO_ && REQ_MEMO_.sessionSecret) return REQ_MEMO_.sessionSecret;
  var rawProps = preloadScriptProps_();
  var secret = String(
    (rawProps && rawProps[PROP_SESSION_SECRET]) ||
      PropertiesService.getScriptProperties().getProperty(PROP_SESSION_SECRET) ||
      ''
  ).trim();
  if (secret.length < 16) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    try {
      PropertiesService.getScriptProperties().setProperty(PROP_SESSION_SECRET, secret);
    } catch (e) {
      // ignore ScriptProperties write errors
    }
    if (REQ_MEMO_ && REQ_MEMO_.rawProps) {
      REQ_MEMO_.rawProps[PROP_SESSION_SECRET] = secret;
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.sessionSecret = secret;
  return secret;
}

function utf8BytesToString_(bytes) {
  if (!bytes || !bytes.length) return '';
  var out = [];
  var i = 0;
  while (i < bytes.length) {
    var b1 = bytes[i++] & 0xff;
    if (b1 < 0x80) {
      out.push(String.fromCharCode(b1));
    } else if ((b1 & 0xe0) === 0xc0 && i < bytes.length) {
      var b2 = bytes[i++] & 0xff;
      out.push(String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f)));
    } else if ((b1 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      var b2e = bytes[i++] & 0xff;
      var b3e = bytes[i++] & 0xff;
      out.push(String.fromCharCode(((b1 & 0x0f) << 12) | ((b2e & 0x3f) << 6) | (b3e & 0x3f)));
    } else if ((b1 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      var b2f = bytes[i++] & 0xff;
      var b3f = bytes[i++] & 0xff;
      var b4f = bytes[i++] & 0xff;
      var cp =
        (((b1 & 0x07) << 18) | ((b2f & 0x3f) << 12) | ((b3f & 0x3f) << 6) | (b4f & 0x3f)) -
        0x10000;
      out.push(String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)));
    }
  }
  return out.join('');
}

function base64UrlEncodeStr_(str) {
  var encoded =
    typeof Utilities.base64EncodeWebSafe === 'function'
      ? Utilities.base64EncodeWebSafe(String(str || ''), Utilities.Charset ? Utilities.Charset.UTF_8 : undefined)
      : Utilities.base64Encode(String(str || ''))
          .replace(/\+/g, '-')
          .replace(/\//g, '_');
  return String(encoded || '').replace(/=+$/g, '');
}

function base64UrlEncodeBytes_(bytes) {
  var encoded =
    typeof Utilities.base64EncodeWebSafe === 'function'
      ? Utilities.base64EncodeWebSafe(bytes)
      : Utilities.base64Encode(bytes)
          .replace(/\+/g, '-')
          .replace(/\//g, '_');
  return String(encoded || '').replace(/=+$/g, '');
}

function base64UrlDecodeStr_(b64url) {
  var clean = String(b64url || '').trim();
  if (!clean || !/^[A-Za-z0-9\-_]+$/.test(clean)) return '';
  var padLen = (4 - (clean.length % 4)) % 4;
  var padded = clean.replace(/-/g, '+').replace(/_/g, '/') + new Array(padLen + 1).join('=');
  try {
    var decoded = Utilities.base64Decode(padded);
    return utf8BytesToString_(decoded);
  } catch (e) {
    return '';
  }
}

function utf8StringToBytesGas_(str) {
  var s = String(str === undefined || str === null ? '' : str);
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var cp = s.charCodeAt(i);
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
      var low = s.charCodeAt(++i);
      var full = 0x10000 + (((cp - 0xd800) << 10) | (low - 0xdc00));
      out.push(
        0xf0 | (full >> 18),
        0x80 | ((full >> 12) & 0x3f),
        0x80 | ((full >> 6) & 0x3f),
        0x80 | (full & 0x3f)
      );
    } else {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return out;
}

var SHA256_K_GAS_ = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function sha256BytesGas_(inputBytes) {
  var len = inputBytes.length;
  var bitLenHi = Math.floor((len * 8) / 0x100000000);
  var bitLenLo = (len * 8) >>> 0;
  var paddedLen = Math.ceil((len + 9) / 64) * 64;
  var padded = new Array(paddedLen);
  var i;
  for (i = 0; i < paddedLen; i++) padded[i] = 0;
  for (i = 0; i < len; i++) padded[i] = inputBytes[i] & 0xff;
  padded[len] = 0x80;
  padded[paddedLen - 8] = (bitLenHi >>> 24) & 0xff;
  padded[paddedLen - 7] = (bitLenHi >>> 16) & 0xff;
  padded[paddedLen - 6] = (bitLenHi >>> 8) & 0xff;
  padded[paddedLen - 5] = bitLenHi & 0xff;
  padded[paddedLen - 4] = (bitLenLo >>> 24) & 0xff;
  padded[paddedLen - 3] = (bitLenLo >>> 16) & 0xff;
  padded[paddedLen - 2] = (bitLenLo >>> 8) & 0xff;
  padded[paddedLen - 1] = bitLenLo & 0xff;

  var H0 = 0x6a09e667;
  var H1 = 0xbb67ae85;
  var H2 = 0x3c6ef372;
  var H3 = 0xa54ff53a;
  var H4 = 0x510e527f;
  var H5 = 0x9b05688c;
  var H6 = 0x1f83d9ab;
  var H7 = 0x5be0cd19;
  var W = new Array(64);
  var K = SHA256_K_GAS_;

  for (var offset = 0; offset < paddedLen; offset += 64) {
    for (i = 0; i < 16; i++) {
      var p = offset + i * 4;
      W[i] = ((padded[p] << 24) | (padded[p + 1] << 16) | (padded[p + 2] << 8) | padded[p + 3]) | 0;
    }
    for (i = 16; i < 64; i++) {
      var w15 = W[i - 15];
      var w2 = W[i - 2];
      var s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      var s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    var a = H0;
    var b = H1;
    var c = H2;
    var d = H3;
    var e = H4;
    var f = H5;
    var g = H6;
    var h = H7;
    for (i = 0; i < 64; i++) {
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      var ch = (e & f) ^ ((~e) & g);
      var temp1 = (h + S1 + ch + K[i] + W[i]) | 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      var maj = (a & b) ^ (a & c) ^ (b & c);
      var temp2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }
    H0 = (H0 + a) | 0;
    H1 = (H1 + b) | 0;
    H2 = (H2 + c) | 0;
    H3 = (H3 + d) | 0;
    H4 = (H4 + e) | 0;
    H5 = (H5 + f) | 0;
    H6 = (H6 + g) | 0;
    H7 = (H7 + h) | 0;
  }

  var state = [H0, H1, H2, H3, H4, H5, H6, H7];
  var out = new Array(32);
  for (i = 0; i < 8; i++) {
    out[i * 4] = (state[i] >>> 24) & 0xff;
    out[i * 4 + 1] = (state[i] >>> 16) & 0xff;
    out[i * 4 + 2] = (state[i] >>> 8) & 0xff;
    out[i * 4 + 3] = state[i] & 0xff;
  }
  return out;
}

function hmacSha256BytesGas_(keyBytes, msgBytes) {
  var key = keyBytes.length > 64 ? sha256BytesGas_(keyBytes) : keyBytes;
  var ipad = new Array(64 + msgBytes.length);
  var opad = new Array(64 + 32);
  var i;
  for (i = 0; i < 64; i++) {
    var kb = i < key.length ? (key[i] & 0xff) : 0;
    ipad[i] = kb ^ 0x36;
    opad[i] = kb ^ 0x5c;
  }
  for (i = 0; i < msgBytes.length; i++) {
    ipad[64 + i] = msgBytes[i] & 0xff;
  }
  var inner = sha256BytesGas_(ipad);
  for (i = 0; i < 32; i++) {
    opad[64 + i] = inner[i];
  }
  return sha256BytesGas_(opad);
}

function bytesToHexGas_(bytes) {
  var hexChars = '0123456789abcdef';
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] & 0xff;
    out += hexChars.charAt((b >>> 4) & 0x0f) + hexChars.charAt(b & 0x0f);
  }
  return out;
}

function hexToBytesGas_(hex) {
  var clean = String(hex || '').trim().toLowerCase();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) return null;
  var out = new Array(clean.length / 2);
  for (var i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) & 0xff;
  }
  return out;
}

function pbkdf2HmacSha256Gas_(password, saltBytes, iterations, dkLen) {
  var pwdBytes = utf8StringToBytesGas_(password);
  var blocks = Math.ceil(dkLen / 32);
  var dk = [];
  for (var blockIdx = 1; blockIdx <= blocks; blockIdx++) {
    var saltBlock = saltBytes.slice();
    saltBlock.push(
      (blockIdx >>> 24) & 0xff,
      (blockIdx >>> 16) & 0xff,
      (blockIdx >>> 8) & 0xff,
      blockIdx & 0xff
    );
    var u = hmacSha256BytesGas_(pwdBytes, saltBlock);
    var t = u.slice();
    for (var iter = 1; iter < iterations; iter++) {
      u = hmacSha256BytesGas_(pwdBytes, u);
      for (var k = 0; k < 32; k++) {
        t[k] ^= u[k];
      }
    }
    for (var j = 0; j < t.length && dk.length < dkLen; j++) {
      dk.push(t[j] & 0xff);
    }
  }
  return dk;
}

function isPasswordHashGas_(stored) {
  return typeof stored === 'string' && stored.trim().indexOf(PASSWORD_HASH_PREFIX_) === 0;
}

function hashPasswordGas_(plaintext) {
  var pwd = String(plaintext === undefined || plaintext === null ? '' : plaintext).trim();
  if (!pwd) return '';
  var entropy =
    Utilities.getUuid() +
    ':' +
    Utilities.getUuid() +
    ':' +
    Utilities.getUuid() +
    ':' +
    String(new Date().getTime());
  var saltBytes = sha256BytesGas_(utf8StringToBytesGas_(entropy)).slice(0, 16);
  var derived = pbkdf2HmacSha256Gas_(pwd, saltBytes, PASSWORD_PBKDF2_ITERATIONS_, 32);
  return (
    PASSWORD_HASH_PREFIX_ +
    PASSWORD_PBKDF2_ITERATIONS_ +
    '$' +
    bytesToHexGas_(saltBytes) +
    '$' +
    bytesToHexGas_(derived)
  );
}

function verifyPasswordGas_(plaintext, stored) {
  var pwd = String(plaintext === undefined || plaintext === null ? '' : plaintext).trim();
  var rawStored = typeof stored === 'string' ? stored.trim() : '';
  if (!pwd || !rawStored) return false;

  if (!isPasswordHashGas_(rawStored)) {
    var pwdDigest = bytesToHexGas_(sha256BytesGas_(utf8StringToBytesGas_(pwd)));
    var storedDigest = bytesToHexGas_(sha256BytesGas_(utf8StringToBytesGas_(rawStored)));
    return constantTimeEqualStr_(pwdDigest, storedDigest);
  }

  var parts = rawStored.split('$');
  if (parts.length !== 5 || parts[1] !== 'ssk-pbkdf2') return false;
  var iterations = parseInt(parts[2], 10);
  if (!isFinite(iterations) || iterations < 1000 || iterations > 1000000) return false;
  var saltBytes = hexToBytesGas_(parts[3]);
  var expectedBytes = hexToBytesGas_(parts[4]);
  if (!saltBytes || !expectedBytes || saltBytes.length < 8 || expectedBytes.length === 0) return false;
  var actualBytes = pbkdf2HmacSha256Gas_(pwd, saltBytes, iterations, expectedBytes.length);
  return constantTimeEqualStr_(bytesToHexGas_(actualBytes), bytesToHexGas_(expectedBytes));
}

function getUserTokenVersionsMapGas_() {
  if (REQ_MEMO_ && REQ_MEMO_.userTokenVersions) return REQ_MEMO_.userTokenVersions;
  var rawProps = preloadScriptProps_();
  var rawJson = String(
    (rawProps && rawProps[PROP_USER_TOKEN_VERSIONS]) ||
      PropertiesService.getScriptProperties().getProperty(PROP_USER_TOKEN_VERSIONS) ||
      ''
  ).trim();
  var map = {};
  if (rawJson) {
    try {
      var parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === 'object') map = parsed;
    } catch (e) {
      map = {};
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.userTokenVersions = map;
  return map;
}

function getUserTokenVersionGas_(username) {
  var key = String(username || '').trim().toLowerCase();
  if (!key) return 1;
  var map = getUserTokenVersionsMapGas_();
  var v = Number(map[key]);
  return isFinite(v) && v >= 1 ? Math.floor(v) : 1;
}

function bumpUserTokenVersionGas_(username) {
  var key = String(username || '').trim().toLowerCase();
  if (!key) return 1;
  var map = Object.assign({}, getUserTokenVersionsMapGas_());
  var cur = Number(map[key]);
  var next = (isFinite(cur) && cur >= 1 ? Math.floor(cur) : 1) + 1;
  map[key] = next;
  var encoded = JSON.stringify(map);
  try {
    PropertiesService.getScriptProperties().setProperty(PROP_USER_TOKEN_VERSIONS, encoded);
  } catch (e) {
    // ignore ScriptProperties errors
  }
  if (REQ_MEMO_) {
    REQ_MEMO_.userTokenVersions = map;
    if (REQ_MEMO_.rawProps) REQ_MEMO_.rawProps[PROP_USER_TOKEN_VERSIONS] = encoded;
  }
  return next;
}

function constantTimeEqualStr_(a, b) {
  var sa = String(a === undefined || a === null ? '' : a);
  var sb = String(b === undefined || b === null ? '' : b);
  var diff = sa.length ^ sb.length;
  var maxLen = Math.max(sa.length, sb.length);
  for (var i = 0; i < maxLen; i++) {
    var ca = i < sa.length ? sa.charCodeAt(i) : 0;
    var cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function signGasSessionToken_(username, role, ttlMs, tokenVersion) {
  var cleanUser = String(username || '').trim();
  var nowMs = new Date().getTime();
  var effectiveTtl = typeof ttlMs === 'number' && ttlMs > 0 ? ttlMs : SESSION_TOKEN_TTL_MS;
  var ver =
    typeof tokenVersion === 'number' && isFinite(tokenVersion) && tokenVersion >= 1
      ? Math.floor(tokenVersion)
      : getUserTokenVersionGas_(cleanUser);
  var payload = {
    sub: cleanUser,
    role: normalizeRoleName_(role || 'Sale'),
    ver: ver,
    iat: nowMs,
    exp: nowMs + effectiveTtl,
    iss: 'ssk-gas'
  };
  var payloadSegment = base64UrlEncodeStr_(JSON.stringify(payload));
  var signingInput = SESSION_TOKEN_PREFIX + '.' + payloadSegment;
  var sigBytes = Utilities.computeHmacSha256Signature(signingInput, getGasSessionSecret_());
  var sigSegment = base64UrlEncodeBytes_(sigBytes);
  return {
    token: signingInput + '.' + sigSegment,
    expiresAt: new Date(payload.exp).toISOString()
  };
}

function verifyGasSessionToken_(rawToken) {
  if (typeof rawToken !== 'string') return { valid: false, reason: 'missing' };
  var token = rawToken.trim();
  if (!token) return { valid: false, reason: 'missing' };
  var parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== SESSION_TOKEN_PREFIX || !parts[1] || !parts[2]) {
    return { valid: false, reason: 'malformed' };
  }
  var signingInput = parts[0] + '.' + parts[1];
  var expectedSigBytes = Utilities.computeHmacSha256Signature(signingInput, getGasSessionSecret_());
  var expectedSig = base64UrlEncodeBytes_(expectedSigBytes);
  if (!constantTimeEqualStr_(parts[2], expectedSig)) {
    return { valid: false, reason: 'signature' };
  }
  var payloadText = base64UrlDecodeStr_(parts[1]);
  if (!payloadText) return { valid: false, reason: 'malformed' };
  var parsed = null;
  try {
    parsed = JSON.parse(payloadText);
  } catch (e) {
    return { valid: false, reason: 'malformed' };
  }
  if (
    !parsed ||
    typeof parsed.sub !== 'string' ||
    !parsed.sub.trim() ||
    parsed.iss !== 'ssk-gas' ||
    typeof parsed.exp !== 'number' ||
    !isFinite(parsed.exp)
  ) {
    return { valid: false, reason: 'invalid-claims' };
  }
  if (new Date().getTime() >= parsed.exp) {
    return { valid: false, reason: 'expired' };
  }
  return {
    valid: true,
    username: parsed.sub.trim(),
    role: normalizeRoleName_(parsed.role || 'Sale'),
    tokenVersion:
      typeof parsed.ver === 'number' && isFinite(parsed.ver) && parsed.ver >= 1
        ? Math.floor(parsed.ver)
        : 1,
    iat:
      typeof parsed.iat === 'number' && isFinite(parsed.iat)
        ? parsed.iat
        : null,
    exp: parsed.exp
  };
}

function shouldRenewGasSessionToken_(iatMs, nowMs) {
  if (typeof iatMs !== 'number' || !isFinite(iatMs)) return false;
  var current = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : new Date().getTime();
  return current - iatMs >= SESSION_TOKEN_RENEW_AFTER_MS;
}

function isValidGasMirrorSecret_(providedSecret) {
  var supplied = String(providedSecret || '').trim();
  if (!supplied) return false;
  var rawProps = preloadScriptProps_();
  var configured = String(
    (rawProps && rawProps[PROP_GAS_MIRROR_SECRET]) ||
      PropertiesService.getScriptProperties().getProperty(PROP_GAS_MIRROR_SECRET) ||
      ''
  ).trim();
  if (!configured || configured.length < 16) return false;
  return constantTimeEqualStr_(configured, supplied);
}

function normalizeOwnerKey_(value) {
  return String(value === undefined || value === null ? '' : value).trim().toLowerCase();
}

function isPrivilegedRoleGas_(role) {
  var norm = normalizeRoleName_(role);
  return norm === 'Super Admin' || norm === 'Admin';
}

function canDeleteNotificationsGas_(role) {
  return normalizeRoleName_(role) === 'Super Admin';
}

function canAssignCustomerOwnersGas_(role) {
  return isPrivilegedRoleGas_(role);
}

function resolveCustomerByRefGas_(customers, customerId, customerName) {
  var list = Array.isArray(customers) ? customers : [];
  var cid = normalizeOwnerKey_(customerId);
  if (cid) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c) continue;
      if (normalizeOwnerKey_(c.id) === cid || normalizeOwnerKey_(c.code) === cid) {
        return c;
      }
    }
  }
  var cname = normalizeOwnerKey_(customerName);
  if (cname) {
    for (var j = 0; j < list.length; j++) {
      var c2 = list[j];
      if (c2 && normalizeOwnerKey_(c2.name) === cname) {
        return c2;
      }
    }
  }
  return null;
}

function canViewCustomerGas_(actor, customer) {
  if (!actor || !normalizeOwnerKey_(actor.username) || !customer) return false;
  if (isPrivilegedRoleGas_(actor.role)) return true;
  var ownerKey = normalizeOwnerKey_(customer.ownerUsername);
  return Boolean(ownerKey) && ownerKey === normalizeOwnerKey_(actor.username);
}

function resolveEffectiveQuotationOwnerGas_(quotation, customers) {
  if (!quotation) return '';
  var explicit = String(quotation.ownerUsername || '').trim();
  if (explicit) return explicit;
  var linked = resolveCustomerByRefGas_(customers, quotation.customerId, quotation.customerName);
  return linked && linked.ownerUsername ? String(linked.ownerUsername).trim() : '';
}

function canViewQuotationGas_(actor, quotation, customers) {
  if (!actor || !normalizeOwnerKey_(actor.username) || !quotation) return false;
  if (isPrivilegedRoleGas_(actor.role)) return true;
  var actorKey = normalizeOwnerKey_(actor.username);
  var creatorKey = normalizeOwnerKey_(quotation.createdBy);
  if (creatorKey && creatorKey === actorKey) return true;
  var ownerKey = normalizeOwnerKey_(resolveEffectiveQuotationOwnerGas_(quotation, customers));
  return Boolean(ownerKey) && ownerKey === actorKey;
}

function canDeleteQuotationGas_(actor, quotation, customers) {
  return canViewQuotationGas_(actor, quotation, customers);
}

function resolveEffectiveBackorderOwnerGas_(backorder, customers) {
  if (!backorder) return '';
  var explicit = String(backorder.ownerUsername || '').trim();
  if (explicit) return explicit;
  var linked = resolveCustomerByRefGas_(customers, backorder.customerId, backorder.customerName);
  return linked && linked.ownerUsername ? String(linked.ownerUsername).trim() : '';
}

function canViewBackorderGas_(actor, backorder, customers) {
  if (!actor || !normalizeOwnerKey_(actor.username) || !backorder) return false;
  var normRole = normalizeRoleName_(actor.role);
  if (normRole !== 'Super Admin' && normRole !== 'Admin' && normRole !== 'Sale') return false;
  if (isPrivilegedRoleGas_(normRole)) return true;
  var actorKey = normalizeOwnerKey_(actor.username);
  var ownerKey = normalizeOwnerKey_(resolveEffectiveBackorderOwnerGas_(backorder, customers));
  return Boolean(ownerKey) && ownerKey === actorKey;
}

function doesRecordBelongToCustomerGas_(record, customer) {
  if (!record || !customer) return false;
  var recCid = normalizeOwnerKey_(record.customerId);
  var custCode = normalizeOwnerKey_(customer.code);
  var custId = normalizeOwnerKey_(customer.id);
  if (recCid && ((custCode && recCid === custCode) || (custId && recCid === custId))) {
    return true;
  }
  if (!recCid) {
    var recCname = normalizeOwnerKey_(record.customerName);
    var custName = normalizeOwnerKey_(customer.name);
    if (recCname && custName && recCname === custName) {
      return true;
    }
  }
  return false;
}

function extractBracketTokensGas_(text) {
  var tokens = [];
  var str = String(text || '');
  var regex = /\[([^\]]{1,60})\]/g;
  var m;
  while ((m = regex.exec(str)) !== null) {
    var clean = String(m[1] || '').trim();
    if (clean) tokens.push(clean);
  }
  return tokens;
}

function canViewNotificationGas_(actor, notification, context) {
  if (!actor || !normalizeOwnerKey_(actor.username) || !notification) return false;
  if (isPrivilegedRoleGas_(actor.role)) return true;
  var cat = String(notification.category || '').trim();
  if (cat === 'system' || cat === 'product') return true;
  if (cat === 'user') return false;

  var actorKey = normalizeOwnerKey_(actor.username);
  var targetIdKey = normalizeOwnerKey_(notification.targetId);
  var explicitOwnerKey = normalizeOwnerKey_(notification.targetOwnerUsername);
  var explicitCreatorKey = normalizeOwnerKey_(notification.targetCreatedBy);
  var customers = context && Array.isArray(context.customers) ? context.customers : [];
  var quotations = context && Array.isArray(context.quotations) ? context.quotations : [];
  var backorders = context && Array.isArray(context.backorders) ? context.backorders : [];

  if (cat === 'customer') {
    var bracketCodes = extractBracketTokensGas_(notification.message);
    for (var ci = 0; ci < customers.length; ci++) {
      var c = customers[ci];
      if (!c) continue;
      var cCodeKey = normalizeOwnerKey_(c.code);
      var cIdKey = normalizeOwnerKey_(c.id);
      var codeMatch = false;
      for (var bi = 0; bi < bracketCodes.length; bi++) {
        if (normalizeOwnerKey_(bracketCodes[bi]) === cCodeKey) {
          codeMatch = true;
          break;
        }
      }
      if ((targetIdKey && (cIdKey === targetIdKey || cCodeKey === targetIdKey)) || codeMatch) {
        return canViewCustomerGas_(actor, c);
      }
    }
    return Boolean(explicitOwnerKey) && explicitOwnerKey === actorKey;
  }

  if (cat === 'quotation') {
    for (var qi = 0; qi < quotations.length; qi++) {
      var q = quotations[qi];
      if (q && targetIdKey && normalizeOwnerKey_(q.quoteNumber) === targetIdKey) {
        return canViewQuotationGas_(actor, q, customers);
      }
    }
    return (
      (Boolean(explicitOwnerKey) && explicitOwnerKey === actorKey) ||
      (Boolean(explicitCreatorKey) && explicitCreatorKey === actorKey)
    );
  }

  if (cat === 'backorder') {
    for (var boi = 0; boi < backorders.length; boi++) {
      var b = backorders[boi];
      if (b && targetIdKey && normalizeOwnerKey_(b.id) === targetIdKey) {
        return canViewBackorderGas_(actor, b, customers);
      }
    }
    return Boolean(explicitOwnerKey) && explicitOwnerKey === actorKey;
  }

  return false;
}

function canViewAuditLogEntryGas_(actor, entry, context) {
  if (!actor || !normalizeOwnerKey_(actor.username) || !entry) return false;
  if (isPrivilegedRoleGas_(actor.role)) return true;
  if (entry.category === 'product_price') return true;

  var actorKey = normalizeOwnerKey_(actor.username);
  var customers = context && Array.isArray(context.customers) ? context.customers : [];
  var quotations = context && Array.isArray(context.quotations) ? context.quotations : [];
  var beforeObj = entry.before && typeof entry.before === 'object' ? entry.before : {};

  if (entry.category === 'backorder_delete') {
    var boBeforeOwner = normalizeOwnerKey_(beforeObj.ownerUsername);
    if (boBeforeOwner) return boBeforeOwner === actorKey;
    var boMatchedCust = resolveCustomerByRefGas_(customers, beforeObj.customerId, beforeObj.customerName);
    return boMatchedCust ? canViewCustomerGas_(actor, boMatchedCust) : false;
  }

  if (entry.category === 'payment_term' && entry.targetType === 'customer') {
    var custTargetKey = normalizeOwnerKey_(entry.targetId);
    for (var ci = 0; ci < customers.length; ci++) {
      var c = customers[ci];
      if (c && (normalizeOwnerKey_(c.code) === custTargetKey || normalizeOwnerKey_(c.id) === custTargetKey)) {
        return canViewCustomerGas_(actor, c);
      }
    }
    var custBeforeOwner = normalizeOwnerKey_(beforeObj.ownerUsername);
    return Boolean(custBeforeOwner) && custBeforeOwner === actorKey;
  }

  if (entry.targetType === 'quotation' || entry.category === 'quotation_delete') {
    var qTargetKey = normalizeOwnerKey_(entry.targetId);
    for (var qi = 0; qi < quotations.length; qi++) {
      var q = quotations[qi];
      if (q && normalizeOwnerKey_(q.quoteNumber) === qTargetKey) {
        return canViewQuotationGas_(actor, q, customers);
      }
    }
    var qBeforeOwner = normalizeOwnerKey_(beforeObj.ownerUsername);
    var qBeforeCreator = normalizeOwnerKey_(beforeObj.createdBy);
    if (qBeforeOwner || qBeforeCreator) {
      return qBeforeOwner === actorKey || qBeforeCreator === actorKey;
    }
    var qMatchedCust = resolveCustomerByRefGas_(customers, beforeObj.customerId, beforeObj.customerName);
    if (qMatchedCust) return canViewCustomerGas_(actor, qMatchedCust);
    return normalizeOwnerKey_(entry.actorUsername) === actorKey;
  }

  return false;
}

function filterCustomersForActorGas_(actor, customers) {
  var list = Array.isArray(customers) ? customers : [];
  if (!actor) return [];
  if (isPrivilegedRoleGas_(actor.role)) return list.slice();
  return list.filter(function (c) { return canViewCustomerGas_(actor, c); });
}

function filterQuotationsForActorGas_(actor, quotations, customers) {
  var list = Array.isArray(quotations) ? quotations : [];
  if (!actor) return [];
  if (isPrivilegedRoleGas_(actor.role)) return list.slice();
  return list.filter(function (q) { return canViewQuotationGas_(actor, q, customers); });
}

function filterBackordersForActorGas_(actor, backorders, customers) {
  var list = Array.isArray(backorders) ? backorders : [];
  if (!actor) return [];
  var normRole = normalizeRoleName_(actor.role);
  if (normRole !== 'Super Admin' && normRole !== 'Admin' && normRole !== 'Sale') return [];
  if (isPrivilegedRoleGas_(normRole)) return list.slice();
  return list.filter(function (b) { return canViewBackorderGas_(actor, b, customers); });
}

function filterNotificationsForActorGas_(actor, notifications, context) {
  var list = Array.isArray(notifications) ? notifications : [];
  if (!actor) return [];
  if (isPrivilegedRoleGas_(actor.role)) return list.slice();
  return list.filter(function (n) { return canViewNotificationGas_(actor, n, context); });
}

function filterAuditLogsForActorGas_(actor, auditLogs, context) {
  var list = Array.isArray(auditLogs) ? auditLogs : [];
  if (!actor) return [];
  if (isPrivilegedRoleGas_(actor.role)) return list.slice();
  return list.filter(function (entry) { return canViewAuditLogEntryGas_(actor, entry, context); });
}

function resolveCanonicalOwnerUsernameGas_(ss, mapping, requestedOwner, options) {
  var clean = String(requestedOwner === undefined || requestedOwner === null ? '' : requestedOwner).trim();
  if (!clean) return '';
  var key = clean.toLowerCase();
  var users = readUsers_(ss, mapping.users);
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username || '').trim().toLowerCase() === key) {
      return users[i].username;
    }
  }
  // Cache-miss guard: refresh Users tab once before concluding the account does not exist.
  var skipRefresh = options && options.noRefresh === true;
  if (!skipRefresh && ss && mapping && mapping.users) {
    invalidateEntityCache_(ss.getId(), 'users', mapping.users);
    var freshUsers = readUsers_(ss, mapping.users);
    for (var j = 0; j < freshUsers.length; j++) {
      if (String(freshUsers[j].username || '').trim().toLowerCase() === key) {
        return freshUsers[j].username;
      }
    }
  }
  return '';
}

function getAssignableUsersGas_(ss, mapping) {
  var users = readUsers_(ss, mapping.users);
  var out = [];
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (!u || !u.username) continue;
    out.push({
      id: u.id,
      username: u.username,
      name: u.name || u.username,
      role: normalizeRoleName_(u.role),
      status: u.status || 'Active'
    });
  }
  return out;
}

function getQueryParamGas_(rawPath, paramName) {
  var qIndex = String(rawPath || '').indexOf('?');
  if (qIndex === -1) return '';
  var queryString = String(rawPath || '').slice(qIndex + 1);
  var pairs = queryString.split('&');
  var target = String(paramName || '');
  for (var i = 0; i < pairs.length; i++) {
    var eqIndex = pairs[i].indexOf('=');
    var key = eqIndex === -1 ? pairs[i] : pairs[i].slice(0, eqIndex);
    var decodedKey = '';
    try {
      decodedKey = decodeURIComponent(key.replace(/\+/g, ' '));
    } catch (_e) {
      decodedKey = key;
    }
    if (decodedKey === target) {
      var val = eqIndex === -1 ? '' : pairs[i].slice(eqIndex + 1);
      try {
        return decodeURIComponent(val.replace(/\+/g, ' ')).trim();
      } catch (_e2) {
        return String(val || '').trim();
      }
    }
  }
  return '';
}

function filterCustomersByOwnerGas_(customers, rawOwner) {
  var list = Array.isArray(customers) ? customers : [];
  var clean = String(rawOwner || '').trim();
  if (!clean || clean.toLowerCase() === 'all') return list.slice();
  var target = clean.toLowerCase();
  var isUnassigned = target === '__unassigned__';
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var c = list[i];
    if (!c) continue;
    var ownerKey = String(c.ownerUsername || '').trim().toLowerCase();
    if (isUnassigned) {
      if (!ownerKey) out.push(c);
    } else if (ownerKey === target) {
      out.push(c);
    }
  }
  return out;
}

/**
 * Main RPC entry point invoked from React via google.script.run.gasApiDispatch(req)
 */
function gasApiDispatch(request) {
  REQ_MEMO_ = {};
  try {
    var req = request || {};
    var method = String(req.method || 'GET').toUpperCase();
    var rawPath = String(req.path || '/api/health');
    var path = rawPath.split('?')[0];
    var body = req.body && typeof req.body === 'object' ? req.body : {};
    var reqUsername = String(req.username || body.username || '').trim();
    var clientId = String(req.clientId || body.clientId || '').trim();
    var sessionToken = String(req.sessionToken || body.sessionToken || '').trim();
    var mirrorSecret = String(req.mirrorSecret || body.mirrorSecret || '').trim();

    if (method === 'GET' && path === '/api/health') {
      return { success: true, status: 200, mode: 'gas' };
    }

    if (method === 'POST' && path === '/api/auth/login') {
      return handleLogin_(body, clientId);
    }

    var tokenVerification = sessionToken ? verifyGasSessionToken_(sessionToken) : { valid: false };
    var isTrustedMirror =
      clientId === 'express-mirror' && isValidGasMirrorSecret_(mirrorSecret) && Boolean(reqUsername);

    if (method === 'POST' && path === '/api/auth/logout') {
      var verifiedLogoutUser = tokenVerification.valid
        ? tokenVerification.username
        : isTrustedMirror
          ? reqUsername
          : '';
      var remainingOnline = verifiedLogoutUser
        ? removePresence_(verifiedLogoutUser, clientId)
        : getOnlineUsersList_();
      return { success: true, status: 200, onlineUsers: remainingOnline };
    }

    if (!tokenVerification.valid && !isTrustedMirror) {
      return errRes_(401, 'กรุณาเข้าสู่ระบบ (Session หมดอายุหรือไม่ถูกต้อง)');
    }
    if (
      tokenVerification.valid &&
      !isTrustedMirror &&
      (tokenVerification.tokenVersion || 1) !== getUserTokenVersionGas_(tokenVerification.username)
    ) {
      return errRes_(401, 'กรุณาเข้าสู่ระบบใหม่ (Session ถูกเพิกถอนแล้ว)');
    }

    var ss = getTargetSpreadsheet_();
    if (!ss) {
      return errRes_(
        404,
        'ไม่พบ Google Sheet ที่เชื่อมต่อ กรุณาสร้าง Apps Script จากเมนู ส่วนขยาย > Apps Script ในไฟล์ Sheet หรือกำหนด SPREADSHEET_ID ใน Script Properties'
      );
    }

    var mapping = getResolvedMapping_(ss);
    var authedUsername = tokenVerification.valid ? tokenVerification.username : reqUsername;
    var actor = getActor_(ss, mapping, authedUsername);
    if (!actor || actor.status !== 'Active') {
      return errRes_(401, 'กรุณาเข้าสู่ระบบ');
    }

    var shouldAttemptRenew =
      tokenVerification.valid &&
      !isTrustedMirror &&
      shouldRenewGasSessionToken_(tokenVerification.iat, new Date().getTime());

    var dispatchRes = (function () {
    if (method === 'POST' && path === '/api/presence/ping') {
      return {
        success: true,
        status: 200,
        onlineUsers: touchPresence_(actor, clientId)
      };
    }

    if (method === 'GET' && path === '/api/sync') {
      var syncOwnerParam = String(getQueryParamGas_(rawPath, 'owner') || body.owner || '').trim();
      if (syncOwnerParam && !isPrivilegedRoleGas_(actor.role)) {
        return errRes_(403, 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กรองผู้รับผิดชอบได้');
      }
      var isFresh = rawPath.indexOf('fresh=1') !== -1 || Boolean(body.fresh);
      if (isFresh) {
        invalidateAllCaches_(ss, mapping);
      }
      return handleSync_(ss, mapping, actor, clientId, body.knownHashes);
    }

    // Products
    if (method === 'POST' && path === '/api/products') {
      return handleAddProduct_(ss, mapping, actor, clientId, body);
    }
    if (method === 'POST' && path === '/api/products/import-csv') {
      return handleImportCsv_(ss, mapping, actor, clientId, body);
    }
    if (path.indexOf('/api/products/') === 0) {
      var prodId = decodeURIComponent(path.slice('/api/products/'.length));
      if (method === 'PUT') {
        return handleUpdateProduct_(ss, mapping, actor, clientId, prodId, body);
      }
      if (method === 'DELETE') {
        return handleDeleteProduct_(ss, mapping, actor, clientId, prodId);
      }
    }

    // Customers
    if (method === 'POST' && path === '/api/customers/bulk-assign-owner') {
      return handleBulkAssignCustomerOwners_(ss, mapping, actor, clientId, body);
    }
    if (method === 'GET' && path === '/api/customers') {
      var listOwnerParam = String(getQueryParamGas_(rawPath, 'owner') || body.owner || '').trim();
      if (listOwnerParam && !isPrivilegedRoleGas_(actor.role)) {
        return errRes_(403, 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กรองผู้รับผิดชอบได้');
      }
      var allCustList = readCustomers_(ss, mapping.customers);
      var visibleCustList = isPrivilegedRoleGas_(actor.role)
        ? (listOwnerParam ? filterCustomersByOwnerGas_(allCustList, listOwnerParam) : allCustList)
        : filterCustomersForActorGas_(actor, allCustList);
      return { success: true, status: 200, customers: visibleCustList };
    }
    if (method === 'GET' && path.indexOf('/api/customers/') === 0) {
      var reqCustId = decodeURIComponent(path.slice('/api/customers/'.length));
      var allCusts = readCustomers_(ss, mapping.customers);
      var foundCust = null;
      for (var ci = 0; ci < allCusts.length; ci++) {
        if (allCusts[ci].id === reqCustId || allCusts[ci].code === reqCustId) {
          foundCust = allCusts[ci];
          break;
        }
      }
      if (!foundCust) return errRes_(404, 'ไม่พบข้อมูลลูกค้า');
      if (!canViewCustomerGas_(actor, foundCust)) {
        return errRes_(403, 'ไม่มีสิทธิ์เข้าถึงข้อมูลลูกค้ารายนี้');
      }
      return { success: true, status: 200, customer: foundCust };
    }
    if (method === 'POST' && path === '/api/customers') {
      return handleUpsertCustomer_(ss, mapping, actor, clientId, body);
    }
    if (method === 'DELETE' && path.indexOf('/api/customers/') === 0) {
      var custId = decodeURIComponent(path.slice('/api/customers/'.length));
      return handleDeleteCustomer_(ss, mapping, actor, clientId, custId);
    }

    // Quotations
    if (method === 'GET' && path === '/api/quotations/next-number') {
      var quotations = readQuotations_(ss, mapping.quotations);
      return {
        success: true,
        status: 200,
        quoteNumber: getNextQuoteNumber_(quotations)
      };
    }
    if (method === 'GET' && path.indexOf('/api/quotations/') === 0) {
      var reqQNum = decodeURIComponent(path.slice('/api/quotations/'.length));
      var allQuotes = readQuotations_(ss, mapping.quotations);
      var allCustsForQ = readCustomers_(ss, mapping.customers);
      var foundQ = null;
      for (var qi = 0; qi < allQuotes.length; qi++) {
        if (allQuotes[qi].quoteNumber === reqQNum) {
          foundQ = allQuotes[qi];
          break;
        }
      }
      if (!foundQ) return errRes_(404, 'ไม่พบใบเสนอราคา');
      if (!canViewQuotationGas_(actor, foundQ, allCustsForQ)) {
        return errRes_(403, 'ไม่มีสิทธิ์เข้าถึงใบเสนอราคานี้');
      }
      return { success: true, status: 200, quotation: foundQ };
    }
    if (method === 'POST' && path === '/api/quotations') {
      return handleSaveQuotation_(ss, mapping, actor, clientId, body);
    }
    if (method === 'DELETE' && path.indexOf('/api/quotations/') === 0) {
      var qNum = decodeURIComponent(path.slice('/api/quotations/'.length));
      return handleDeleteQuotation_(ss, mapping, actor, clientId, qNum);
    }

    // Backorders (Super Admin & Admin manage; Sale read-only for own customers)
    if (method === 'GET' && path.indexOf('/api/backorders/') === 0) {
      var reqBoId = decodeURIComponent(path.slice('/api/backorders/'.length));
      var allBos = readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders);
      var allCustsForBo = readCustomers_(ss, mapping.customers);
      var foundBo = null;
      for (var boi = 0; boi < allBos.length; boi++) {
        if (allBos[boi].id === reqBoId) {
          foundBo = allBos[boi];
          break;
        }
      }
      if (!foundBo) return errRes_(404, 'ไม่พบรายการค้างส่ง');
      if (!canViewBackorderGas_(actor, foundBo, allCustsForBo)) {
        return errRes_(403, 'ไม่มีสิทธิ์เข้าถึงรายการค้างส่งนี้');
      }
      return { success: true, status: 200, backorder: foundBo };
    }
    if (method === 'POST' && path === '/api/backorders') {
      return handleSaveBackorder_(ss, mapping, actor, clientId, body);
    }
    if (method === 'DELETE' && path.indexOf('/api/backorders/') === 0) {
      var boId = decodeURIComponent(path.slice('/api/backorders/'.length));
      return handleDeleteBackorder_(ss, mapping, actor, clientId, boId);
    }

    // Users (Super Admin only)
    if (method === 'GET' && path === '/api/users') {
      if (actor.role !== 'Super Admin') {
        return errRes_(403, 'ไม่มีสิทธิ์เข้าถึงข้อมูลผู้ใช้งาน (เฉพาะ Super Admin เท่านั้น)');
      }
      return {
        success: true,
        status: 200,
        users: readUsers_(ss, mapping.users)
      };
    }
    if (method === 'POST' && path === '/api/users') {
      return handleSaveUser_(ss, mapping, actor, clientId, body);
    }
    if (method === 'DELETE' && path.indexOf('/api/users/') === 0) {
      var targetUserId = decodeURIComponent(path.slice('/api/users/'.length));
      return handleDeleteUser_(ss, mapping, actor, clientId, targetUserId);
    }

    // Audit Logs (All roles can view scoped entries, Super Admin only can delete)
    if (method === 'GET' && path === '/api/audit-logs') {
      if (!canViewAuditLogsGas_(actor.role)) {
        return errRes_(403, 'ไม่มีสิทธิ์เข้าถึงประวัติการแก้ไข');
      }
      var logCtx = {
        customers: readCustomers_(ss, mapping.customers),
        quotations: readQuotations_(ss, mapping.quotations),
        backorders: readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders)
      };
      return {
        success: true,
        status: 200,
        auditLogs: filterAuditLogsForActorGas_(actor, getAuditLogs_(), logCtx)
      };
    }
    if (method === 'DELETE' && path.indexOf('/api/audit-logs/') === 0) {
      if (actor.role !== 'Super Admin') {
        return errRes_(403, 'เฉพาะ Super Admin เท่านั้นที่สามารถลบประวัติการแก้ไขได้');
      }
      var logId = decodeURIComponent(path.slice('/api/audit-logs/'.length));
      return {
        success: true,
        status: 200,
        auditLogs: deleteAuditLogGas_(logId)
      };
    }
    if (method === 'DELETE' && path === '/api/audit-logs') {
      if (actor.role !== 'Super Admin') {
        return errRes_(403, 'เฉพาะ Super Admin เท่านั้นที่สามารถลบประวัติการแก้ไขได้');
      }
      return {
        success: true,
        status: 200,
        auditLogs: clearAuditLogsGas_()
      };
    }

    // Notifications (Read is allowed for all users; deletion strictly Super Admin only)
    if (method === 'POST' && path === '/api/notifications/read-all') {
      var notifCtxAll = {
        customers: readCustomers_(ss, mapping.customers),
        quotations: readQuotations_(ss, mapping.quotations),
        backorders: readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders)
      };
      return {
        success: true,
        status: 200,
        notifications: filterNotificationsForActorGas_(
          actor,
          markNotificationsRead_(actor.username),
          notifCtxAll
        ),
        onlineUsers: touchPresence_(actor, clientId)
      };
    }
    if (method === 'POST' && path.indexOf('/api/notifications/') === 0 && path.slice(-5) === '/read') {
      var notifId = decodeURIComponent(path.slice('/api/notifications/'.length, -5));
      var notifCtxOne = {
        customers: readCustomers_(ss, mapping.customers),
        quotations: readQuotations_(ss, mapping.quotations),
        backorders: readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders)
      };
      return {
        success: true,
        status: 200,
        notifications: filterNotificationsForActorGas_(
          actor,
          markSingleNotificationRead_(actor.username, notifId),
          notifCtxOne
        ),
        onlineUsers: touchPresence_(actor, clientId)
      };
    }
    if (method === 'DELETE' && path.indexOf('/api/notifications/') === 0) {
      if (!canDeleteNotificationsGas_(actor.role)) {
        return errRes_(403, 'เฉพาะ Super Admin เท่านั้นที่สามารถลบการแจ้งเตือนได้');
      }
      var delNotifId = decodeURIComponent(path.slice('/api/notifications/'.length));
      return {
        success: true,
        status: 200,
        notifications: deleteSingleNotification_(delNotifId),
        onlineUsers: touchPresence_(actor, clientId)
      };
    }
    if (method === 'DELETE' && path === '/api/notifications') {
      if (!canDeleteNotificationsGas_(actor.role)) {
        return errRes_(403, 'เฉพาะ Super Admin เท่านั้นที่สามารถล้างการแจ้งเตือนทั้งหมดได้');
      }
      saveNotifications_([]);
      return {
        success: true,
        status: 200,
        notifications: [],
        onlineUsers: touchPresence_(actor, clientId)
      };
    }

    // Sheets Settings & Sync controls
    if (method === 'GET' && path === '/api/sheets/status') {
      return {
        success: true,
        status: 200,
        sheetsConfig: buildSheetsConfig_(ss, mapping),
        serviceAccount: getGasServiceStatus_()
      };
    }
    if (method === 'POST' && path === '/api/sheets/inspect') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
        return errRes_(403, 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่ตั้งค่า Google Sheets ได้');
      }
      return handleInspectSheet_(body);
    }
    if (method === 'POST' && path === '/api/sheets/create') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
        return errRes_(403, 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่สร้าง Google Sheet ได้');
      }
      return handleCreateSpreadsheet_(ss, mapping, actor, body);
    }
    if (method === 'POST' && path === '/api/sheets/connect') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
        return errRes_(403, 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่เชื่อมต่อ Google Sheet ได้');
      }
      return handleConnectSpreadsheet_(actor, body);
    }
    if (method === 'POST' && path === '/api/sheets/settings') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
        return errRes_(403, 'ไม่มีสิทธิ์เปลี่ยนการตั้งค่า Google Sheets');
      }
      return handleUpdateSheetsSettings_(ss, mapping, body);
    }
    if (method === 'DELETE' && path === '/api/sheets/disconnect') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
        return errRes_(403, 'ไม่มีสิทธิ์ยกเลิกการเชื่อมต่อ Google Sheets');
      }
      invalidateAllCaches_(ss, mapping);
      PropertiesService.getScriptProperties().deleteProperty(PROP_SPREADSHEET_ID);
      PropertiesService.getScriptProperties().deleteProperty(PROP_SHEETS_CONFIG);
      REQ_MEMO_ = {};
      return { success: true, status: 200 };
    }
    if (method === 'POST' && path === '/api/sheets/pull') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
        return errRes_(403, 'ไม่มีสิทธิ์ดึงข้อมูลทั้งระบบจาก Google Sheets (เฉพาะ Admin หรือ Super Admin)');
      }
      invalidateAllCaches_(ss, mapping);
      var pulledProducts = readProducts_(ss, mapping.products);
      var allPulledCusts = readCustomers_(ss, mapping.customers);
      var pulledCustomers = filterCustomersForActorGas_(actor, allPulledCusts);
      var pulledQuotations = filterQuotationsForActorGas_(actor, readQuotations_(ss, mapping.quotations), allPulledCusts);
      var summaryParts = [
        'สินค้า ' + pulledProducts.length + ' รายการ',
        'ลูกค้า ' + pulledCustomers.length + ' รายการ',
        'ใบเสนอราคา ' + pulledQuotations.length + ' ใบ'
      ];
      if (actor.role === 'Super Admin' || actor.role === 'Admin' || actor.role === 'Sale') {
        var pulledBackorders = filterBackordersForActorGas_(
          actor,
          readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders),
          allPulledCusts
        );
        summaryParts.push('รายการค้างส่ง ' + pulledBackorders.length + ' รายการ');
      }
      if (actor.role === 'Super Admin') {
        var pulledUsers = readUsers_(ss, mapping.users);
        summaryParts.push('ผู้ใช้งาน ' + pulledUsers.length + ' บัญชี');
      }
      var summaryPull = 'ดึงข้อมูลจาก Google Sheets (' + summaryParts.join(', ') + ')';
      var cfgPull = updateSheetsMeta_(ss, mapping, 'sheets-to-app', summaryPull);
      return {
        success: true,
        status: 200,
        changed: true,
        summary: summaryPull,
        sheetsConfig: cfgPull,
        onlineUsers: touchPresence_(actor, clientId)
      };
    }
    if (method === 'POST' && path === '/api/sheets/push') {
      if (actor.role !== 'Super Admin' && actor.role !== 'Admin' && actor.role !== 'Sale') {
        return errRes_(403, 'ไม่มีสิทธิ์อัปเดตข้อมูล');
      }
      var targets = Array.isArray(body.targets) ? body.targets : ['products', 'customers', 'quotations'];
      var allowed = filterAllowedTargets_(targets, actor.role);
      if (allowed.length === 0) {
        return errRes_(403, 'บัญชีของคุณไม่มีสิทธิ์อัปเดตแท็บนี้ใน Google Sheets');
      }
      var summaryPush = 'ข้อมูลอยู่ใน Google Sheets เรียบร้อยแล้ว (' + allowed.join(', ') + ')';
      var cfgPush = updateSheetsMeta_(ss, mapping, 'app-to-sheets', summaryPush);
      return {
        success: true,
        status: 200,
        summary: summaryPush,
        sheetsConfig: cfgPush,
        onlineUsers: touchPresence_(actor, clientId)
      };
    }

    return errRes_(404, 'ไม่พบ Endpoint: ' + method + ' ' + path);
    })();

    if (
      shouldAttemptRenew &&
      dispatchRes &&
      typeof dispatchRes === 'object' &&
      dispatchRes.success !== false &&
      (typeof dispatchRes.status !== 'number' || dispatchRes.status < 400)
    ) {
      var currentActor = getActor_(ss, mapping, tokenVerification.username);
      var currentTokenVersion = getUserTokenVersionGas_(tokenVerification.username);
      if (
        currentActor &&
        currentActor.status === 'Active' &&
        (tokenVerification.tokenVersion || 1) === currentTokenVersion
      ) {
        var renewedSession = signGasSessionToken_(
          currentActor.username,
          currentActor.role,
          undefined,
          currentTokenVersion
        );
        dispatchRes.renewedSessionToken = renewedSession.token;
      }
    }
    return dispatchRes;
  } catch (err) {
    return errRes_(500, err && err.message ? String(err.message) : 'เกิดข้อผิดพลาดใน Google Apps Script');
  } finally {
    REQ_MEMO_ = null;
  }
}

function errRes_(status, message, extra) {
  var out = { success: false, status: status, message: message };
  if (extra && typeof extra === 'object') {
    for (var k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) {
        out[k] = extra[k];
      }
    }
  }
  return out;
}

function acquireWriteLock_() {
  var lock = LockService.getScriptLock();
  if (typeof lock.tryLock === 'function') {
    var acquired = lock.tryLock(10000);
    if (!acquired) {
      return null;
    }
    return lock;
  }
  lock.waitLock(10000);
  return lock;
}

function getGasServiceStatus_() {
  if (REQ_MEMO_ && REQ_MEMO_.serviceStatus) return REQ_MEMO_.serviceStatus;
  var email = '';
  var webAppUrl = '';
  try {
    email = Session.getEffectiveUser().getEmail() || '';
  } catch (e) {
    email = '';
  }
  try {
    if (typeof ScriptApp !== 'undefined' && typeof ScriptApp.getService === 'function') {
      webAppUrl = ScriptApp.getService().getUrl() || '';
    }
  } catch (e2) {
    webAppUrl = '';
  }
  var res = {
    configured: true,
    clientEmail: email || null,
    mode: 'gas',
    webAppUrl: webAppUrl || null
  };
  if (REQ_MEMO_) REQ_MEMO_.serviceStatus = res;
  return res;
}

function getTargetSpreadsheet_() {
  if (REQ_MEMO_ && REQ_MEMO_.ss !== undefined) return REQ_MEMO_.ss;
  var found = null;
  preloadScriptProps_();
  var savedId = String((REQ_MEMO_ && REQ_MEMO_.rawProps && REQ_MEMO_.rawProps[PROP_SPREADSHEET_ID]) || '').trim();
  if (!savedId) {
    savedId = String(PropertiesService.getScriptProperties().getProperty(PROP_SPREADSHEET_ID) || '').trim();
  }
  if (!savedId && DEFAULT_SPREADSHEET_ID) {
    savedId = String(DEFAULT_SPREADSHEET_ID).trim();
  }
  if (savedId) {
    try {
      found = SpreadsheetApp.openById(savedId);
    } catch (e) {
      found = null;
    }
  }
  if (!found) {
    try {
      found = SpreadsheetApp.getActiveSpreadsheet();
    } catch (e) {
      found = null;
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.ss = found;
  return found;
}

/**
 * Helper for standalone Apps Script projects to bind a Google Sheet by URL or ID from the Editor.
 */
function connectSpreadsheetByUrl(spreadsheetUrlOrId) {
  var sheetId = extractSpreadsheetId_(spreadsheetUrlOrId);
  if (!sheetId) {
    throw new Error('ลิงก์หรือ Spreadsheet ID ไม่ถูกต้อง');
  }
  var targetSs = SpreadsheetApp.openById(sheetId);
  PropertiesService.getScriptProperties().setProperty(PROP_SPREADSHEET_ID, targetSs.getId());
  var available = getAvailableTabNames_(targetSs, true);
  var mapping = resolveTabMapping_(available);
  ensureSheetWithHeaders_(targetSs, mapping.products, PRODUCT_HEADERS);
  ensureSheetWithHeaders_(targetSs, mapping.quotations, QUOTATION_HEADERS);
  ensureSheetWithHeaders_(targetSs, mapping.customers, CUSTOMER_HEADERS);
  ensureSheetWithHeaders_(targetSs, mapping.backorders, BACKORDER_HEADERS);
  seedUsersIfEmpty_(targetSs, mapping.users);
  invalidateAllCaches_(targetSs, mapping);
  var cfg = updateSheetsMeta_(targetSs, mapping, 'sheets-to-app', 'เชื่อมต่อ Google Sheet สำเร็จ');
  return { success: true, spreadsheetId: targetSs.getId(), sheetsConfig: cfg };
}

function extractSpreadsheetId_(input) {
  var trimmed = String(input || '').trim();
  if (!trimmed) return null;
  var urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,120})/);
  if (urlMatch && urlMatch[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{15,120}$/.test(trimmed)) return trimmed;
  return null;
}

function getAvailableTabNames_(ss, skipCache) {
  var ssId = ss.getId();
  if (!skipCache && REQ_MEMO_ && REQ_MEMO_.availableTabs && REQ_MEMO_.availableTabsSsId === ssId) {
    return REQ_MEMO_.availableTabs;
  }
  if (!skipCache) {
    try {
      var cachedRaw = CacheService.getScriptCache().get(CACHE_TABS_PREFIX + '_' + ssId);
      if (cachedRaw) {
        var cachedTabs = JSON.parse(cachedRaw);
        if (Array.isArray(cachedTabs) && cachedTabs.length > 0) {
          if (REQ_MEMO_) {
            REQ_MEMO_.availableTabs = cachedTabs;
            REQ_MEMO_.availableTabsSsId = ssId;
          }
          return cachedTabs;
        }
      }
    } catch (e) {
      // ignore cache read error
    }
  }
  var tabs = ss.getSheets().map(function (s) {
    return s.getName();
  });
  try {
    var map = {};
    map[CACHE_TABS_PREFIX + '_' + ssId] = JSON.stringify(tabs);
    CacheService.getScriptCache().putAll(map, METADATA_CACHE_TTL_SEC);
  } catch (e2) {
    // ignore cache write error
  }
  if (REQ_MEMO_) {
    REQ_MEMO_.availableTabs = tabs;
    REQ_MEMO_.availableTabsSsId = ssId;
  }
  return tabs;
}

function resolveTabMapping_(availableTabs, preferred) {
  var pref = preferred || {};
  function findMatch(candidate, fallbacks, defaultName) {
    if (candidate && availableTabs.indexOf(candidate) !== -1) return candidate;
    for (var i = 0; i < fallbacks.length; i++) {
      var fb = String(fallbacks[i] || '').trim().toLowerCase();
      for (var j = 0; j < availableTabs.length; j++) {
        if (availableTabs[j].trim().toLowerCase() === fb) {
          return availableTabs[j];
        }
      }
    }
    return candidate || defaultName;
  }

  var productsHeuristic = DEFAULT_MAPPING.products;
  for (var k = 0; k < availableTabs.length; k++) {
    var tName = availableTabs[k];
    if (tName.indexOf('สินค้า') !== -1 || tName.toLowerCase().indexOf('price') !== -1) {
      productsHeuristic = tName;
      break;
    }
  }

  return {
    products: findMatch(
      pref.products,
      [DEFAULT_MAPPING.products, 'รายการสินค้า', 'PriceList', productsHeuristic],
      DEFAULT_MAPPING.products
    ),
    quotations: findMatch(
      pref.quotations,
      [DEFAULT_MAPPING.quotations, 'ประวัติใบเสนอราคา', 'Quotation History', 'Quotations'],
      DEFAULT_MAPPING.quotations
    ),
    customers: findMatch(
      pref.customers,
      [DEFAULT_MAPPING.customers, 'Customers'],
      DEFAULT_MAPPING.customers
    ),
    backorders: findMatch(
      pref.backorders,
      [DEFAULT_MAPPING.backorders, 'blackorders', 'Backorders', 'ค้างส่ง', 'ข้อมูลค้างส่ง'],
      DEFAULT_MAPPING.backorders
    ),
    categoryRules: findMatch(
      pref.categoryRules,
      [DEFAULT_MAPPING.categoryRules, 'Category_Rules', 'CategoryRules', 'category_rules', 'หมวดหมู่สินค้า', 'ประเภทสินค้า'],
      DEFAULT_MAPPING.categoryRules
    ),
    users: findMatch(
      pref.users,
      [DEFAULT_MAPPING.users, 'USERS'],
      DEFAULT_MAPPING.users
    )
  };
}

function preloadScriptProps_() {
  if (REQ_MEMO_ && REQ_MEMO_.rawProps !== undefined) return REQ_MEMO_.rawProps;
  var propsObj = null;
  try {
    var store = PropertiesService.getScriptProperties();
    if (typeof store.getProperties === 'function') {
      propsObj = store.getProperties() || {};
    }
  } catch (e) {
    propsObj = null;
  }
  if (REQ_MEMO_) REQ_MEMO_.rawProps = propsObj;
  return propsObj;
}

function getSavedConfigObj_() {
  if (REQ_MEMO_ && REQ_MEMO_.savedConfig !== undefined) return REQ_MEMO_.savedConfig;
  var rawProps = preloadScriptProps_();
  var raw =
    rawProps && rawProps[PROP_SHEETS_CONFIG] !== undefined
      ? rawProps[PROP_SHEETS_CONFIG]
      : PropertiesService.getScriptProperties().getProperty(PROP_SHEETS_CONFIG);
  var parsed = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      parsed = null;
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.savedConfig = parsed;
  return parsed;
}

function getResolvedMapping_(ss) {
  if (REQ_MEMO_ && REQ_MEMO_.mapping && REQ_MEMO_.mappingSsId === ss.getId()) {
    return REQ_MEMO_.mapping;
  }
  var available = getAvailableTabNames_(ss);
  var saved = getSavedConfigObj_();
  var preferred = saved && saved.spreadsheetId === ss.getId() ? saved.tabMapping : null;
  var mapping = resolveTabMapping_(available, preferred);
  if (REQ_MEMO_) {
    REQ_MEMO_.mapping = mapping;
    REQ_MEMO_.mappingSsId = ss.getId();
  }
  return mapping;
}

function buildSheetsConfig_(ss, mapping, preferLiveMeta) {
  var saved = getSavedConfigObj_();
  var sameSheet = saved && saved.spreadsheetId === ss.getId();
  var title =
    !preferLiveMeta && sameSheet && saved.spreadsheetTitle
      ? saved.spreadsheetTitle
      : ss.getName();
  var url =
    !preferLiveMeta && sameSheet && saved.spreadsheetUrl
      ? saved.spreadsheetUrl
      : ss.getUrl();
  return {
    spreadsheetId: ss.getId(),
    spreadsheetTitle: title,
    spreadsheetUrl: url,
    tabMapping: mapping,
    availableTabs: getAvailableTabNames_(ss, Boolean(preferLiveMeta)),
    autoSyncEnabled: sameSheet && typeof saved.autoSyncEnabled === 'boolean' ? saved.autoSyncEnabled : true,
    lastSyncedAt: (sameSheet && saved.lastSyncedAt) || new Date().toISOString(),
    lastSyncDirection: (sameSheet && saved.lastSyncDirection) || 'sheets-to-app',
    lastSyncSummary: (sameSheet && saved.lastSyncSummary) || 'เชื่อมต่อตรงผ่าน Google Apps Script',
    lastError: null
  };
}

function updateSheetsMeta_(ss, mapping, direction, summary) {
  var cfg = buildSheetsConfig_(ss, mapping);
  cfg.lastSyncedAt = new Date().toISOString();
  cfg.lastSyncDirection = direction;
  cfg.lastSyncSummary = summary;
  PropertiesService.getScriptProperties().setProperty(PROP_SHEETS_CONFIG, JSON.stringify(cfg));
  if (REQ_MEMO_) REQ_MEMO_.savedConfig = cfg;
  return cfg;
}

function ensureSheetWithHeaders_(ss, tabName, headers) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    if (REQ_MEMO_) REQ_MEMO_.availableTabs = null;
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}

function columnIndexToA1Letter_(colNumber) {
  var n = Math.max(1, Number(colNumber) || 1);
  var letters = '';
  while (n > 0) {
    var rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

function isOwnerLikeColumnKey_(keyName) {
  return keyName === 'ownerUsername' || keyName === 'createdBy';
}

function isHeaderMatchingKey_(headerText, aliases, keyName) {
  if (!aliases || !keyName || !aliases[keyName]) return false;
  var norm = normalizeHeaderKey_(headerText);
  if (!norm) return false;
  var rawAliases = aliases[keyName];
  for (var i = 0; i < rawAliases.length; i++) {
    if (normalizeHeaderKey_(rawAliases[i]) === norm) return true;
  }
  return false;
}

function isPaymentTermToken_(val) {
  var s = String(val === undefined || val === null ? '' : val).trim();
  if (!s) return false;
  return (
    /^\d+\s*(วัน|days?)?$/i.test(s) ||
    /^(เงินสด|สด|cash|cod|credit|เครดิต|โอน|โอนเงิน)$/i.test(s)
  );
}

function isPaymentTermValidationRule_(rule) {
  if (!rule || typeof rule.getCriteriaType !== 'function' || typeof rule.getCriteriaValues !== 'function') {
    return false;
  }
  try {
    var criteriaType = rule.getCriteriaType();
    var valueInListEnum =
      typeof SpreadsheetApp !== 'undefined' &&
      SpreadsheetApp &&
      SpreadsheetApp.DataValidationCriteria
        ? SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST
        : 'VALUE_IN_LIST';
    var typeStr = String(criteriaType || '');
    if (criteriaType !== valueInListEnum && typeStr !== 'VALUE_IN_LIST') {
      return false;
    }
    var criteriaValues = rule.getCriteriaValues();
    if (!Array.isArray(criteriaValues) || !Array.isArray(criteriaValues[0])) {
      return false;
    }
    var allowed = criteriaValues[0];
    var nonEmptyCount = 0;
    for (var i = 0; i < allowed.length; i++) {
      var token = String(allowed[i] === undefined || allowed[i] === null ? '' : allowed[i]).trim();
      if (!token) continue;
      if (!isPaymentTermToken_(token)) return false;
      nonEmptyCount += 1;
    }
    return nonEmptyCount > 0;
  } catch (e) {
    return false;
  }
}

function columnHasOnlyPaymentTermOrEmptyValues_(sheet, colNumber, startRow, numRows) {
  if (!sheet || numRows <= 0) return false;
  var vals = sheet.getRange(startRow, colNumber, numRows, 1).getDisplayValues();
  var nonEmpty = 0;
  for (var i = 0; i < vals.length; i++) {
    var v = String(vals[i] && vals[i][0] !== undefined ? vals[i][0] : '').trim();
    if (!v) continue;
    if (!isPaymentTermToken_(v)) return false;
    nonEmpty += 1;
  }
  return nonEmpty > 0;
}

function columnHasPaymentTermValidation_(sheet, colNumber, startRow, numRows) {
  if (!sheet || numRows <= 0) return false;
  var range = sheet.getRange(startRow, colNumber, numRows, 1);
  if (!range || typeof range.getDataValidations !== 'function') return false;
  try {
    var validations = range.getDataValidations();
    for (var r = 0; r < validations.length; r++) {
      if (isPaymentTermValidationRule_(validations[r] && validations[r][0])) {
        return true;
      }
    }
  } catch (e) {
    return false;
  }
  return false;
}

function clearStalePaymentValidationOnColumn_(sheet, colNumber, startRow, numRows, headerText, keyName, aliases) {
  if (!sheet || numRows <= 0 || !isOwnerLikeColumnKey_(keyName)) return 0;
  if (aliases && aliases.paymentTerm && isHeaderMatchingKey_(headerText, aliases, 'paymentTerm')) {
    return 0;
  }
  if (String(headerText || '').trim() !== '' && !isHeaderMatchingKey_(headerText, aliases, keyName)) {
    return 0;
  }
  var range = sheet.getRange(startRow, colNumber, numRows, 1);
  if (!range || typeof range.getDataValidations !== 'function' || typeof range.clearDataValidations !== 'function') {
    return 0;
  }
  var validations;
  try {
    validations = range.getDataValidations();
  } catch (e) {
    return 0;
  }
  var clearedCount = 0;
  var runStart = -1;
  var runLen = 0;
  for (var r = 0; r < validations.length; r++) {
    var isStale = isPaymentTermValidationRule_(validations[r] && validations[r][0]);
    if (isStale) {
      if (runStart === -1) {
        runStart = startRow + r;
        runLen = 1;
      } else {
        runLen += 1;
      }
      clearedCount += 1;
    } else if (runStart !== -1) {
      sheet.getRange(runStart, colNumber, runLen, 1).clearDataValidations();
      runStart = -1;
      runLen = 0;
    }
  }
  if (runStart !== -1) {
    sheet.getRange(runStart, colNumber, runLen, 1).clearDataValidations();
  }
  return clearedCount;
}

function getFreshHeaderInfo_(sheet, aliases, orderKeys) {
  if (!sheet) return { isHeader: false, headerRow: [], indices: {} };
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { isHeader: false, headerRow: [], indices: {} };
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var resolved = resolveHeaderColumnMap_(headerRow, aliases, orderKeys);
  return {
    isHeader: resolved.isHeader,
    headerRow: headerRow,
    indices: resolved.indices
  };
}

function writeHeaderCellSafe_(sheet, colNumber, headerText, keyName, aliases) {
  var cell = sheet.getRange(1, colNumber, 1, 1);
  if (isOwnerLikeColumnKey_(keyName)) {
    clearStalePaymentValidationOnColumn_(sheet, colNumber, 1, 1, headerText, keyName, aliases);
  }
  cell.setValues([[headerText]]);
}

function writeOwnerCellSafe_(sheet, rowNum, colIdx, value, headerText, keyName, aliases) {
  var colNumber = colIdx + 1;
  var cell = sheet.getRange(rowNum, colNumber, 1, 1);
  clearStalePaymentValidationOnColumn_(sheet, colNumber, rowNum, 1, headerText, keyName, aliases);
  try {
    cell.setValues([[value]]);
  } catch (err) {
    var msg = err && err.message ? String(err.message) : String(err || '');
    if (/data validation/i.test(msg)) {
      var cleared = clearStalePaymentValidationOnColumn_(sheet, colNumber, rowNum, 1, headerText, keyName, aliases);
      if (cleared > 0) {
        cell.setValues([[value]]);
        return;
      }
      var cellRef = columnIndexToA1Letter_(colNumber) + String(rowNum);
      throw new Error(
        'ไม่สามารถบันทึกผู้รับผิดชอบลงเซลล์ ' +
          cellRef +
          ' (คอลัมน์ "' +
          String(headerText || keyName) +
          '") ได้ เนื่องจากมีกฎตรวจสอบข้อมูล (Data Validation) ใน Google Sheet: ' +
          msg
      );
    }
    throw err;
  }
}

function ensureMissingHeaderColumns_(sheet, orderKeys, aliases, defaultHeaders, keysToEnsure) {
  if (!sheet || !keysToEnsure || keysToEnsure.length === 0) return;
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return;
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var resolved = resolveHeaderColumnMap_(headerRow, aliases, orderKeys);
  if (!resolved.isHeader) return;
  var dirtyHeader = false;
  var nextAppendCol = headerRow.length + 1;
  var dataRowCount = lastRow >= 2 ? lastRow - 1 : 0;

  for (var i = 0; i < keysToEnsure.length; i++) {
    var k = keysToEnsure[i];
    var defIdx = orderKeys.indexOf(k);
    var headerLabel = defIdx >= 0 && defaultHeaders[defIdx] ? defaultHeaders[defIdx] : '';
    if (!headerLabel) continue;
    var colIdx = resolved.indices[k];
    var existingHeaderText =
      colIdx >= 0 && colIdx < headerRow.length ? String(headerRow[colIdx] || '').trim() : '';

    if (colIdx === -1 || colIdx >= headerRow.length) {
      var targetCol = nextAppendCol;
      // Avoid claiming an empty-header column that already holds payment-term data/validation
      if (isOwnerLikeColumnKey_(k) && dataRowCount > 0) {
        while (
          columnHasOnlyPaymentTermOrEmptyValues_(sheet, targetCol, 2, dataRowCount) &&
          columnHasPaymentTermValidation_(sheet, targetCol, 2, dataRowCount)
        ) {
          targetCol += 1;
        }
      }
      writeHeaderCellSafe_(sheet, targetCol, headerLabel, k, aliases);
      if (isOwnerLikeColumnKey_(k) && dataRowCount > 0) {
        clearStalePaymentValidationOnColumn_(sheet, targetCol, 2, dataRowCount, headerLabel, k, aliases);
      }
      nextAppendCol = targetCol + 1;
      dirtyHeader = true;
    } else if (!existingHeaderText) {
      // Blank header cell claimed by default index
      if (
        isOwnerLikeColumnKey_(k) &&
        dataRowCount > 0 &&
        columnHasOnlyPaymentTermOrEmptyValues_(sheet, colIdx + 1, 2, dataRowCount) &&
        columnHasPaymentTermValidation_(sheet, colIdx + 1, 2, dataRowCount)
      ) {
        var fallbackCol = nextAppendCol;
        writeHeaderCellSafe_(sheet, fallbackCol, headerLabel, k, aliases);
        clearStalePaymentValidationOnColumn_(sheet, fallbackCol, 2, dataRowCount, headerLabel, k, aliases);
        nextAppendCol = fallbackCol + 1;
      } else {
        writeHeaderCellSafe_(sheet, colIdx + 1, headerLabel, k, aliases);
        if (isOwnerLikeColumnKey_(k) && dataRowCount > 0) {
          clearStalePaymentValidationOnColumn_(sheet, colIdx + 1, 2, dataRowCount, headerLabel, k, aliases);
        }
      }
      dirtyHeader = true;
    } else if (isOwnerLikeColumnKey_(k) && dataRowCount > 0) {
      clearStalePaymentValidationOnColumn_(sheet, colIdx + 1, 2, dataRowCount, existingHeaderText, k, aliases);
    }
  }

  if (dirtyHeader) {
    var ssId =
      REQ_MEMO_ && REQ_MEMO_.ss
        ? REQ_MEMO_.ss.getId()
        : sheet.getParent()
          ? sheet.getParent().getId()
          : '';
    if (ssId && sheet.getName()) {
      invalidateHeaderCache_(ssId, sheet.getName());
    }
  }
}

function seedUsersIfEmpty_(ss, usersTabName) {
  var sheet = ss.getSheetByName(usersTabName);
  var existing = sheet ? readSheetRows_(sheet) : [];
  var hasHeaderOnly =
    existing.length === 1 &&
    resolveHeaderColumnMap_(existing[0], USER_ALIASES_, USER_ORDER_).isHeader;
  var hasRows =
    existing.length > 1 ||
    (existing.length === 1 && !hasHeaderOnly && String(existing[0][0] || '').trim() !== '');
  if (!sheet || !hasRows) {
    var target = ensureSheetWithHeaders_(ss, usersTabName, USER_HEADERS);
    if (target.getLastRow() <= 1) {
      var seed = [
        ['admin', hashPasswordGas_('1234'), 'Super Admin', 'ผู้ดูแลระบบสูงสุด', 'Active', ''],
        ['staff1', hashPasswordGas_('123'), 'Admin', 'พนักงานขาย 1', 'Active', ''],
        ['user1', hashPasswordGas_('123'), 'Sale', 'ผู้ใช้งานทั่วไป', 'Active', '']
      ];
      target.getRange(2, 1, seed.length, USER_HEADERS.length).setValues(seed);
    }
  }
}

function readSheetRows_(sheet) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) return [];
  return sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
}

function normalizeRoleName_(raw) {
  var lower = String(raw || '').trim().toLowerCase();
  if (
    lower === 'super admin' ||
    lower === 'superadmin' ||
    lower === 'super_admin' ||
    lower === 'super-admin'
  ) {
    return 'Super Admin';
  }
  if (lower === 'admin' || lower === 'แอดมิน' || lower === 'ผู้ดูแลระบบ') return 'Admin';
  return 'Sale';
}

function normalizePaymentTerm_(raw) {
  var val = String(raw === undefined || raw === null ? '' : raw).trim();
  if (!val) return '30';
  var lower = val.toLowerCase();
  if (
    val.indexOf('สด') !== -1 ||
    lower === 'cash' ||
    lower === 'cod' ||
    val === '0' ||
    /^0\s*(วัน|days?)$/i.test(val)
  ) {
    return 'เงินสด';
  }
  var numMatch = val.match(/\d+/);
  if (numMatch && (/^\d+$/.test(val) || /(เครดิต|credit|วัน|day|net)/i.test(val))) {
    var days = parseInt(numMatch[0], 10);
    if (days === 0) return 'เงินสด';
    return String(days);
  }
  return val;
}

function normalizeValidDays_(raw) {
  var val = String(raw || '').trim();
  if (!val) return '30';
  var numMatch = val.match(/\d+/);
  if (numMatch) {
    return String(Math.max(1, parseInt(numMatch[0], 10)));
  }
  return val;
}

function detectCategoryCode_(code, name, explicitCategory) {
  var rawExplicit = String(explicitCategory === undefined || explicitCategory === null ? '' : explicitCategory)
    .replace(/\u00a0/g, ' ')
    .trim();
  if (rawExplicit) {
    return rawExplicit;
  }
  var prefix = String(code || '').trim().split('-')[0];
  var desc = String(name || '').toLowerCase();
  if (
    ['04', '05', '09'].indexOf(prefix) !== -1 ||
    /(คีม|ค้อน|ไขควง|ประแจ|ตลับเมตร|เลื่อย|สว่าน|ใบตัด|ใบเจียร|กระดาษทราย|ถุงมือ|แว่นตา|เซฟตี้|วัดระดับ)/.test(desc)
  ) {
    return 'TOOLS';
  }
  if (
    ['06', '07', '08', '18'].indexOf(prefix) !== -1 ||
    /(เกรียง|ปูน|ก่อสร้าง|บันได|ซิลิโคน|กาว|สี|สเปรย์|ก๊อก|วาล์ว|ท่อ|ประปา|สายไฟ|ปลั๊ก|สวิตช์|หลอดไฟ|เอ็น)/.test(desc)
  ) {
    return 'CONSTRUCTION';
  }
  return 'HARDWARE';
}

function normalizeDiscountCol_(val) {
  var raw = String(val === undefined || val === null ? '' : val).replace(/\s*\(แถม\)\s*/g, '').trim();
  if (!raw) return '0%';
  var cleaned = raw.replace(/,/g, '').trim();
  if (/^-?\d+(\.\d+)?%$/.test(cleaned)) {
    var numPct = parseFloat(cleaned.replace('%', ''));
    return isNaN(numPct) ? cleaned : Math.round(numPct * 10000) / 10000 + '%';
  }
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
    var num = parseFloat(cleaned);
    if (isNaN(num)) return raw;
    if (cleaned.indexOf('.') !== -1 && Math.abs(num) > 0 && Math.abs(num) < 1) {
      return Math.round(num * 10000) / 100 + '%';
    }
    return num + '%';
  }
  return raw;
}

function normalizeCashCol_(val) {
  var raw = String(val === undefined || val === null ? '' : val).trim();
  if (!raw) return '3%';
  var lower = raw.toLowerCase();
  if (lower === 'net' || raw === '-' || raw === 'ไม่มี') return '0%';
  var cleaned = raw.replace(/,/g, '').trim();
  if (/^-?\d+(\.\d+)?%$/.test(cleaned)) {
    var numPct = parseFloat(cleaned.replace('%', ''));
    return isNaN(numPct) ? cleaned : Math.max(0, numPct) + '%';
  }
  var num = parseFloat(cleaned);
  if (!isNaN(num)) {
    if (cleaned.indexOf('.') !== -1 && Math.abs(num) > 0 && Math.abs(num) < 1) {
      return Math.max(0, Math.round(num * 10000) / 100) + '%';
    }
    return Math.max(0, num) + '%';
  }
  return '3%';
}

function parseNumericAmount_(val, fallback) {
  if (typeof val === 'number') {
    return isFinite(val) ? val : (fallback !== undefined ? fallback : 0);
  }
  var raw = String(val === undefined || val === null ? '' : val)
    .replace(/,/g, '')
    .replace(/[฿บาทTHB\s]/gi, '')
    .trim();
  if (!raw) return fallback !== undefined ? fallback : 0;
  var num = Number(raw);
  return isFinite(num) ? num : (fallback !== undefined ? fallback : 0);
}

function parsePriceCell_(rawPrice) {
  var raw = String(rawPrice === undefined || rawPrice === null ? '' : rawPrice).trim();
  if (!raw) return { price: 0, priceNote: null };
  var normalized = raw.replace(/,/g, '').replace(/฿/g, '').trim();
  var num = Number(normalized);
  if (!isFinite(num) || num < 0) {
    return { price: 0, priceNote: raw };
  }
  return { price: Math.round(num * 100) / 100, priceNote: null };
}

function normalizeHeaderKey_(cell) {
  return String(cell === undefined || cell === null ? '' : cell)
    .replace(/\u00a0/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[\s_().:/\\-]+/g, '');
}

function resolveHeaderColumnMap_(firstRow, aliases, defaultOrder) {
  var keys = [];
  for (var k in aliases) {
    if (Object.prototype.hasOwnProperty.call(aliases, k)) keys.push(k);
  }
  var indices = {};
  for (var d = 0; d < defaultOrder.length; d++) {
    indices[defaultOrder[d]] = d;
  }
  if (!firstRow || firstRow.length === 0) {
    return { isHeader: false, indices: indices };
  }

  var normalizedCells = [];
  for (var c = 0; c < firstRow.length; c++) {
    normalizedCells.push(normalizeHeaderKey_(firstRow[c]));
  }

  var matched = {};
  var matchCount = 0;
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    var rawAliases = aliases[key];
    var normAliases = [];
    for (var a = 0; a < rawAliases.length; a++) {
      normAliases.push(normalizeHeaderKey_(rawAliases[a]));
    }
    var foundIdx = -1;
    for (var col = 0; col < normalizedCells.length; col++) {
      if (normalizedCells[col] !== '' && normAliases.indexOf(normalizedCells[col]) !== -1) {
        foundIdx = col;
        break;
      }
    }
    if (foundIdx !== -1) {
      matched[key] = foundIdx;
      matchCount += 1;
    }
  }

  var primaryKey = defaultOrder[0];
  var hasPrimaryHeader = matched[primaryKey] !== undefined && matched[primaryKey] <= 1;
  var isHeader = matchCount >= 2 || hasPrimaryHeader;
  if (!isHeader) {
    return { isHeader: false, indices: indices };
  }

  var claimed = {};
  for (var mk in matched) {
    if (Object.prototype.hasOwnProperty.call(matched, mk)) {
      claimed[matched[mk]] = true;
    }
  }

  for (var ki = 0; ki < keys.length; ki++) {
    var curKey = keys[ki];
    if (matched[curKey] !== undefined) {
      indices[curKey] = matched[curKey];
    } else {
      var defIdx = defaultOrder.indexOf(curKey);
      var cellAtDef = defIdx >= 0 ? normalizedCells[defIdx] : '';
      indices[curKey] = defIdx !== -1 && !claimed[defIdx] && !cellAtDef ? defIdx : -1;
    }
  }

  return { isHeader: true, indices: indices };
}

var PRODUCT_ALIASES_ = {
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
    'category'
  ]
};

var PRODUCT_ORDER_ = ['code', 'name', 'pkg', 'unit', 'price', 'discount', 'cashPercent', 'note', 'category'];

var CUSTOMER_ALIASES_ = {
  code: ['รหัสลูกค้า', 'รหัส', 'code', 'customercode', 'custcode', 'customerid', 'id'],
  name: ['ชื่อลูกค้า', 'ชื่อลูกค้า / ร้านค้า', 'ชื่อร้าน / ลูกค้า', 'เรียน / ชื่อลูกค้า', 'เรียน / ถึง', 'ชื่อร้านค้า', 'ชื่อร้าน', 'ลูกค้า', 'customername', 'companyname', 'company', 'customer', 'name'],
  address: ['ที่อยู่', 'ที่อยู่ลูกค้า', 'address', 'customeraddress'],
  taxId: ['เลขผู้เสียภาษี', 'เลขประจำตัวผู้เสียภาษี', 'เลขที่ผู้เสียภาษี', 'เลขประจำตัวผู้เสียภาษีลูกค้า', 'taxid', 'tax'],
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
    'term'
  ],
  branch: ['สาขา', 'ชื่อสาขา', 'สาขาลูกค้า', 'branch', 'customerbranch', 'branchname'],
  ownerUsername: ['เจ้าของข้อมูล (Username)', 'เจ้าของข้อมูล', 'ผู้รับผิดชอบ', 'ownerusername', 'owner', 'salesowner']
};

var CUSTOMER_ORDER_ = ['code', 'name', 'address', 'taxId', 'phone', 'shipping', 'paymentTerm', 'branch', 'ownerUsername'];

var QUOTATION_ALIASES_ = {
  quoteNumber: ['เลขที่ใบเสนอราคา', 'เลขที่เอกสาร', 'เลขที่', 'quotenumber', 'quotationno', 'quoteno'],
  date: ['วันที่', 'วันที่เอกสาร', 'date', 'quotedate', 'documentdate'],
  customerId: ['รหัสลูกค้า', 'customerid', 'customercode', 'custcode'],
  customerName: ['ชื่อลูกค้า', 'เรียน / ชื่อลูกค้า', 'เรียน / ถึง', 'ชื่อร้าน / ลูกค้า', 'ชื่อลูกค้า / ร้านค้า', 'ชื่อร้านค้า', 'ชื่อร้าน', 'ลูกค้า', 'customername', 'customer', 'companyname'],
  customerAddress: ['ที่อยู่', 'ที่อยู่ลูกค้า', 'customeraddress', 'address'],
  customerContact: ['เบอร์โทร', 'เบอร์โทรศัพท์', 'เบอร์ติดต่อ', 'โทร', 'ติดต่อ', 'customercontact', 'phone', 'tel', 'contact'],
  customerShipping: ['การขนส่ง', 'ขนส่ง', 'วิธีจัดส่ง', 'customershipping', 'shipping', 'shippingmethod'],
  grandTotal: ['รวมเป็นเงินสุทธิ', 'ยอดสุทธิ', 'ยอดสุทธิ (บาท)', 'จำนวนเงินรวมทั้งสิ้น', 'ราคาสุทธิ', 'รวมสุทธิ', 'ยอดรวม', 'grandtotal', 'total'],
  items: ['ข้อมูลสินค้า(JSON)', 'ข้อมูลสินค้า', 'รายการสินค้า(JSON)', 'รายการสินค้า', 'items', 'itemsjson'],
  customerTaxId: ['เลขผู้เสียภาษี', 'เลขประจำตัวผู้เสียภาษี', 'เลขประจำตัวผู้เสียภาษีลูกค้า', 'เลขที่ผู้เสียภาษี', 'customertaxid', 'taxid'],
  includeVat: ['คิดVAT', 'คิด VAT', 'คิดภาษี', 'ภาษีมูลค่าเพิ่ม', 'คำนวณภาษีมูลค่าเพิ่ม VAT 7%', 'VAT 7%', 'ภาษี', 'vat', 'includevat'],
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
    'term'
  ],
  note: ['หมายเหตุเอกสาร', 'หมายเหตุใบเสนอราคา', 'หมายเหตุ', 'note', 'remarks'],
  salesContact: ['ผู้ดูแล', 'ผู้ติดต่อ', 'ชื่อผู้ติดต่อ', 'พนักงานขาย', 'ผู้เสนอราคา', 'salescontact', 'contactperson', 'salesperson'],
  salesPhone: ['เบอร์โทรผู้ดูแล', 'เบอร์ผู้ดูแล', 'เบอร์โทรผู้ติดต่อ', 'เบอร์ผู้ติดต่อ', 'salesphone', 'sales_phone', 'caretakerphone'],
  customerBranch: ['สาขา', 'ชื่อสาขา', 'สาขาลูกค้า', 'branch', 'customerbranch', 'branchname'],
  internalNote: ['หมายเหตุภายใน', 'โน้ตภายใน', 'บันทึกภายใน', 'internalnote', 'internal_note', 'internalremarks', 'privatenote'],
  ownerUsername: ['เจ้าของข้อมูล (Username)', 'เจ้าของข้อมูล', 'ผู้รับผิดชอบ', 'ownerusername', 'owner'],
  createdBy: ['ผู้สร้าง (Username)', 'ผู้สร้าง', 'createdby', 'creator']
};

var QUOTATION_ORDER_ = [
  'quoteNumber', 'date', 'customerId', 'customerName', 'customerAddress',
  'customerContact', 'customerShipping', 'grandTotal', 'items',
  'customerTaxId', 'includeVat', 'validDays', 'paymentTerm', 'note', 'salesContact', 'salesPhone', 'customerBranch', 'internalNote', 'ownerUsername', 'createdBy'
];

var USER_ALIASES_ = {
  username: ['username', 'user', 'userid', 'ชื่อผู้ใช้', 'ชื่อผู้ใช้งาน', 'บัญชีผู้ใช้', 'รหัสผู้ใช้'],
  password: ['password', 'pass', 'pwd', 'รหัสผ่าน'],
  role: ['role', 'สิทธิ์', 'สิทธิ์ (Role)', 'ตำแหน่ง', 'บทบาท'],
  name: ['name', 'fullname', 'ชื่อ-นามสกุล', 'ชื่อ-สกุล', 'ชื่อ'],
  status: ['status', 'สถานะ', 'active'],
  phone: ['เบอร์โทร', 'เบอร์โทรศัพท์', 'โทร', 'เบอร์ติดต่อ', 'phone', 'tel', 'telephone', 'mobile']
};

var USER_ORDER_ = ['username', 'password', 'role', 'name', 'status', 'phone'];

var BACKORDER_ALIASES_ = {
  id: ['id', 'backorderid', 'รหัสอ้างอิง', 'รหัสรายการ', 'เลขที่อ้างอิง'],
  date: ['date', 'deliverydate', 'วันที่', 'วันที่ส่ง', 'กำหนดส่ง'],
  poNumber: ['ponumber', 'po', 'เลขที่ po', 'เลขที่po', 'po no'],
  customerId: ['customerid', 'customercode', 'รหัสลูกค้า'],
  customerName: ['customername', 'ชื่อลูกค้า', 'ร้านค้า', 'ชื่อร้าน'],
  customerAddress: ['customeraddress', 'address', 'ที่อยู่'],
  customerShipping: ['customershipping', 'shipping', 'การขนส่ง', 'ขนส่ง'],
  grandTotal: ['grandtotal', 'total', 'ยอดรวม', 'รวมเป็นเงิน'],
  items: ['items', 'ข้อมูลสินค้า(json)', 'ข้อมูลสินค้า', 'รายการสินค้า', 'รายการสินค้า(json)', 'รายการ', 'สินค้า', 'itemsjson', 'รายการสินค้าที่ค้างส่ง', 'รายการค้างส่ง'],
  note: ['note', 'หมายเหตุ'],
  status: ['status', 'สถานะ'],
  updatedBy: ['updatedby', 'ผู้บันทึก'],
  updatedAt: ['updatedat', 'อัปเดตล่าสุด'],
  customerBranch: ['สาขา', 'ชื่อสาขา', 'สาขาลูกค้า', 'branch', 'customerbranch', 'branchname'],
  images: ['รูปภาพ', 'รูปภาพค้างส่ง', 'รูปประกอบ', 'images', 'photos', 'attachments', 'imageurls'],
  ownerUsername: ['เจ้าของข้อมูล (Username)', 'เจ้าของข้อมูล', 'ผู้รับผิดชอบ', 'ownerusername', 'owner']
};

var BACKORDER_ORDER_ = [
  'id', 'date', 'poNumber', 'customerId', 'customerName', 'customerAddress',
  'customerShipping', 'grandTotal', 'items', 'note', 'status', 'updatedBy', 'updatedAt', 'customerBranch', 'images', 'ownerUsername'
];

var CATEGORY_RULE_ALIASES_ = {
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
    'ชื่อประเภท'
  ],
  description: [
    'คำอธิบาย',
    'รายละเอียด',
    'description',
    'detail',
    'details',
    'รายละเอียดประเภท'
  ],
  prefix: [
    'คำนำหน้ารหัส',
    'รหัสขึ้นต้น',
    'prefix',
    'prefixes',
    'prefix code',
    'รหัส'
  ],
  keywords: [
    'คีย์เวิร์ด',
    'คำค้นหา',
    'keywords',
    'keyword',
    'คำสำคัญ',
    'tags'
  ],
  code: [
    'รหัสหมวด',
    'category code',
    'code',
    'รหัสประเภท'
  ]
};

var CATEGORY_RULE_ORDER_ = ['name', 'description', 'prefix', 'keywords', 'code'];


function getCachedHeaderRow_(ssId, tabName) {
  var cacheKey = CACHE_HEADER_PREFIX + '_' + ssId + '_' + tabName;
  if (REQ_MEMO_ && REQ_MEMO_.headers && REQ_MEMO_.headers[cacheKey]) {
    return REQ_MEMO_.headers[cacheKey];
  }
  try {
    var raw = CacheService.getScriptCache().get(cacheKey);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (REQ_MEMO_) {
          if (!REQ_MEMO_.headers) REQ_MEMO_.headers = {};
          REQ_MEMO_.headers[cacheKey] = parsed;
        }
        return parsed;
      }
    }
  } catch (e) {
    // ignore
  }
  return null;
}

function setCachedHeaderRow_(ssId, tabName, headerRow) {
  if (!Array.isArray(headerRow) || headerRow.length === 0) return;
  var cacheKey = CACHE_HEADER_PREFIX + '_' + ssId + '_' + tabName;
  if (REQ_MEMO_) {
    if (!REQ_MEMO_.headers) REQ_MEMO_.headers = {};
    REQ_MEMO_.headers[cacheKey] = headerRow;
  }
  try {
    var json = JSON.stringify(headerRow);
    if (json.length <= 20000) {
      var map = {};
      map[cacheKey] = json;
      CacheService.getScriptCache().putAll(map, METADATA_CACHE_TTL_SEC);
    }
  } catch (e) {
    // ignore
  }
}

function invalidateHeaderCache_(ssId, tabName) {
  var cacheKey = CACHE_HEADER_PREFIX + '_' + ssId + '_' + tabName;
  if (REQ_MEMO_ && REQ_MEMO_.headers) {
    delete REQ_MEMO_.headers[cacheKey];
  }
  try {
    CacheService.getScriptCache().remove(cacheKey);
  } catch (e) {
    // ignore
  }
}

function buildAlignedRowValues_(sheet, orderKeys, aliases, defaultHeaders, valuesByKey, defaultCells, existingRowCells) {
  var ssId =
    REQ_MEMO_ && REQ_MEMO_.ss
      ? REQ_MEMO_.ss.getId()
      : sheet && typeof sheet.getParent === 'function' && sheet.getParent()
        ? sheet.getParent().getId()
        : '';
  var tabName = sheet ? sheet.getName() : '';
  var headerRow = ssId && tabName ? getCachedHeaderRow_(ssId, tabName) : null;
  if (!headerRow) {
    var lastCol = sheet ? sheet.getLastColumn() : 0;
    if (sheet && sheet.getLastRow() >= 1 && lastCol > 0) {
      headerRow = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
      if (ssId && tabName && headerRow && headerRow.length > 0) {
        setCachedHeaderRow_(ssId, tabName, headerRow);
      }
    } else {
      headerRow = defaultHeaders;
    }
  }
  var resolved = resolveHeaderColumnMap_(headerRow, aliases, orderKeys);
  if (!resolved.isHeader) {
    return defaultCells;
  }
  var totalCols = resolved.isHeader ? headerRow.length : Math.max(headerRow.length, defaultHeaders.length);
  var out = [];
  for (var i = 0; i < totalCols; i++) {
    out.push(existingRowCells && existingRowCells[i] !== undefined ? existingRowCells[i] : '');
  }
  for (var k = 0; k < orderKeys.length; k++) {
    var key = orderKeys[k];
    var colIdx = resolved.indices[key];
    if (colIdx >= 0 && colIdx < out.length) {
      out[colIdx] = valuesByKey[key];
    }
  }
  return out;
}

function rowCellsToProduct_(cells, rowIndex, nowIso, columnMap) {
  var colCode = columnMap ? columnMap.code : 0;
  var colName = columnMap ? columnMap.name : 1;
  var rawCode = (colCode >= 0 && cells && cells[colCode] !== undefined ? String(cells[colCode]) : '').replace(/\u00a0/g, ' ').trim();
  var rawName = (colName >= 0 && cells && cells[colName] !== undefined ? String(cells[colName]) : '').replace(/\u00a0/g, ' ').trim();
  if (!rawCode && !rawName) return null;

  var colPkg = columnMap ? columnMap.pkg : 2;
  var colUnit = columnMap ? columnMap.unit : 3;
  var colPrice = columnMap ? columnMap.price : 4;
  var colDisc = columnMap ? columnMap.discount : 5;
  var colCash = columnMap ? columnMap.cashPercent : 6;
  var colNote = columnMap ? columnMap.note : 7;
  var colCat = (columnMap && columnMap.category >= 0) ? columnMap.category : 8;

  var code = rawCode || '-';
  var name = rawName || rawCode;
  var pkg = (colPkg >= 0 && cells[colPkg] !== undefined ? String(cells[colPkg]).trim() : '') || '-';
  var unit = (colUnit >= 0 && cells[colUnit] !== undefined ? String(cells[colUnit]).trim() : '') || 'ชิ้น';
  var parsedPrice = parsePriceCell_(colPrice >= 0 ? cells[colPrice] : '');
  var discount = normalizeDiscountCol_(colDisc >= 0 ? cells[colDisc] : '');
  var cashPercent = normalizeCashCol_(colCash >= 0 ? cells[colCash] : '');
  var note = (colNote >= 0 && cells[colNote] !== undefined ? String(cells[colNote]).trim() : '') || '-';
  if (parsedPrice.priceNote) {
    note = note === '-' ? 'ราคา: ' + parsedPrice.priceNote : note + ' (ราคา: ' + parsedPrice.priceNote + ')';
  }
  var rawCategory = colCat >= 0 && cells[colCat] !== undefined ? String(cells[colCat]).replace(/\u00a0/g, ' ').trim() : '';
  var category = detectCategoryCode_(code, name, rawCategory);
  return {
    id: 'prod-row-' + rowIndex,
    code: code,
    name: name,
    pkg: pkg,
    unit: unit,
    price: parsedPrice.price,
    discount: discount,
    cashPercent: cashPercent,
    note: note,
    category: category,
    updatedAt: nowIso
  };
}

function productToRowCells_(p) {
  return [
    p.code === '-' ? '' : p.code,
    p.name,
    p.pkg || '-',
    p.unit || 'ชิ้น',
    p.price,
    p.discount || '0%',
    p.cashPercent || '3%',
    p.note || '-',
    p.category || 'HARDWARE'
  ];
}

function buildAlignedProductRow_(sheet, product, existingRowCells) {
  return buildAlignedRowValues_(
    sheet,
    PRODUCT_ORDER_,
    PRODUCT_ALIASES_,
    PRODUCT_HEADERS,
    {
      code: product.code === '-' ? '' : product.code,
      name: product.name,
      pkg: product.pkg || '-',
      unit: product.unit || 'ชิ้น',
      price: product.price,
      discount: product.discount || '0%',
      cashPercent: product.cashPercent || '3%',
      note: product.note || '-',
      category: product.category || 'HARDWARE'
    },
    productToRowCells_(product),
    existingRowCells
  );
}

function fnv1aHash_(str) {
  var h = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
  }
  return h.toString(16);
}

function computeProductsHash_(products) {
  var parts = [String(products.length)];
  for (var i = 0; i < products.length; i++) {
    var p = products[i];
    parts.push(p.id + '|' + p.code + '|' + p.name + '|' + p.pkg + '|' + p.unit + '|' + p.price + '|' + p.discount + '|' + p.cashPercent + '|' + p.note + '|' + p.category);
  }
  return products.length + ':' + fnv1aHash_(parts.join('\n'));
}

function computeCustomersHash_(customers) {
  var parts = [String(customers.length)];
  for (var i = 0; i < customers.length; i++) {
    var c = customers[i];
    parts.push(c.id + '|' + c.code + '|' + c.name + '|' + (c.branch || '') + '|' + c.address + '|' + c.taxId + '|' + c.phone + '|' + c.shipping + '|' + c.paymentTerm + '|' + (c.ownerUsername || ''));
  }
  return customers.length + ':' + fnv1aHash_(parts.join('\n'));
}

function computeQuotationsHash_(quotations) {
  var parts = [String(quotations.length)];
  for (var i = 0; i < quotations.length; i++) {
    var q = quotations[i];
    parts.push(
      q.quoteNumber + '|' + q.date + '|' + q.customerId + '|' + q.customerName + '|' + (q.customerBranch || '') + '|' +
      q.customerAddress + '|' + q.customerTaxId + '|' + q.customerContact + '|' +
      q.customerShipping + '|' + q.grandTotal + '|' + (q.includeVat ? '1' : '0') + '|' +
      q.validDays + '|' + q.paymentTerm + '|' + (q.note || '') + '|' + (q.internalNote || '') + '|' + (q.salesContact || '') + '|' + (q.salesPhone || '') + '|' + (q.ownerUsername || '') + '|' + (q.createdBy || '') + '|' + JSON.stringify(q.items || [])
    );
  }
  return quotations.length + ':' + fnv1aHash_(parts.join('\n'));
}

function computeUsersHash_(users) {
  var parts = [String(users.length)];
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    parts.push(u.id + '|' + u.username + '|' + u.role + '|' + u.name + '|' + (u.phone || '') + '|' + u.status);
  }
  return users.length + ':' + fnv1aHash_(parts.join('\n'));
}

function computeBackordersHash_(backorders) {
  var parts = [String(backorders.length)];
  for (var i = 0; i < backorders.length; i++) {
    var b = backorders[i];
    parts.push(
      b.id + '|' + b.date + '|' + (b.poNumber || '') + '|' + (b.customerId || '') + '|' +
      b.customerName + '|' + (b.customerBranch || '') + '|' + (b.customerAddress || '') + '|' + (b.customerShipping || '') + '|' +
      b.grandTotal + '|' + (b.note || '') + '|' + (b.status || '') + '|' + (b.ownerUsername || '') + '|' + JSON.stringify(b.items || []) + '|' + JSON.stringify(b.images || [])
    );
  }
  return backorders.length + ':' + fnv1aHash_(parts.join('\n'));
}

function computeCategoryRulesHash_(rules) {
  var parts = [String(rules.length)];
  for (var i = 0; i < rules.length; i++) {
    var c = rules[i];
    parts.push(c.id + '|' + c.name + '|' + (c.description || '') + '|' + (c.prefix || '') + '|' + (c.keywords || '') + '|' + (c.code || ''));
  }
  return rules.length + ':' + fnv1aHash_(parts.join('\n'));
}


function computeNotificationsHash_(notifications) {
  var parts = [String(notifications.length)];
  for (var i = 0; i < notifications.length; i++) {
    var n = notifications[i];
    parts.push(n.id + '|' + (Array.isArray(n.readBy) ? n.readBy.join(',') : ''));
  }
  return notifications.length + ':' + fnv1aHash_(parts.join('\n'));
}

function getCachedProducts_(ssId, tabName) {
  try {
    var cache = CacheService.getScriptCache();
    var metaRaw = cache.get(CACHE_PRODUCTS_PREFIX + '_META_' + ssId + '_' + tabName);
    if (!metaRaw) return null;
    var meta = JSON.parse(metaRaw);
    if (!meta || !meta.chunks) return null;
    var keys = [];
    for (var i = 0; i < meta.chunks; i++) {
      keys.push(CACHE_PRODUCTS_PREFIX + '_' + ssId + '_' + tabName + '_' + i);
    }
    var parts = [];
    if (typeof cache.getAll === 'function' && keys.length > 0) {
      var fetched = cache.getAll(keys) || {};
      for (var k = 0; k < keys.length; k++) {
        var val = fetched[keys[k]];
        if (val === undefined || val === null) return null;
        parts.push(val);
      }
    } else {
      for (var j = 0; j < keys.length; j++) {
        var chunk = cache.get(keys[j]);
        if (chunk === null || chunk === undefined) return null;
        parts.push(chunk);
      }
    }
    var list = JSON.parse(parts.join(''));
    return { items: list, hash: meta.hash || computeProductsHash_(list) };
  } catch (e) {
    return null;
  }
}

function setCachedProducts_(ssId, tabName, products, hash) {
  try {
    var json = JSON.stringify(products);
    var chunkSize = 85000;
    var chunks = Math.ceil(json.length / chunkSize);
    if (chunks > 60) return;
    var cache = CacheService.getScriptCache();
    var batchSize = 8;
    for (var start = 0; start < chunks; start += batchSize) {
      var chunkMap = {};
      var end = Math.min(chunks, start + batchSize);
      for (var i = start; i < end; i++) {
        chunkMap[CACHE_PRODUCTS_PREFIX + '_' + ssId + '_' + tabName + '_' + i] = json.slice(
          i * chunkSize,
          (i + 1) * chunkSize
        );
      }
      cache.putAll(chunkMap, PRODUCTS_CACHE_TTL_SEC);
    }
    var metaMap = {};
    metaMap[CACHE_PRODUCTS_PREFIX + '_META_' + ssId + '_' + tabName] = JSON.stringify({
      chunks: chunks,
      hash: hash
    });
    cache.putAll(metaMap, PRODUCTS_CACHE_TTL_SEC);
  } catch (e) {
    // ignore cache size errors
  }
}

function invalidateProductsCache_(ssArg, mappingArg) {
  if (REQ_MEMO_) {
    REQ_MEMO_.products = null;
    REQ_MEMO_.productsHash = null;
  }
  try {
    var ss = ssArg || getTargetSpreadsheet_();
    if (!ss) return;
    var mapping = mappingArg || getResolvedMapping_(ss);
    var cache = CacheService.getScriptCache();
    var metaKey = CACHE_PRODUCTS_PREFIX + '_META_' + ss.getId() + '_' + mapping.products;
    var metaRaw = cache.get(metaKey);
    cache.remove(metaKey);
    if (metaRaw) {
      var meta = JSON.parse(metaRaw);
      if (meta && meta.chunks) {
        var keys = [];
        for (var i = 0; i < meta.chunks; i++) {
          keys.push(CACHE_PRODUCTS_PREFIX + '_' + ss.getId() + '_' + mapping.products + '_' + i);
        }
        cache.removeAll(keys);
      }
    }
  } catch (e) {
    // ignore
  }
}

function getCachedEntity_(ssId, kind, tabName) {
  try {
    var raw = CacheService.getScriptCache().get(CACHE_ENTITY_PREFIX + '_' + kind + '_' + ssId + '_' + tabName);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.items) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function setCachedEntity_(ssId, kind, tabName, items, hash) {
  try {
    var json = JSON.stringify({ items: items, hash: hash });
    if (json.length > 90000) return;
    var map = {};
    map[CACHE_ENTITY_PREFIX + '_' + kind + '_' + ssId + '_' + tabName] = json;
    CacheService.getScriptCache().putAll(map, SMALL_ENTITY_CACHE_TTL_SEC);
  } catch (e) {
    // ignore
  }
}

function invalidateEntityCache_(ssId, kind, tabName) {
  if (REQ_MEMO_) {
    if (kind === 'customers') { REQ_MEMO_.customers = null; REQ_MEMO_.customersHash = null; }
    if (kind === 'quotations') { REQ_MEMO_.quotations = null; REQ_MEMO_.quotationsHash = null; }
    if (kind === 'backorders') { REQ_MEMO_.backorders = null; REQ_MEMO_.backordersHash = null; }
    if (kind === 'users') { REQ_MEMO_.users = null; REQ_MEMO_.usersHash = null; }
  }
  invalidateHeaderCache_(ssId, tabName);
  try {
    CacheService.getScriptCache().remove(CACHE_ENTITY_PREFIX + '_' + kind + '_' + ssId + '_' + tabName);
  } catch (e) {
    // ignore
  }
}

function invalidateAllCaches_(ssArg, mappingArg) {
  var ss = ssArg || getTargetSpreadsheet_();
  if (!ss) return;
  var ssId = ss.getId();
  if (REQ_MEMO_) {
    REQ_MEMO_.availableTabs = null;
    REQ_MEMO_.headers = {};
  }
  try {
    CacheService.getScriptCache().remove(CACHE_TABS_PREFIX + '_' + ssId);
  } catch (e) {
    // ignore
  }
  var mapping = mappingArg || getResolvedMapping_(ss);
  invalidateProductsCache_(ss, mapping);
  invalidateHeaderCache_(ssId, mapping.products);
  invalidateEntityCache_(ssId, 'customers', mapping.customers);
  invalidateEntityCache_(ssId, 'quotations', mapping.quotations);
  invalidateEntityCache_(ssId, 'backorders', mapping.backorders || DEFAULT_MAPPING.backorders);
  invalidateEntityCache_(ssId, 'categoryRules', mapping.categoryRules || DEFAULT_MAPPING.categoryRules);
  invalidateEntityCache_(ssId, 'users', mapping.users);
}

function readProductsWithMeta_(ss, tabName) {
  if (REQ_MEMO_ && REQ_MEMO_.products) {
    return { items: REQ_MEMO_.products, hash: REQ_MEMO_.productsHash };
  }
  var cached = getCachedProducts_(ss.getId(), tabName);
  if (cached) {
    if (REQ_MEMO_) {
      REQ_MEMO_.products = cached.items;
      REQ_MEMO_.productsHash = cached.hash;
    }
    return cached;
  }

  var sheet = ss.getSheetByName(tabName);
  var rows = readSheetRows_(sheet);
  if (rows.length === 0) {
    var emptyRes = { items: [], hash: '0:0' };
    if (REQ_MEMO_) {
      REQ_MEMO_.products = emptyRes.items;
      REQ_MEMO_.productsHash = emptyRes.hash;
    }
    return emptyRes;
  }
  var nowIso = new Date().toISOString();
  setCachedHeaderRow_(ss.getId(), tabName, rows[0]);
  var resolved = resolveHeaderColumnMap_(rows[0], PRODUCT_ALIASES_, PRODUCT_ORDER_);
  var startIdx = resolved.isHeader ? 1 : 0;
  var out = [];
  for (var i = startIdx; i < rows.length; i++) {
    var prod = rowCellsToProduct_(rows[i], i + 1, nowIso, resolved.indices);
    if (prod) out.push(prod);
  }
  var hash = computeProductsHash_(out);
  setCachedProducts_(ss.getId(), tabName, out, hash);
  if (REQ_MEMO_) {
    REQ_MEMO_.products = out;
    REQ_MEMO_.productsHash = hash;
  }
  return { items: out, hash: hash };
}

function readProducts_(ss, tabName) {
  return readProductsWithMeta_(ss, tabName).items;
}

function readCustomersWithMeta_(ss, tabName) {
  if (REQ_MEMO_ && REQ_MEMO_.customers) {
    return { items: REQ_MEMO_.customers, hash: REQ_MEMO_.customersHash };
  }
  var cached = getCachedEntity_(ss.getId(), 'customers', tabName);
  if (cached) {
    if (REQ_MEMO_) {
      REQ_MEMO_.customers = cached.items;
      REQ_MEMO_.customersHash = cached.hash;
    }
    return cached;
  }

  var sheet = ss.getSheetByName(tabName);
  var rows = readSheetRows_(sheet);
  if (rows.length === 0) {
    var emptyCust = { items: [], hash: '0:0' };
    if (REQ_MEMO_) {
      REQ_MEMO_.customers = emptyCust.items;
      REQ_MEMO_.customersHash = emptyCust.hash;
    }
    return emptyCust;
  }
  var nowIso = new Date().toISOString();
  setCachedHeaderRow_(ss.getId(), tabName, rows[0]);
  var resolved = resolveHeaderColumnMap_(rows[0], CUSTOMER_ALIASES_, CUSTOMER_ORDER_);
  var startIdx = resolved.isHeader ? 1 : 0;
  var indices = resolved.indices;
  var out = [];
  for (var i = startIdx; i < rows.length; i++) {
    var r = rows[i] || [];
    var code = indices.code >= 0 && r[indices.code] !== undefined ? String(r[indices.code]).trim() : '';
    var name = indices.name >= 0 && r[indices.name] !== undefined ? String(r[indices.name]).trim() : '';
    if (!code && !name) continue;
    var rawCustPaymentTerm = indices.paymentTerm >= 0 && r[indices.paymentTerm] !== undefined ? String(r[indices.paymentTerm]).trim() : '';
    var rawCustOwner = indices.ownerUsername >= 0 && r[indices.ownerUsername] !== undefined ? String(r[indices.ownerUsername]).trim() : '';
    var custRec = {
      id: 'cust-row-' + (i + 1),
      code: code || 'CUST-' + String(out.length + 1).padStart(3, '0'),
      name: name || code,
      branch: indices.branch >= 0 && r[indices.branch] !== undefined ? String(r[indices.branch]).trim() : '',
      address: indices.address >= 0 && r[indices.address] !== undefined ? String(r[indices.address]).trim() : '',
      taxId: indices.taxId >= 0 && r[indices.taxId] !== undefined ? String(r[indices.taxId]).trim() : '',
      phone: indices.phone >= 0 && r[indices.phone] !== undefined ? String(r[indices.phone]).trim() : '',
      shipping: indices.shipping >= 0 && r[indices.shipping] !== undefined ? String(r[indices.shipping]).trim() : '',
      paymentTerm: normalizePaymentTerm_(rawCustPaymentTerm !== '' ? rawCustPaymentTerm : '30'),
      updatedAt: nowIso
    };
    if (rawCustOwner) {
      custRec.ownerUsername = rawCustOwner;
    }
    out.push(custRec);
  }
  var hash = computeCustomersHash_(out);
  setCachedEntity_(ss.getId(), 'customers', tabName, out, hash);
  if (REQ_MEMO_) {
    REQ_MEMO_.customers = out;
    REQ_MEMO_.customersHash = hash;
  }
  return { items: out, hash: hash };
}

function readCustomers_(ss, tabName) {
  return readCustomersWithMeta_(ss, tabName).items;
}

function parseQtyValue_(val) {
  var cleaned = String(val === undefined || val === null ? '' : val).replace(/,/g, '').trim();
  if (!cleaned) return 1;
  var num = parseFloat(cleaned);
  if (isNaN(num) || num <= 0) return 1;
  return Math.round(num * 100) / 100;
}

function normalizeQuotationItemsFromSheet_(rawItems, rowIndex) {
  if (!Array.isArray(rawItems)) return [];
  var out = [];
  for (var idx = 0; idx < rawItems.length; idx++) {
    var it = rawItems[idx];
    if (!it || typeof it !== 'object') continue;
    var basePrice = Number(it.basePrice !== undefined ? it.basePrice : it.customPrice) || 0;
    var customPrice = Number(it.customPrice !== undefined ? it.customPrice : it.basePrice) || 0;
    out.push({
      id: String(it.id || 'qi-row-' + rowIndex + '-' + (idx + 1)),
      productId: String(it.productId || it.id || 'prod-' + (idx + 1)),
      code: String(it.code || '-'),
      name: String(it.name || '-'),
      pkg: String(it.pkg || '-'),
      unit: String(it.unit || 'ชิ้น'),
      basePrice: Math.max(0, basePrice),
      customPrice: Math.max(0, customPrice),
      qty: parseQtyValue_(it.qty !== undefined ? it.qty : 1),
      customDiscount: normalizeDiscountCol_(it.customDiscount !== undefined ? it.customDiscount : '0%'),
      itemDiscVal: Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0)),
      statusMode: it.statusMode === 'free' || it.statusMode === 'dash' ? it.statusMode : 'normal',
      includeCash: Boolean(it.includeCash),
      cashPercent: normalizeCashCol_(it.cashPercent !== undefined ? it.cashPercent : '3%'),
      note: String(it.note || '-')
    });
  }
  return out;
}

function parseIncludeVatCell_(raw) {
  var vatRaw = String(raw || '').trim().toLowerCase();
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
    (vatRaw.indexOf('vat') !== -1 || vatRaw.indexOf('ภาษี') !== -1) &&
    vatRaw.indexOf('ไม่') === -1 &&
    vatRaw.indexOf('no') === -1 &&
    vatRaw.indexOf('false') === -1
  );
}

function computeQuotationGrandTotalFallback_(items, includeVat) {
  var subtotal = 0;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it || it.statusMode === 'free' || it.statusMode === 'dash') continue;
    var qty = parseQtyValue_(it.qty);
    var unitPrice = Math.max(0, isFinite(Number(it.customPrice)) ? Number(it.customPrice) : Number(it.basePrice) || 0);
    var lineTotal = unitPrice * qty;
    var rawDisc = String(it.customDiscount || '').replace(/\s*\(แถม\)\s*/g, '').trim();
    var numDisc = parseFloat(rawDisc.replace(/,/g, '').replace(/[^0-9.-]/g, '')) || 0;
    var isAmount = rawDisc.indexOf('บาท') !== -1 || rawDisc.indexOf('฿') !== -1 || (rawDisc.indexOf('%') === -1 && numDisc > 100);
    if (numDisc > 0) {
      lineTotal = Math.max(0, lineTotal - (isAmount ? numDisc * qty : lineTotal * (numDisc / 100)));
    }
    var extraPct = Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0));
    if (extraPct > 0) {
      lineTotal = Math.max(0, lineTotal - lineTotal * (extraPct / 100));
    }
    var cashPct = parseFloat(normalizeCashCol_(it.cashPercent).replace('%', '')) || 0;
    if (it.includeCash && cashPct > 0) {
      lineTotal = Math.max(0, lineTotal - lineTotal * (Math.min(100, cashPct) / 100));
    }
    subtotal += Math.max(0, lineTotal);
  }
  var total = includeVat ? subtotal * 1.07 : subtotal;
  return Math.round(total * 100) / 100;
}

function readQuotationsWithMeta_(ss, tabName) {
  if (REQ_MEMO_ && REQ_MEMO_.quotations) {
    return { items: REQ_MEMO_.quotations, hash: REQ_MEMO_.quotationsHash };
  }
  var cached = getCachedEntity_(ss.getId(), 'quotations', tabName);
  if (cached) {
    if (REQ_MEMO_) {
      REQ_MEMO_.quotations = cached.items;
      REQ_MEMO_.quotationsHash = cached.hash;
    }
    return cached;
  }

  var sheet = ss.getSheetByName(tabName);
  var rows = readSheetRows_(sheet);
  if (rows.length === 0) {
    var emptyQ = { items: [], hash: '0:0' };
    if (REQ_MEMO_) {
      REQ_MEMO_.quotations = emptyQ.items;
      REQ_MEMO_.quotationsHash = emptyQ.hash;
    }
    return emptyQ;
  }
  var nowIso = new Date().toISOString();
  setCachedHeaderRow_(ss.getId(), tabName, rows[0]);
  var resolved = resolveHeaderColumnMap_(rows[0], QUOTATION_ALIASES_, QUOTATION_ORDER_);
  var startIdx = resolved.isHeader ? 1 : 0;
  var indices = resolved.indices;
  var out = [];
  for (var i = startIdx; i < rows.length; i++) {
    var r = rows[i] || [];
    var rawQuoteNumber = indices.quoteNumber >= 0 && r[indices.quoteNumber] !== undefined ? String(r[indices.quoteNumber]).trim() : '';
    var rawCustomerName = indices.customerName >= 0 && r[indices.customerName] !== undefined ? String(r[indices.customerName]).trim() : '';
    var rawCustomerId = indices.customerId >= 0 && r[indices.customerId] !== undefined ? String(r[indices.customerId]).trim() : '';
    if (!rawQuoteNumber && !rawCustomerName) continue;

    var quoteNumber = rawQuoteNumber || 'QT-ROW-' + (i + 1);
    var customerName = rawCustomerName || rawCustomerId || '-';
    var rawItemsText = indices.items >= 0 && r[indices.items] !== undefined ? String(r[indices.items]).trim() : '';
    var items = [];
    if (rawItemsText) {
      try {
        items = normalizeQuotationItemsFromSheet_(JSON.parse(rawItemsText), i + 1);
      } catch (e) {
        items = [];
      }
    }

    var rawVat = indices.includeVat >= 0 && r[indices.includeVat] !== undefined ? String(r[indices.includeVat]).trim() : '';
    var includeVat = parseIncludeVatCell_(rawVat);
    var rawTotal = indices.grandTotal >= 0 && r[indices.grandTotal] !== undefined ? String(r[indices.grandTotal]).trim() : '';
    var parsedTotal = parseFloat(rawTotal.replace(/,/g, '').replace(/[฿บาทTHB\s]/gi, ''));
    var grandTotal = rawTotal && isFinite(parsedTotal)
      ? parsedTotal
      : (items.length > 0 ? computeQuotationGrandTotalFallback_(items, includeVat) : 0);
    var rawQuotePaymentTerm = indices.paymentTerm >= 0 && r[indices.paymentTerm] !== undefined ? String(r[indices.paymentTerm]).trim() : '';
    var rawSalesContact = indices.salesContact >= 0 && r[indices.salesContact] !== undefined ? String(r[indices.salesContact]).trim() : '';
    var rawSalesPhone = indices.salesPhone >= 0 && r[indices.salesPhone] !== undefined ? String(r[indices.salesPhone]).trim() : '';
    var rawCustomerBranch = indices.customerBranch >= 0 && r[indices.customerBranch] !== undefined ? String(r[indices.customerBranch]).trim() : '';
    var quoteRec = {
      _rowNum: i + 1,
      quoteNumber: quoteNumber,
      date: indices.date >= 0 && r[indices.date] !== undefined ? String(r[indices.date]).trim() : '',
      customerId: rawCustomerId,
      customerName: customerName,
      customerBranch: rawCustomerBranch,
      customerAddress: indices.customerAddress >= 0 && r[indices.customerAddress] !== undefined ? String(r[indices.customerAddress]).trim() : '',
      customerContact: indices.customerContact >= 0 && r[indices.customerContact] !== undefined ? String(r[indices.customerContact]).trim() : '',
      customerShipping: indices.customerShipping >= 0 && r[indices.customerShipping] !== undefined ? String(r[indices.customerShipping]).trim() : '',
      grandTotal: Math.round(grandTotal * 100) / 100,
      items: items,
      customerTaxId: indices.customerTaxId >= 0 && r[indices.customerTaxId] !== undefined ? String(r[indices.customerTaxId]).trim() : '',
      includeVat: includeVat,
      validDays: normalizeValidDays_((indices.validDays >= 0 && r[indices.validDays] !== undefined ? String(r[indices.validDays]).trim() : '') || '30'),
      paymentTerm: normalizePaymentTerm_(rawQuotePaymentTerm !== '' ? rawQuotePaymentTerm : '30'),
      note: indices.note >= 0 && r[indices.note] !== undefined ? String(r[indices.note]).trim() : '',
      updatedAt: nowIso
    };
    var headerRow = rows[0] || [];
    var hasInternalNoteCol = resolved.isHeader
      ? (indices.internalNote >= 0 &&
          indices.internalNote < headerRow.length &&
          String(headerRow[indices.internalNote] || '').trim() !== '')
      : (indices.internalNote >= 0 && r.length > indices.internalNote);
    var rawInternalNote = hasInternalNoteCol && r[indices.internalNote] !== undefined ? String(r[indices.internalNote]).trim() : '';
    if (hasInternalNoteCol) {
      quoteRec.internalNote = rawInternalNote;
    }
    if (rawSalesContact) {
      quoteRec.salesContact = rawSalesContact;
    }
    if (rawSalesPhone) {
      quoteRec.salesPhone = rawSalesPhone;
    }
    var rawQuoteOwner = indices.ownerUsername >= 0 && r[indices.ownerUsername] !== undefined ? String(r[indices.ownerUsername]).trim() : '';
    var rawQuoteCreator = indices.createdBy >= 0 && r[indices.createdBy] !== undefined ? String(r[indices.createdBy]).trim() : '';
    if (rawQuoteOwner) {
      quoteRec.ownerUsername = rawQuoteOwner;
    }
    if (rawQuoteCreator) {
      quoteRec.createdBy = rawQuoteCreator;
    }
    out.push(quoteRec);
  }
  out.reverse();
  var hash = computeQuotationsHash_(out);
  setCachedEntity_(ss.getId(), 'quotations', tabName, out, hash);
  if (REQ_MEMO_) {
    REQ_MEMO_.quotations = out;
    REQ_MEMO_.quotationsHash = hash;
  }
  return { items: out, hash: hash };
}

function readQuotations_(ss, tabName) {
  return readQuotationsWithMeta_(ss, tabName).items;
}

function normalizeBackorderItemsFromSheet_(rawItems, rowIndex, fallbackDate) {
  var base = normalizeQuotationItemsFromSheet_(rawItems, rowIndex);
  if (!Array.isArray(rawItems)) return [];
  for (var i = 0; i < base.length; i++) {
    var rawDel = rawItems[i] && rawItems[i].deliveryDate !== undefined ? String(rawItems[i].deliveryDate).trim() : '';
    base[i].deliveryDate = rawDel || fallbackDate || '';
  }
  return base;
}

function readBackordersWithMeta_(ss, tabName) {
  var effectiveTab = tabName || DEFAULT_MAPPING.backorders;
  if (REQ_MEMO_ && REQ_MEMO_.backorders) {
    return { items: REQ_MEMO_.backorders, hash: REQ_MEMO_.backordersHash };
  }
  var cached = getCachedEntity_(ss.getId(), 'backorders', effectiveTab);
  if (cached) {
    if (REQ_MEMO_) {
      REQ_MEMO_.backorders = cached.items;
      REQ_MEMO_.backordersHash = cached.hash;
    }
    return cached;
  }

  var sheet = ss.getSheetByName(effectiveTab);
  var rows = readSheetRows_(sheet);
  if (rows.length === 0) {
    var emptyB = { items: [], hash: '0:0' };
    if (REQ_MEMO_) {
      REQ_MEMO_.backorders = emptyB.items;
      REQ_MEMO_.backordersHash = emptyB.hash;
    }
    return emptyB;
  }
  var nowIso = new Date().toISOString();
  setCachedHeaderRow_(ss.getId(), effectiveTab, rows[0]);
  var resolved = resolveHeaderColumnMap_(rows[0], BACKORDER_ALIASES_, BACKORDER_ORDER_);
  var startIdx = resolved.isHeader ? 1 : 0;
  var indices = resolved.indices;
  var out = [];
  for (var i = startIdx; i < rows.length; i++) {
    var r = rows[i] || [];
    var getVal = function (key) {
      return indices[key] >= 0 && r[indices[key]] !== undefined ? String(r[indices[key]]).trim() : '';
    };
    var rawId = getVal('id');
    var rawCustomerName = getVal('customerName');
    var rawCustomerId = getVal('customerId');
    var rawPo = getVal('poNumber');
    if (!rawId && !rawCustomerName && !rawPo) continue;

    var dateVal = getVal('date');
    var rawItemsText = getVal('items');
    var items = [];
    if (rawItemsText) {
      try {
        items = normalizeBackorderItemsFromSheet_(JSON.parse(rawItemsText), i + 1, dateVal);
      } catch (e) {
        var fallbackName = String(rawItemsText || '').trim();
        if (fallbackName) {
          items = [
            {
              id: 'bo-plain-' + (i + 1),
              productId: 'prod-bo-' + (i + 1),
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
              deliveryDate: dateVal
            }
          ];
        } else {
          items = [];
        }
      }
    }

    var rawTotal = getVal('grandTotal');
    var parsedTotal = parseFloat(rawTotal.replace(/,/g, '').replace(/[฿บาทTHB\s]/gi, ''));
    var grandTotal = rawTotal && isFinite(parsedTotal)
      ? Math.round(parsedTotal * 100) / 100
      : (items.length > 0 ? computeQuotationGrandTotalFallback_(items, false) : 0);

    var headerRow = rows[0] || [];
    var hasImagesCol = resolved.isHeader
      ? (indices.images >= 0 &&
          indices.images < headerRow.length &&
          String(headerRow[indices.images] || '').trim() !== '')
      : (indices.images >= 0 && r.length > indices.images);
    var boRec = {
      _rowNum: i + 1,
      id: rawId || ('BO-ROW-' + (i + 1)),
      date: dateVal,
      poNumber: rawPo,
      customerId: rawCustomerId,
      customerName: rawCustomerName || rawCustomerId || '-',
      customerBranch: getVal('customerBranch'),
      customerAddress: getVal('customerAddress'),
      customerShipping: getVal('customerShipping'),
      grandTotal: grandTotal,
      items: items,
      note: getVal('note'),
      status: getVal('status') || 'ค้างส่ง',
      updatedBy: getVal('updatedBy') || undefined,
      updatedAt: getVal('updatedAt') || nowIso
    };
    if (hasImagesCol) {
      boRec.images = parseBackorderImagesCell_(r[indices.images]);
    }
    var rawBoOwner = getVal('ownerUsername');
    if (rawBoOwner) {
      boRec.ownerUsername = rawBoOwner;
    }
    out.push(boRec);
  }
  out.reverse();
  var hash = computeBackordersHash_(out);
  setCachedEntity_(ss.getId(), 'backorders', effectiveTab, out, hash);
  if (REQ_MEMO_) {
    REQ_MEMO_.backorders = out;
    REQ_MEMO_.backordersHash = hash;
  }
  return { items: out, hash: hash };
}

function readBackorders_(ss, tabName) {
  return readBackordersWithMeta_(ss, tabName).items;
}

function readCategoryRulesWithMeta_(ss, tabName) {
  var effectiveTab = tabName || DEFAULT_MAPPING.categoryRules;
  if (REQ_MEMO_ && REQ_MEMO_.categoryRules) {
    return { items: REQ_MEMO_.categoryRules, hash: REQ_MEMO_.categoryRulesHash };
  }
  var cached = getCachedEntity_(ss.getId(), 'categoryRules', effectiveTab);
  if (cached) {
    if (REQ_MEMO_) {
      REQ_MEMO_.categoryRules = cached.items;
      REQ_MEMO_.categoryRulesHash = cached.hash;
    }
    return cached;
  }

  var sheet = ss.getSheetByName(effectiveTab);
  if (!sheet) {
    var emptyC = { items: [], hash: '0:0' };
    if (REQ_MEMO_) {
      REQ_MEMO_.categoryRules = emptyC.items;
      REQ_MEMO_.categoryRulesHash = emptyC.hash;
    }
    return emptyC;
  }

  var rows = readSheetRows_(sheet);
  if (rows.length === 0) {
    var emptyC2 = { items: [], hash: '0:0' };
    if (REQ_MEMO_) {
      REQ_MEMO_.categoryRules = emptyC2.items;
      REQ_MEMO_.categoryRulesHash = emptyC2.hash;
    }
    return emptyC2;
  }

  setCachedHeaderRow_(ss.getId(), effectiveTab, rows[0]);
  var resolved = resolveHeaderColumnMap_(rows[0], CATEGORY_RULE_ALIASES_, CATEGORY_RULE_ORDER_);
  var startIdx = resolved.isHeader ? 1 : 0;
  var indices = resolved.indices;
  var out = [];

  for (var i = startIdx; i < rows.length; i++) {
    var r = rows[i] || [];
    var getVal = function (key) {
      return indices[key] >= 0 && r[indices[key]] !== undefined ? String(r[indices[key]]).trim() : '';
    };

    var nameVal = getVal('name');
    if (!nameVal) continue;

    out.push({
      _rowNum: i + 1,
      id: 'cat-rule-' + (i + 1),
      name: nameVal,
      description: getVal('description') || undefined,
      prefix: getVal('prefix') || undefined,
      keywords: getVal('keywords') || undefined,
      code: getVal('code') || undefined,
      sortOrder: out.length + 1
    });
  }

  var hash = computeCategoryRulesHash_(out);
  setCachedEntity_(ss.getId(), 'categoryRules', effectiveTab, out, hash);
  if (REQ_MEMO_) {
    REQ_MEMO_.categoryRules = out;
    REQ_MEMO_.categoryRulesHash = hash;
  }
  return { items: out, hash: hash };
}

function readCategoryRules_(ss, tabName) {
  return readCategoryRulesWithMeta_(ss, tabName).items;
}


function parseUserStatusCell_(raw) {
  var s = String(raw || '').trim().toLowerCase();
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

function readUsersRawForAuth_(ss, tabName) {
  if (REQ_MEMO_ && REQ_MEMO_.usersRaw) {
    return REQ_MEMO_.usersRaw;
  }
  seedUsersIfEmpty_(ss, tabName);
  var sheet = ss.getSheetByName(tabName);
  var rows = readSheetRows_(sheet);
  if (rows.length === 0) {
    if (REQ_MEMO_) REQ_MEMO_.usersRaw = [];
    return [];
  }
  var nowIso = new Date().toISOString();
  setCachedHeaderRow_(ss.getId(), tabName, rows[0]);
  var resolved = resolveHeaderColumnMap_(rows[0], USER_ALIASES_, USER_ORDER_);
  var startIdx = resolved.isHeader ? 1 : 0;
  var indices = resolved.indices;
  var out = [];
  for (var i = startIdx; i < rows.length; i++) {
    var r = rows[i] || [];
    var username = indices.username >= 0 && r[indices.username] !== undefined ? String(r[indices.username]).trim() : '';
    if (!username) continue;
    var pwd = indices.password >= 0 && r[indices.password] !== undefined ? String(r[indices.password]).trim() : '';
    var roleRaw = indices.role >= 0 && r[indices.role] !== undefined ? String(r[indices.role]).trim() : '';
    var nameRaw = indices.name >= 0 && r[indices.name] !== undefined ? String(r[indices.name]).trim() : '';
    var statusRaw = indices.status >= 0 && r[indices.status] !== undefined ? String(r[indices.status]).trim() : '';
    var phoneRaw = indices.phone >= 0 && r[indices.phone] !== undefined ? String(r[indices.phone]).trim() : '';
    out.push({
      id: 'user-row-' + (i + 1),
      username: username,
      password: pwd || '',
      role: normalizeRoleName_(roleRaw),
      name: nameRaw || username,
      phone: phoneRaw,
      status: parseUserStatusCell_(statusRaw),
      updatedAt: nowIso
    });
  }
  if (REQ_MEMO_) {
    REQ_MEMO_.usersRaw = out;
  }
  return out;
}

function readUsersWithMeta_(ss, tabName) {
  if (REQ_MEMO_ && REQ_MEMO_.users) {
    return { items: REQ_MEMO_.users, hash: REQ_MEMO_.usersHash };
  }
  var cached = getCachedEntity_(ss.getId(), 'users', tabName);
  if (cached) {
    var safeCached = (cached.items || []).map(stripPassword_);
    if (REQ_MEMO_) {
      REQ_MEMO_.users = safeCached;
      REQ_MEMO_.usersHash = cached.hash;
    }
    return { items: safeCached, hash: cached.hash };
  }

  var rawUsers = readUsersRawForAuth_(ss, tabName);
  var safeUsers = rawUsers.map(stripPassword_);
  var hash = computeUsersHash_(safeUsers);
  setCachedEntity_(ss.getId(), 'users', tabName, safeUsers, hash);
  if (REQ_MEMO_) {
    REQ_MEMO_.users = safeUsers;
    REQ_MEMO_.usersHash = hash;
  }
  return { items: safeUsers, hash: hash };
}

function readUsers_(ss, tabName) {
  return readUsersWithMeta_(ss, tabName).items;
}

function stripPassword_(u) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    name: u.name,
    phone: String(u.phone || '').trim(),
    status: u.status,
    updatedAt: u.updatedAt
  };
}

function getActor_(ss, mapping, username) {
  var key = String(username || '').trim().toLowerCase();
  if (!key) return null;
  var users = readUsers_(ss, mapping.users);
  for (var i = 0; i < users.length; i++) {
    if (users[i].username.trim().toLowerCase() === key && users[i].status === 'Active') {
      return stripPassword_(users[i]);
    }
  }
  return null;
}

// ==========================================
// Real-Time Online Presence Registry (GAS)
// ==========================================

function readPresenceMap_() {
  try {
    var raw = CacheService.getScriptCache().get(CACHE_PRESENCE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (e) {
    // fallback
  }
  return FALLBACK_PRESENCE_ && typeof FALLBACK_PRESENCE_ === 'object' ? FALLBACK_PRESENCE_ : {};
}

function writePresenceMap_(map) {
  FALLBACK_PRESENCE_ = map;
  try {
    var encoded = JSON.stringify(map);
    if (encoded.length <= 95000) {
      var batch = {};
      batch[CACHE_PRESENCE_KEY] = encoded;
      CacheService.getScriptCache().putAll(batch, 21600);
    }
  } catch (e) {
    // ignore cache error
  }
}

function pruneAndFormatPresence_(map, nowMs) {
  var cleaned = {};
  var byUsername = {};
  var out = [];
  for (var k in map) {
    if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
    var entry = map[k];
    if (!entry || !entry.username) continue;
    var lastSeen = Number(entry.lastSeenMs) || 0;
    if (nowMs - lastSeen > PRESENCE_TTL_MS) continue;
    cleaned[k] = entry;
    var uKey = String(entry.username).trim().toLowerCase();
    if (!byUsername[uKey]) {
      byUsername[uKey] = {
        username: entry.username,
        name: entry.name || entry.username,
        role: normalizeRoleName_(entry.role || 'Sale'),
        connectedAt: entry.connectedAt || new Date(lastSeen).toISOString()
      };
      out.push(byUsername[uKey]);
    }
  }
  return { cleaned: cleaned, list: out };
}

function touchPresence_(actor, clientId) {
  if (!actor || !actor.username) return getOnlineUsersList_();
  var nowMs = new Date().getTime();
  var nowIso = new Date(nowMs).toISOString();
  var map = readPresenceMap_();
  var sessionKey = String(clientId || '').trim() || ('user:' + actor.username.trim().toLowerCase());
  var prev = map[sessionKey];
  map[sessionKey] = {
    username: actor.username,
    name: actor.name || actor.username,
    role: normalizeRoleName_(actor.role || 'Sale'),
    connectedAt: (prev && prev.connectedAt) || nowIso,
    lastSeenMs: nowMs
  };
  var res = pruneAndFormatPresence_(map, nowMs);
  writePresenceMap_(res.cleaned);
  return res.list;
}

function removePresence_(username, clientId) {
  var nowMs = new Date().getTime();
  var map = readPresenceMap_();
  var cid = String(clientId || '').trim();
  var uKey = String(username || '').trim().toLowerCase();
  if (cid && map[cid]) {
    delete map[cid];
  } else if (uKey) {
    for (var k in map) {
      if (Object.prototype.hasOwnProperty.call(map, k)) {
        var entry = map[k];
        if (entry && String(entry.username || '').trim().toLowerCase() === uKey) {
          delete map[k];
        }
      }
    }
  }
  var res = pruneAndFormatPresence_(map, nowMs);
  writePresenceMap_(res.cleaned);
  return res.list;
}

function getOnlineUsersList_() {
  var nowMs = new Date().getTime();
  var map = readPresenceMap_();
  var res = pruneAndFormatPresence_(map, nowMs);
  writePresenceMap_(res.cleaned);
  return res.list;
}

function getNextQuoteNumber_(quotations) {
  var now = new Date();
  var thaiYY = String(now.getFullYear() + 543).slice(-2);
  var mm = String(now.getMonth() + 1).padStart(2, '0');
  var prefix = 'QT' + thaiYY + mm;
  var maxRun = 0;
  for (var i = 0; i < quotations.length; i++) {
    var qn = String(quotations[i].quoteNumber || '').trim();
    if (qn.indexOf(prefix) === 0) {
      var suffixDigits = qn.slice(prefix.length).replace(/[^0-9]/g, '');
      var n = parseInt(suffixDigits, 10);
      if (!isNaN(n) && n > maxRun) maxRun = n;
    }
  }
  return prefix + String(maxRun + 1).padStart(3, '0');
}

function getNotifications_() {
  if (REQ_MEMO_ && REQ_MEMO_.notifications) return REQ_MEMO_.notifications;
  var rawProps = preloadScriptProps_();
  var raw =
    rawProps && rawProps[PROP_NOTIFICATIONS] !== undefined
      ? rawProps[PROP_NOTIFICATIONS]
      : PropertiesService.getScriptProperties().getProperty(PROP_NOTIFICATIONS);
  var parsedList = [];
  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      parsedList = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      parsedList = [];
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.notifications = parsedList;
  return parsedList;
}

function utf8ByteLength_(str) {
  try {
    return unescape(encodeURIComponent(String(str || ''))).length;
  } catch (e) {
    return String(str || '').length * 3;
  }
}

function trimNotificationsForQuota_(list) {
  var trimmed = (Array.isArray(list) ? list : []).slice(0, 20);
  while (trimmed.length > 0 && utf8ByteLength_(JSON.stringify(trimmed)) > 7200) {
    trimmed.pop();
  }
  return trimmed;
}

function saveNotifications_(list) {
  var trimmed = trimNotificationsForQuota_(list);
  try {
    PropertiesService.getScriptProperties().setProperty(PROP_NOTIFICATIONS, JSON.stringify(trimmed));
  } catch (e) {
    while (trimmed.length > 1) {
      trimmed.pop();
      try {
        PropertiesService.getScriptProperties().setProperty(PROP_NOTIFICATIONS, JSON.stringify(trimmed));
        break;
      } catch (innerErr) {
        // continue trimming oldest entries if quota is tight
      }
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.notifications = trimmed;
  return trimmed;
}

function buildNotifItem_(category, action, title, message, actorUsername, targetId, customId, customCreatedAt, targetOwnerUsername, targetCreatedBy) {
  var rawActor = String(actorUsername || '').trim();
  var displayActor = rawActor;
  if (rawActor && REQ_MEMO_ && Array.isArray(REQ_MEMO_.users)) {
    var needle = rawActor.toLowerCase();
    for (var i = 0; i < REQ_MEMO_.users.length; i++) {
      var u = REQ_MEMO_.users[i];
      if (!u) continue;
      var uname = String(u.username || '').trim().toLowerCase();
      var fullName = String(u.name || '').trim();
      if (fullName && (uname === needle || fullName.toLowerCase() === needle)) {
        displayActor = fullName;
        break;
      }
    }
  }
  var displayMessage = String(message || '');
  if (
    rawActor &&
    displayActor &&
    rawActor.toLowerCase() !== displayActor.toLowerCase() &&
    displayMessage.toLowerCase().indexOf(rawActor.toLowerCase()) === 0
  ) {
    var after = displayMessage.slice(rawActor.length);
    if (!after || /^[\s:：,\-]/.test(after)) {
      displayMessage = displayActor + after;
    }
  }
  var out = {
    id: customId || ('notif-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000)),
    category: category,
    action: action,
    title: title,
    message: displayMessage,
    actor: displayActor,
    targetId: targetId || '',
    createdAt: customCreatedAt || new Date().toISOString(),
    readBy: [rawActor.toLowerCase()]
  };
  if (targetOwnerUsername) out.targetOwnerUsername = String(targetOwnerUsername).trim();
  if (targetCreatedBy) out.targetCreatedBy = String(targetCreatedBy).trim();
  return out;
}

function addNotification_(category, action, title, message, actorUsername, targetId, options) {
  var opts = options || {};
  var list = getNotifications_().slice();
  var item = buildNotifItem_(
    category,
    action,
    title,
    message,
    actorUsername,
    targetId,
    opts.id,
    opts.createdAt,
    opts.targetOwnerUsername,
    opts.targetCreatedBy
  );
  list.unshift(item);
  var saved = saveNotifications_(list);
  if (!opts.skipBroadcast || !opts.skipPushRelay) {
    dispatchGasRealtimeAndPush_(item, {
      skipBroadcast: Boolean(opts.skipBroadcast),
      skipPushRelay: Boolean(opts.skipPushRelay),
      extraRequests: opts.extraRequests
    });
  }
  return saved;
}

/**
 * Persists both notification history and sheetsConfig metadata in ONE single PropertiesService RPC.
 */
function saveMetaBatch_(ss, mapping, direction, summary, category, action, title, message, actorUsername, targetId, targetOwnerUsername, targetCreatedBy) {
  var list = getNotifications_().slice();
  list.unshift(buildNotifItem_(category, action, title, message, actorUsername, targetId, undefined, undefined, targetOwnerUsername, targetCreatedBy));
  var trimmed = trimNotificationsForQuota_(list);

  var cfg = buildSheetsConfig_(ss, mapping);
  cfg.lastSyncedAt = new Date().toISOString();
  cfg.lastSyncDirection = direction;
  cfg.lastSyncSummary = summary;

  var props = PropertiesService.getScriptProperties();
  var cfgJson = JSON.stringify(cfg);

  if (typeof props.setProperties === 'function') {
    var saved = false;
    while (!saved) {
      try {
        var batch = {};
        batch[PROP_NOTIFICATIONS] = JSON.stringify(trimmed);
        batch[PROP_SHEETS_CONFIG] = cfgJson;
        props.setProperties(batch, false);
        saved = true;
      } catch (err) {
        if (trimmed.length > 1) {
          trimmed.pop();
        } else {
          break;
        }
      }
    }
  } else {
    trimmed = saveNotifications_(trimmed);
    props.setProperty(PROP_SHEETS_CONFIG, cfgJson);
  }

  if (REQ_MEMO_) {
    REQ_MEMO_.notifications = trimmed;
    REQ_MEMO_.savedConfig = cfg;
  }
  if (trimmed.length > 0) {
    var latestItem = trimmed[0];
    dispatchGasRealtimeAndPush_(latestItem);
  }
  return { notifications: trimmed, sheetsConfig: cfg };
}

function canViewAuditLogsGas_(role) {
  return role === 'Super Admin' || role === 'Admin' || role === 'Sale';
}

function getAuditLogsMeta_() {
  if (REQ_MEMO_ && REQ_MEMO_.auditLogsMeta) return REQ_MEMO_.auditLogsMeta;
  var rawProps = preloadScriptProps_();
  var raw =
    rawProps && rawProps[PROP_AUDIT_LOGS_META] !== undefined
      ? rawProps[PROP_AUDIT_LOGS_META]
      : PropertiesService.getScriptProperties().getProperty(PROP_AUDIT_LOGS_META);
  var meta = { clearedAt: '', deletedIds: [] };
  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        meta.clearedAt = typeof parsed.clearedAt === 'string' ? parsed.clearedAt : '';
        meta.deletedIds = Array.isArray(parsed.deletedIds) ? parsed.deletedIds.slice(-200) : [];
      }
    } catch (e) {
      meta = { clearedAt: '', deletedIds: [] };
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.auditLogsMeta = meta;
  return meta;
}

function saveAuditLogsMeta_(meta) {
  var safe = {
    clearedAt: meta && typeof meta.clearedAt === 'string' ? meta.clearedAt : '',
    deletedIds: meta && Array.isArray(meta.deletedIds) ? meta.deletedIds.slice(-200) : []
  };
  try {
    PropertiesService.getScriptProperties().setProperty(PROP_AUDIT_LOGS_META, JSON.stringify(safe));
  } catch (e) {
    // Trim deletedIds if PropertiesService quota is tight
    safe.deletedIds = safe.deletedIds.slice(-60);
    try {
      PropertiesService.getScriptProperties().setProperty(PROP_AUDIT_LOGS_META, JSON.stringify(safe));
    } catch (innerErr) {
      // ignore quota error
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.auditLogsMeta = safe;
  return safe;
}

function filterAuditLogsByMeta_(list, meta) {
  var safeList = Array.isArray(list) ? list : [];
  var clearedAt = meta && meta.clearedAt ? meta.clearedAt : '';
  var deletedMap = {};
  if (meta && Array.isArray(meta.deletedIds)) {
    for (var i = 0; i < meta.deletedIds.length; i++) {
      if (meta.deletedIds[i]) deletedMap[meta.deletedIds[i]] = true;
    }
  }
  return safeList.filter(function(item) {
    if (!item || !item.id) return false;
    if (deletedMap[item.id]) return false;
    if (clearedAt && item.createdAt && String(item.createdAt) <= clearedAt) return false;
    return true;
  });
}

function safeJsonCellGas_(obj, maxChars) {
  if (obj === undefined || obj === null) return '';
  try {
    var str = JSON.stringify(obj);
    if (maxChars && str.length > maxChars) return '';
    return str;
  } catch (e) {
    return '';
  }
}

function parseJsonCellGas_(raw) {
  if (raw === undefined || raw === null) return undefined;
  var str = String(raw).trim();
  if (!str) return undefined;
  try {
    return JSON.parse(str);
  } catch (e) {
    return undefined;
  }
}

function auditLogEntryToRow_(entry) {
  var e = entry || {};
  return [
    String(e.id || ''),
    String(e.createdAt || ''),
    String(e.category || 'product_price'),
    String(e.action || 'updated'),
    String(e.targetType || 'product'),
    String(e.targetId || ''),
    String(e.targetLabel || ''),
    String(e.summary || ''),
    String(e.actorUsername || ''),
    String(e.actorName || ''),
    String(e.actorRole || 'Admin'),
    safeJsonCellGas_(e.before, 45000),
    safeJsonCellGas_(e.after, 45000),
    safeJsonCellGas_(e.itemsPreview, 45000)
  ];
}

function rowToAuditLogEntry_(row) {
  if (!row || row.length === 0) return null;
  var id = String(row[0] !== undefined && row[0] !== null ? row[0] : '').trim();
  if (!id) return null;
  var createdRaw = row[1];
  var createdAt = createdRaw instanceof Date
    ? createdRaw.toISOString()
    : String(createdRaw !== undefined && createdRaw !== null ? createdRaw : '').trim();
  var entry = {
    id: id,
    category: String(row[2] || 'product_price').trim() || 'product_price',
    action: String(row[3] || 'updated').trim() || 'updated',
    targetType: String(row[4] || 'product').trim() || 'product',
    targetId: String(row[5] !== undefined && row[5] !== null ? row[5] : '').trim(),
    targetLabel: String(row[6] !== undefined && row[6] !== null ? row[6] : '').trim(),
    summary: String(row[7] !== undefined && row[7] !== null ? row[7] : '').trim(),
    actorUsername: String(row[8] !== undefined && row[8] !== null ? row[8] : '').trim(),
    actorName: String(row[9] !== undefined && row[9] !== null ? row[9] : '').trim(),
    actorRole: String(row[10] || 'Admin').trim() || 'Admin',
    createdAt: createdAt
  };
  var before = parseJsonCellGas_(row[11]);
  if (before !== undefined) entry.before = before;
  var after = parseJsonCellGas_(row[12]);
  if (after !== undefined) entry.after = after;
  var itemsPreview = parseJsonCellGas_(row[13]);
  if (Array.isArray(itemsPreview)) entry.itemsPreview = itemsPreview;
  return entry;
}

function readLegacyAuditLogsFromProps_() {
  var rawProps = preloadScriptProps_();
  var raw =
    rawProps && rawProps[PROP_AUDIT_LOGS] !== undefined
      ? rawProps[PROP_AUDIT_LOGS]
      : PropertiesService.getScriptProperties().getProperty(PROP_AUDIT_LOGS);
  if (!raw) return [];
  try {
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function clearLegacyAuditLogsProp_() {
  try {
    PropertiesService.getScriptProperties().deleteProperty(PROP_AUDIT_LOGS);
  } catch (e) {
    // ignore
  }
  if (REQ_MEMO_ && REQ_MEMO_.rawProps && REQ_MEMO_.rawProps[PROP_AUDIT_LOGS] !== undefined) {
    delete REQ_MEMO_.rawProps[PROP_AUDIT_LOGS];
  }
}

function saveAuditLogsFallbackProps_(list) {
  var trimmed = (Array.isArray(list) ? list : []).slice(0, 40);
  while (trimmed.length > 0 && utf8ByteLength_(JSON.stringify(trimmed)) > 7200) {
    trimmed.pop();
  }
  try {
    PropertiesService.getScriptProperties().setProperty(PROP_AUDIT_LOGS, JSON.stringify(trimmed));
  } catch (e) {
    while (trimmed.length > 1) {
      trimmed.pop();
      try {
        PropertiesService.getScriptProperties().setProperty(PROP_AUDIT_LOGS, JSON.stringify(trimmed));
        break;
      } catch (innerErr) {
        // continue trimming oldest entries if quota is tight
      }
    }
  }
  if (REQ_MEMO_) REQ_MEMO_.auditLogs = trimmed;
  return trimmed;
}

function getAuditLogs_(optSs) {
  if (REQ_MEMO_ && REQ_MEMO_.auditLogs) return REQ_MEMO_.auditLogs;
  var meta = getAuditLogsMeta_();
  var ss = optSs || getTargetSpreadsheet_();
  var parsedList = [];
  var readFromSheet = false;

  if (ss) {
    try {
      var sheet = ss.getSheetByName(AUDIT_LOG_SHEET_NAME);
      if (sheet) {
        readFromSheet = true;
        var lastRow = sheet.getLastRow();
        if (lastRow > 1) {
          var cols = Math.min(Math.max(sheet.getLastColumn(), AUDIT_LOG_HEADERS.length), AUDIT_LOG_HEADERS.length);
          var values = sheet.getRange(2, 1, lastRow - 1, cols).getValues();
          // Rows are stored oldest -> newest; reverse so API returns newest -> oldest
          for (var i = values.length - 1; i >= 0; i--) {
            var item = rowToAuditLogEntry_(values[i]);
            if (item) parsedList.push(item);
          }
        }
      }
    } catch (e) {
      readFromSheet = false;
    }
  }

  // Automatic one-time migration from legacy PropertiesService (~10-item cap) to AuditLogs tab
  if (parsedList.length === 0) {
    var legacyList = readLegacyAuditLogsFromProps_();
    if (legacyList.length > 0) {
      var filteredLegacy = filterAuditLogsByMeta_(legacyList, meta);
      if (ss) {
        try {
          var migrated = filteredLegacy.slice(0, MAX_AUDIT_LOGS_GAS);
          var targetSheet = ensureSheetWithHeaders_(ss, AUDIT_LOG_SHEET_NAME, AUDIT_LOG_HEADERS);
          // Store oldest -> newest in sheet
          var chronoRows = migrated.slice().reverse().map(auditLogEntryToRow_);
          if (chronoRows.length > 0) {
            writeSheetMatrix_(targetSheet, [AUDIT_LOG_HEADERS].concat(chronoRows));
          }
          clearLegacyAuditLogsProp_();
          if (REQ_MEMO_) REQ_MEMO_.auditLogs = migrated;
          return migrated;
        } catch (migErr) {
          parsedList = filteredLegacy;
        }
      } else {
        parsedList = filteredLegacy;
      }
    } else if (!readFromSheet) {
      parsedList = [];
    }
  }

  parsedList = filterAuditLogsByMeta_(parsedList, meta);
  if (parsedList.length > MAX_AUDIT_LOGS_GAS) {
    parsedList = parsedList.slice(0, MAX_AUDIT_LOGS_GAS);
  }
  if (REQ_MEMO_) REQ_MEMO_.auditLogs = parsedList;
  return parsedList;
}

function trimAuditLogSheetOverflow_(sheet) {
  if (!sheet) return;
  var totalDataRows = sheet.getLastRow() - 1;
  var overflow = totalDataRows - MAX_AUDIT_LOGS_GAS;
  if (overflow <= 0) return;
  if (typeof sheet.deleteRows === 'function') {
    sheet.deleteRows(2, overflow);
  } else {
    for (var i = 0; i < overflow; i++) {
      sheet.deleteRow(2);
    }
  }
}

function saveAuditLogs_(list, optSs) {
  var safeList = (Array.isArray(list) ? list : []).slice(0, MAX_AUDIT_LOGS_GAS);
  var ss = optSs || getTargetSpreadsheet_();
  if (ss) {
    try {
      var sheet = ensureSheetWithHeaders_(ss, AUDIT_LOG_SHEET_NAME, AUDIT_LOG_HEADERS);
      // Store oldest -> newest in sheet
      var chronoRows = safeList.slice().reverse().map(auditLogEntryToRow_);
      writeSheetMatrix_(sheet, [AUDIT_LOG_HEADERS].concat(chronoRows));
      clearLegacyAuditLogsProp_();
      if (REQ_MEMO_) REQ_MEMO_.auditLogs = safeList;
      return safeList;
    } catch (e) {
      return saveAuditLogsFallbackProps_(safeList);
    }
  }
  return saveAuditLogsFallbackProps_(safeList);
}

function appendAuditLogsBatch_(entries, optSs) {
  var listIn = Array.isArray(entries) ? entries : [];
  if (listIn.length === 0) return getAuditLogs_(optSs);
  var meta = getAuditLogsMeta_();
  var validIncoming = filterAuditLogsByMeta_(listIn, meta);
  if (validIncoming.length === 0) return getAuditLogs_(optSs);

  var ss = optSs || getTargetSpreadsheet_();
  if (ss) {
    try {
      // Ensure any legacy PropertiesService logs are migrated first before appending
      var existing = getAuditLogs_(ss);
      var existingIdMap = {};
      for (var k = 0; k < existing.length; k++) {
        if (existing[k] && existing[k].id) existingIdMap[existing[k].id] = true;
      }
      var uniqueNew = [];
      for (var i = 0; i < validIncoming.length; i++) {
        var it = validIncoming[i];
        if (!it || !it.id || existingIdMap[it.id]) continue;
        existingIdMap[it.id] = true;
        uniqueNew.push(it);
      }
      if (uniqueNew.length === 0) return existing;

      var sheet = ensureSheetWithHeaders_(ss, AUDIT_LOG_SHEET_NAME, AUDIT_LOG_HEADERS);
      var startRow = Math.max(2, sheet.getLastRow() + 1);
      var rowsToAppend = uniqueNew.map(auditLogEntryToRow_);
      sheet.getRange(startRow, 1, rowsToAppend.length, AUDIT_LOG_HEADERS.length).setValues(rowsToAppend);
      trimAuditLogSheetOverflow_(sheet);
      clearLegacyAuditLogsProp_();

      var nextList = uniqueNew.slice().reverse().concat(existing).slice(0, MAX_AUDIT_LOGS_GAS);
      if (REQ_MEMO_) REQ_MEMO_.auditLogs = nextList;
      return nextList;
    } catch (e) {
      // fallback to PropertiesService only if sheet write fails
    }
  }

  var fallbackList = validIncoming.slice().reverse().concat(getAuditLogs_(optSs));
  return saveAuditLogsFallbackProps_(fallbackList);
}

function appendAuditLog_(entry, optSs) {
  if (!entry || !entry.id) return getAuditLogs_(optSs);
  return appendAuditLogsBatch_([entry], optSs);
}

function deleteAuditLogGas_(id, optSs) {
  if (!id) return getAuditLogs_(optSs);
  var meta = getAuditLogsMeta_();
  var nextDeleted = (meta.deletedIds || []).slice();
  if (nextDeleted.indexOf(id) === -1) {
    nextDeleted.push(id);
  }
  saveAuditLogsMeta_({ clearedAt: meta.clearedAt || '', deletedIds: nextDeleted });
  var list = getAuditLogs_(optSs).slice();
  var filtered = list.filter(function(item) {
    return item && item.id !== id;
  });

  var ss = optSs || getTargetSpreadsheet_();
  if (ss) {
    try {
      var sheet = ss.getSheetByName(AUDIT_LOG_SHEET_NAME);
      if (sheet && sheet.getLastRow() > 1) {
        var lastRow = sheet.getLastRow();
        var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (var r = ids.length - 1; r >= 0; r--) {
          if (String(ids[r][0] || '').trim() === id) {
            sheet.deleteRow(r + 2);
          }
        }
        clearLegacyAuditLogsProp_();
        if (REQ_MEMO_) REQ_MEMO_.auditLogs = filtered;
        return filtered;
      }
    } catch (e) {
      // fall through to saveAuditLogs_
    }
  }
  return saveAuditLogs_(filtered, ss);
}

function clearAuditLogsGas_(optSs) {
  var list = getAuditLogs_(optSs);
  var maxMs = new Date().getTime();
  for (var i = 0; i < list.length; i++) {
    var created = list[i] && list[i].createdAt ? new Date(list[i].createdAt).getTime() : NaN;
    if (!isNaN(created) && created > maxMs) maxMs = created;
  }
  saveAuditLogsMeta_({ clearedAt: new Date(maxMs).toISOString(), deletedIds: [] });
  clearLegacyAuditLogsProp_();
  return saveAuditLogs_([], optSs);
}

function computeAuditLogsHash_(list) {
  var safe = Array.isArray(list) ? list : [];
  var meta = getAuditLogsMeta_();
  var firstId = safe[0] && safe[0].id ? safe[0].id : '';
  var lastId = safe.length > 0 && safe[safe.length - 1] && safe[safe.length - 1].id ? safe[safe.length - 1].id : '';
  return safe.length + ':' + firstId + ':' + lastId + ':' + (meta.clearedAt || '');
}

function sanitizeAuditItemsGas_(items) {
  if (!Array.isArray(items) || items.length === 0) return [];
  var limit = Math.min(items.length, 15);
  var out = [];
  for (var i = 0; i < limit; i++) {
    var it = items[i] || {};
    var qty = Number(it.qty) || 0;
    var price = Number(it.customPrice) || 0;
    out.push({
      code: String(it.code || '-').trim() || '-',
      name: String(it.name || '-').trim().slice(0, 60) || '-',
      qty: qty,
      unit: String(it.unit || 'ชิ้น').trim() || 'ชิ้น',
      price: price,
      discount: String(it.customDiscount || '0%'),
      statusMode: it.statusMode || 'normal',
      lineTotal: it.statusMode && it.statusMode !== 'normal' ? 0 : Math.round(qty * price * 100) / 100
    });
  }
  return out;
}

function formatPaymentTermGas_(term) {
  var norm = normalizePaymentTerm_(term);
  if (norm === 'เงินสด') return 'เงินสด';
  if (/^\d+$/.test(norm)) return norm + ' วัน';
  return norm || '30 วัน';
}

function buildProductPriceAuditGas_(before, after, actor, idSuffix) {
  if (!before || !after) return null;
  var beforePrice = Number(before.price) || 0;
  var afterPrice = Number(after.price) || 0;
  var beforeDisc = normalizeDiscountCol_(before.discount);
  var afterDisc = normalizeDiscountCol_(after.discount);
  var beforeCash = normalizeCashCol_(before.cashPercent);
  var afterCash = normalizeCashCol_(after.cashPercent);
  var priceChanged = Math.abs(beforePrice - afterPrice) > 0.001;
  var discChanged = beforeDisc !== afterDisc;
  var cashChanged = beforeCash !== afterCash;
  if (!priceChanged && !discChanged && !cashChanged) return null;
  var parts = [];
  if (priceChanged) parts.push('ราคา ' + formatGasPrice_(beforePrice) + ' → ' + formatGasPrice_(afterPrice) + ' ฿');
  if (discChanged) parts.push('ส่วนลด ' + beforeDisc + ' → ' + afterDisc);
  if (cashChanged) parts.push('เงินสด ' + beforeCash + ' → ' + afterCash);
  var extra = idSuffix !== undefined && idSuffix !== null ? '-' + idSuffix : '';
  return {
    id: 'audit-prod-' + new Date().getTime() + extra + '-' + Math.floor(Math.random() * 1000),
    category: 'product_price',
    action: 'updated',
    targetType: 'product',
    targetId: after.code || after.id,
    targetLabel: '[' + after.code + '] ' + after.name,
    summary: 'แก้ไข' + parts.join(' · '),
    actorUsername: actor.username,
    actorName: actor.name || actor.username,
    actorRole: actor.role || 'Admin',
    before: {
      code: before.code,
      name: before.name,
      unit: before.unit,
      price: beforePrice,
      discount: beforeDisc,
      cashPercent: beforeCash
    },
    after: {
      code: after.code,
      name: after.name,
      unit: after.unit,
      price: afterPrice,
      discount: afterDisc,
      cashPercent: afterCash
    },
    createdAt: new Date().toISOString()
  };
}

function recordPriceListEditAuditLogs_(sheet, range, e, prevProductsCache, prevHeaderRow) {
  try {
    if (!sheet || !range) return;
    var ss =
      (e && e.source) ||
      (typeof sheet.getParent === 'function' ? sheet.getParent() : null) ||
      getTargetSpreadsheet_();
    var startRow = range.getRow();
    var numRows = range.getNumRows();
    var firstDataRow = Math.max(2, startRow);
    var lastDataRow = Math.min(startRow + numRows - 1, firstDataRow + 499);
    if (lastDataRow < firstDataRow) return;

    var lastCol = Math.max(9, sheet.getLastColumn ? sheet.getLastColumn() : 9);
    var headerRow = prevHeaderRow;
    if (!headerRow || headerRow.length === 0) {
      headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    }
    var resolved = resolveHeaderColumnMap_(headerRow, PRODUCT_ALIASES_, PRODUCT_ORDER_);
    var colMap = resolved.indices;

    var editColStart = range.getColumn() - 1;
    var editColEnd = editColStart + range.getNumColumns() - 1;
    var touchesPrice = colMap.price >= 0 && colMap.price >= editColStart && colMap.price <= editColEnd;
    var touchesDisc = colMap.discount >= 0 && colMap.discount >= editColStart && colMap.discount <= editColEnd;
    var touchesCash = colMap.cashPercent >= 0 && colMap.cashPercent >= editColStart && colMap.cashPercent <= editColEnd;
    if (!touchesPrice && !touchesDisc && !touchesCash) return;

    var readCols = Math.max(lastCol, colMap.code + 1, colMap.name + 1, colMap.unit + 1, colMap.price + 1, colMap.discount + 1, colMap.cashPercent + 1);
    var rows = sheet.getRange(firstDataRow, 1, lastDataRow - firstDataRow + 1, readCols).getValues();
    if (!rows || rows.length === 0) return;

    var beforeByCode = {};
    var duplicateCodes = {};
    var beforeById = {};
    var cachedItems = prevProductsCache && Array.isArray(prevProductsCache.items) ? prevProductsCache.items : [];
    for (var b = 0; b < cachedItems.length; b++) {
      var item = cachedItems[b];
      if (!item) continue;
      var bCode = String(item.code || '').trim();
      if (bCode && bCode !== '-') {
        if (beforeByCode[bCode]) {
          duplicateCodes[bCode] = true;
          delete beforeByCode[bCode];
        } else if (!duplicateCodes[bCode]) {
          beforeByCode[bCode] = item;
        }
      }
      if (item.id) beforeById[String(item.id)] = item;
    }

    var isSingleCell =
      range.getNumRows() === 1 &&
      range.getNumColumns() === 1 &&
      rows.length === 1;
    var hasOldValue = isSingleCell && e && e.oldValue !== undefined && e.oldValue !== null;
    var nowIso = new Date().toISOString();
    var nowMs = new Date(nowIso).getTime();
    var actor = { username: 'google-sheets', name: 'Google Sheets', role: 'Admin' };
    var existingLogs = getAuditLogs_(ss);
    var newEntries = [];

    for (var i = 0; i < rows.length; i++) {
      var rowNum = firstDataRow + i;
      var afterProd = rowCellsToProduct_(rows[i], rowNum, nowIso, colMap);
      if (!afterProd) continue;

      var aCode = String(afterProd.code || '').trim();
      var beforeProd = null;
      if (aCode && aCode !== '-' && !duplicateCodes[aCode] && beforeByCode[aCode]) {
        beforeProd = beforeByCode[aCode];
      } else if (beforeById['prod-row-' + rowNum]) {
        var cand = beforeById['prod-row-' + rowNum];
        if (String(cand.code || '').trim() === aCode && String(cand.name || '').trim() === String(afterProd.name || '').trim()) {
          beforeProd = cand;
        }
      }

      if (!beforeProd && hasOldValue) {
        beforeProd = {
          id: afterProd.id,
          code: afterProd.code,
          name: afterProd.name,
          unit: afterProd.unit,
          price: afterProd.price,
          discount: afterProd.discount,
          cashPercent: afterProd.cashPercent
        };
        if (touchesPrice) {
          beforeProd.price = parsePriceCell_(e.oldValue).price;
        } else if (touchesDisc) {
          beforeProd.discount = normalizeDiscountCol_(e.oldValue);
        } else if (touchesCash) {
          beforeProd.cashPercent = normalizeCashCol_(e.oldValue);
        }
      }

      if (!beforeProd) continue;

      var entry = buildProductPriceAuditGas_(beforeProd, afterProd, actor, i);
      if (!entry) continue;

      // Avoid duplicate entries if both simple onEdit and installable onSheetEditTrigger fire
      var isDuplicate = false;
      for (var d = 0; d < Math.min(existingLogs.length, 30); d++) {
        var ex = existingLogs[d];
        if (!ex || ex.category !== 'product_price') continue;
        if (ex.targetId !== entry.targetId || ex.summary !== entry.summary) continue;
        var exMs = ex.createdAt ? new Date(ex.createdAt).getTime() : 0;
        if (!isNaN(exMs) && Math.abs(nowMs - exMs) <= 15000) {
          isDuplicate = true;
          break;
        }
      }
      if (!isDuplicate) {
        newEntries.push(entry);
      }
    }

    if (newEntries.length > 0) {
      appendAuditLogsBatch_(newEntries, ss);
    }
  } catch (err) {
    // Non-blocking: never interrupt Google Sheets editing
  }
}

function buildPaymentTermAuditGas_(targetType, targetId, targetLabel, beforeTerm, afterTerm, customerName, quoteNumber, actor) {
  var bNorm = normalizePaymentTerm_(beforeTerm);
  var aNorm = normalizePaymentTerm_(afterTerm);
  if (bNorm === aNorm) return null;
  var bLabel = formatPaymentTermGas_(bNorm);
  var aLabel = formatPaymentTermGas_(aNorm);
  var extra = targetType === 'customer' && quoteNumber ? ' (จากการบันทึก ' + quoteNumber + ')' : '';
  return {
    id: 'audit-term-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000),
    category: 'payment_term',
    action: 'updated',
    targetType: targetType,
    targetId: targetId,
    targetLabel: targetLabel,
    summary: 'เปลี่ยนเงื่อนไขชำระ ' + bLabel + ' → ' + aLabel + extra,
    actorUsername: actor.username,
    actorName: actor.name || actor.username,
    actorRole: normalizeRoleName_(actor.role || 'Sale'),
    before: {
      paymentTerm: bNorm,
      paymentTermLabel: bLabel,
      customerName: customerName || ''
    },
    after: {
      paymentTerm: aNorm,
      paymentTermLabel: aLabel,
      customerName: customerName || '',
      quoteNumber: quoteNumber || ''
    },
    createdAt: new Date().toISOString()
  };
}

function buildQuotationDeleteAuditGas_(q, actor) {
  return {
    id: 'audit-qdel-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000),
    category: 'quotation_delete',
    action: 'deleted',
    targetType: 'quotation',
    targetId: q.quoteNumber,
    targetLabel: q.quoteNumber + ' · ' + q.customerName,
    summary: 'ลบใบเสนอราคา ' + q.quoteNumber + ' (' + q.customerName + ') มูลค่า ' + q.grandTotal + ' ฿',
    actorUsername: actor.username,
    actorName: actor.name || actor.username,
    actorRole: actor.role || 'Admin',
    before: {
      quoteNumber: q.quoteNumber,
      date: q.date,
      customerId: q.customerId,
      customerName: q.customerName,
      paymentTerm: q.paymentTerm,
      paymentTermLabel: formatPaymentTermGas_(q.paymentTerm),
      grandTotal: q.grandTotal,
      itemsCount: Array.isArray(q.items) ? q.items.length : 0,
      note: q.note || '',
      ownerUsername: q.ownerUsername || '',
      createdBy: q.createdBy || ''
    },
    itemsPreview: sanitizeAuditItemsGas_(q.items),
    createdAt: new Date().toISOString()
  };
}

function buildBackorderDeleteAuditGas_(b, actor) {
  var poPart = b.poNumber ? ' (PO: ' + b.poNumber + ')' : '';
  return {
    id: 'audit-bdel-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000),
    category: 'backorder_delete',
    action: 'deleted',
    targetType: 'backorder',
    targetId: b.id,
    targetLabel: b.customerName + poPart,
    summary: 'ลบรายการค้างส่ง ' + b.customerName + poPart + ' มูลค่า ' + b.grandTotal + ' ฿',
    actorUsername: actor.username,
    actorName: actor.name || actor.username,
    actorRole: actor.role || 'Admin',
    before: {
      id: b.id,
      date: b.date,
      poNumber: b.poNumber,
      customerId: b.customerId,
      customerName: b.customerName,
      grandTotal: b.grandTotal,
      itemsCount: Array.isArray(b.items) ? b.items.length : 0,
      status: b.status || 'ค้างส่ง',
      note: b.note || '',
      ownerUsername: b.ownerUsername || ''
    },
    itemsPreview: sanitizeAuditItemsGas_(b.items),
    createdAt: new Date().toISOString()
  };
}

function markNotificationsRead_(username) {
  var key = String(username || '').trim().toLowerCase();
  var list = getNotifications_().slice();
  for (var i = 0; i < list.length; i++) {
    var readBy = Array.isArray(list[i].readBy) ? list[i].readBy : [];
    if (readBy.indexOf(key) === -1) {
      readBy.push(key);
      list[i].readBy = readBy;
    }
  }
  return saveNotifications_(list);
}

function markSingleNotificationRead_(username, notificationId) {
  var key = String(username || '').trim().toLowerCase();
  var targetId = String(notificationId || '').trim();
  var list = getNotifications_().slice();
  for (var i = 0; i < list.length; i++) {
    if (targetId && list[i].id !== targetId) continue;
    var readBy = Array.isArray(list[i].readBy) ? list[i].readBy : [];
    if (readBy.indexOf(key) === -1) {
      readBy.push(key);
      list[i].readBy = readBy;
    }
  }
  return saveNotifications_(list);
}

function deleteSingleNotification_(notificationId) {
  var targetId = String(notificationId || '').trim();
  var list = getNotifications_();
  if (!targetId) return list;
  var next = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === targetId) continue;
    next.push(list[i]);
  }
  return saveNotifications_(next);
}

function writeSheetMatrix_(sheet, matrix) {
  if (!matrix || matrix.length === 0) return;
  sheet.clearContents();
  var cols = matrix[0].length;
  var chunkSize = 4000;
  for (var i = 0; i < matrix.length; i += chunkSize) {
    var chunk = matrix.slice(i, i + chunkSize);
    sheet.getRange(i + 1, 1, chunk.length, cols).setValues(chunk);
  }
}

var GAS_LOGIN_WINDOW_MS_ = 15 * 60 * 1000;
var GAS_LOGIN_MAX_FAILURES_ = 10;

function getGasLoginFailCacheKey_(username) {
  var norm = String(username || '').trim().toLowerCase();
  var digestHex = bytesToHexGas_(sha256BytesGas_(utf8StringToBytesGas_(norm)));
  return 'SSK_LOGIN_FAIL_USER_' + digestHex.slice(0, 24);
}

function readGasLoginFailures_(failKey, nowMs) {
  try {
    var raw = CacheService.getScriptCache().get(failKey);
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    var out = [];
    for (var i = 0; i < parsed.length; i++) {
      var ts = Number(parsed[i]);
      if (isFinite(ts) && nowMs - ts < GAS_LOGIN_WINDOW_MS_) {
        out.push(ts);
      }
    }
    return out;
  } catch (e) {
    return [];
  }
}

function recordGasLoginFailure_(failKey, nowMs) {
  var list = readGasLoginFailures_(failKey, nowMs);
  list.push(nowMs);
  try {
    var batch = {};
    batch[failKey] = JSON.stringify(list);
    CacheService.getScriptCache().putAll(batch, Math.ceil(GAS_LOGIN_WINDOW_MS_ / 1000));
  } catch (e) {
    // ignore cache errors
  }
}

function clearGasLoginFailures_(failKey) {
  try {
    CacheService.getScriptCache().remove(failKey);
  } catch (e) {
    // ignore cache errors
  }
}

function handleLogin_(body, clientId) {
  var uname = String(body.username || '').trim();
  var pwd = String(body.password || '').trim();
  if (!uname || !pwd) {
    return errRes_(401, 'กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน');
  }
  var nowMs = new Date().getTime();
  var failKey = getGasLoginFailCacheKey_(uname);
  if (readGasLoginFailures_(failKey, nowMs).length >= GAS_LOGIN_MAX_FAILURES_) {
    return errRes_(429, 'เข้าสู่ระบบผิดพลาดเกินจำนวนที่กำหนด กรุณารอ 15 นาทีแล้วลองใหม่อีกครั้ง');
  }
  var ss = getTargetSpreadsheet_();
  if (!ss) {
    return errRes_(
      500,
      'ไม่พบ Google Sheet สำหรับตรวจสอบบัญชีผู้ใช้งาน (กรุณาผูกกับไฟล์ Sheet หรือกำหนด SPREADSHEET_ID ใน Script Properties)'
    );
  }
  var mapping = getResolvedMapping_(ss);
  var users = readUsersRawForAuth_(ss, mapping.users);
  for (var i = 0; i < users.length; i++) {
    if (users[i].username.trim().toLowerCase() === uname.toLowerCase()) {
      if (!verifyPasswordGas_(pwd, users[i].password)) {
        recordGasLoginFailure_(failKey, nowMs);
        return errRes_(401, 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง');
      }
      if (users[i].status !== 'Active') {
        recordGasLoginFailure_(failKey, nowMs);
        return errRes_(401, 'บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน');
      }
      clearGasLoginFailures_(failKey);
      // Auto-upgrade legacy plaintext passwords to PBKDF2 hash on successful login
      if (!isPasswordHashGas_(users[i].password)) {
        try {
          var upgradeLock = acquireWriteLock_();
          if (upgradeLock) {
            try {
              var uSheet = ss.getSheetByName(mapping.users);
              if (uSheet) {
                var uRows = readSheetRows_(uSheet);
                if (uRows.length > 0) {
                  var uMap = resolveHeaderColumnMap_(uRows[0], USER_ALIASES_, USER_ORDER_);
                  var uStart = uMap.isHeader ? 1 : 0;
                  var uCol = uMap.indices.username;
                  var pCol = uMap.indices.password;
                  if (uCol >= 0 && pCol >= 0) {
                    for (var rIdx = uStart; rIdx < uRows.length; rIdx++) {
                      if (String(uRows[rIdx][uCol] || '').trim().toLowerCase() === uname.toLowerCase()) {
                        var upgradedHash = hashPasswordGas_(pwd);
                        uSheet.getRange(rIdx + 1, pCol + 1, 1, 1).setValues([[upgradedHash]]);
                        users[i].password = upgradedHash;
                        invalidateEntityCache_(ss.getId(), 'users', mapping.users);
                        break;
                      }
                    }
                  }
                }
              }
            } finally {
              upgradeLock.releaseLock();
            }
          }
        } catch (upgradeErr) {
          // Do not block valid login if Sheet write fails temporarily
        }
      }
      var safeUser = stripPassword_(users[i]);
      var tokenVersion = getUserTokenVersionGas_(safeUser.username);
      var session = signGasSessionToken_(safeUser.username, safeUser.role, undefined, tokenVersion);
      var onlineUsers = touchPresence_(safeUser, clientId);
      return {
        success: true,
        status: 200,
        user: safeUser,
        sessionToken: session.token,
        sessionExpiresAt: session.expiresAt,
        onlineUsers: onlineUsers
      };
    }
  }
  recordGasLoginFailure_(failKey, nowMs);
  return errRes_(401, 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง');
}

function handleSync_(ss, mapping, actor, clientId, knownHashes) {
  var kh = knownHashes && typeof knownHashes === 'object' ? knownHashes : null;
  var prodRes = readProductsWithMeta_(ss, mapping.products);
  var custRes = readCustomersWithMeta_(ss, mapping.customers);
  var quoteRes = readQuotationsWithMeta_(ss, mapping.quotations);
  var backRes = readBackordersWithMeta_(ss, mapping.backorders || DEFAULT_MAPPING.backorders);
  var allNotifications = getNotifications_();
  var fullContext = {
    customers: custRes.items,
    quotations: quoteRes.items,
    backorders: backRes.items
  };

  var isPriv = isPrivilegedRoleGas_(actor.role);
  var visibleCustomers = isPriv ? custRes.items : filterCustomersForActorGas_(actor, custRes.items);
  var visibleQuotations = isPriv ? quoteRes.items : filterQuotationsForActorGas_(actor, quoteRes.items, custRes.items);
  var visibleBackorders = isPriv ? backRes.items : filterBackordersForActorGas_(actor, backRes.items, custRes.items);
  var visibleNotifications = isPriv
    ? allNotifications
    : filterNotificationsForActorGas_(actor, allNotifications, fullContext);

  var custHash = isPriv ? custRes.hash : computeCustomersHash_(visibleCustomers);
  var quoteHash = isPriv ? quoteRes.hash : computeQuotationsHash_(visibleQuotations);
  var backHash = isPriv ? backRes.hash : computeBackordersHash_(visibleBackorders);
  var notifHash = computeNotificationsHash_(visibleNotifications);
  var onlineUsers = touchPresence_(actor, clientId);

  var hashes = {
    products: prodRes.hash,
    customers: custHash,
    quotations: quoteHash,
    notifications: notifHash
  };

  var pushCfg = getPushRelayConfig_();
  var payload = {
    success: true,
    status: 200,
    hashes: hashes,
    nextQuoteNumber: getNextQuoteNumber_(quoteRes.items),
    sheetsConfig: buildSheetsConfig_(ss, mapping),
    serviceAccount: getGasServiceStatus_(),
    pushServerUrl: pushCfg ? pushCfg.url : '',
    currentUser: actor,
    onlineUsers: onlineUsers
  };

  if (isPriv) {
    payload.assignableUsers = getAssignableUsersGas_(ss, mapping);
  }

  if (kh && kh.products === prodRes.hash) {
    payload.productsUnchanged = true;
  } else {
    payload.products = prodRes.items;
  }

  if (kh && kh.customers === custHash) {
    payload.customersUnchanged = true;
  } else {
    payload.customers = visibleCustomers;
  }

  if (kh && kh.quotations === quoteHash) {
    payload.quotationsUnchanged = true;
  } else {
    payload.quotations = visibleQuotations;
  }

  if (kh && kh.notifications === notifHash) {
    payload.notificationsUnchanged = true;
  } else {
    payload.notifications = visibleNotifications;
  }

  if (actor.role === 'Super Admin' || actor.role === 'Admin' || actor.role === 'Sale') {
    hashes.backorders = backHash;
    if (kh && kh.backorders === backHash) {
      payload.backordersUnchanged = true;
    } else {
      payload.backorders = visibleBackorders;
    }
  }

  var catRuleRes = readCategoryRulesWithMeta_(ss, mapping.categoryRules || DEFAULT_MAPPING.categoryRules);
  hashes.categoryRules = catRuleRes.hash;
  if (kh && kh.categoryRules === catRuleRes.hash) {
    payload.categoryRulesUnchanged = true;
  } else {
    payload.categoryRules = catRuleRes.items;
  }

  if (actor.role === 'Super Admin') {
    var userRes = readUsersWithMeta_(ss, mapping.users);
    hashes.users = userRes.hash;
    if (kh && kh.users === userRes.hash) {
      payload.usersUnchanged = true;
    } else {
      payload.users = userRes.items;
    }
  }

  if (canViewAuditLogsGas_(actor.role)) {
    var rawAuditLogs = getAuditLogs_();
    var visibleAuditLogs = isPriv ? rawAuditLogs : filterAuditLogsForActorGas_(actor, rawAuditLogs, fullContext);
    var auditHash = computeAuditLogsHash_(visibleAuditLogs);
    hashes.auditLogs = auditHash;
    if (kh && kh.auditLogs === auditHash) {
      payload.auditLogsUnchanged = true;
    } else {
      payload.auditLogs = visibleAuditLogs;
    }
  }

  return payload;
}

function handleAddProduct_(ss, mapping, actor, clientId, body) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์เพิ่มรายการสินค้า');
  }
  var name = String(body.name || '').trim();
  var code = String(body.code || '').trim();
  if (!name) return errRes_(400, 'กรุณาระบุชื่อสินค้า');
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var sheet = ensureSheetWithHeaders_(ss, mapping.products, PRODUCT_HEADERS);
    var existingCached = getCachedProducts_(ss.getId(), mapping.products);
    var newProduct = {
      id: 'prod-' + new Date().getTime(),
      code: code || '-',
      name: name,
      pkg: String(body.pkg || '-').trim() || '-',
      unit: String(body.unit || 'ชิ้น').trim() || 'ชิ้น',
      price: Math.max(0, Math.round(parseNumericAmount_(body.price, 0) * 100) / 100),
      discount: normalizeDiscountCol_(body.discount),
      cashPercent: normalizeCashCol_(body.cashPercent),
      note: String(body.note || '-').trim() || '-',
      category: detectCategoryCode_(code, name, String(body.category || '')),
      updatedAt: new Date().toISOString()
    };
    var rowCells = buildAlignedProductRow_(sheet, newProduct);
    sheet.appendRow(rowCells);
    var appendedRow = sheet.getLastRow();
    newProduct.id = 'prod-row-' + appendedRow;

    var prodHash;
    if (existingCached && Array.isArray(existingCached.items)) {
      var updatedList = existingCached.items.concat([newProduct]);
      prodHash = computeProductsHash_(updatedList);
      setCachedProducts_(ss.getId(), mapping.products, updatedList, prodHash);
      if (REQ_MEMO_) {
        REQ_MEMO_.products = updatedList;
        REQ_MEMO_.productsHash = prodHash;
      }
    } else {
      invalidateProductsCache_(ss, mapping);
    }

    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'เพิ่มสินค้า ' + newProduct.name,
      'product',
      'created',
      'เพิ่มรายการสินค้า',
      actor.username + ': ' + newProduct.name,
      actor.username,
      newProduct.id
    );
    syncProductRecordToSupabaseFast_(newProduct, actor.name || actor.username);
    return {
      success: true,
      status: 200,
      product: newProduct,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: prodHash ? { products: prodHash } : undefined
    };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateProduct_(ss, mapping, actor, clientId, prodId, body) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์แก้ไขรายการสินค้า');
  }
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var sheet = ensureSheetWithHeaders_(ss, mapping.products, PRODUCT_HEADERS);
    var products = readProducts_(ss, mapping.products).slice();
    var idx = -1;
    for (var i = 0; i < products.length; i++) {
      if (products[i].id === prodId) {
        idx = i;
        break;
      }
    }
    var fallbackCode = String(body.code || '').trim();
    if (idx === -1 && fallbackCode && fallbackCode !== '-') {
      for (var cIdx = 0; cIdx < products.length; cIdx++) {
        if (products[cIdx].code === fallbackCode) {
          idx = cIdx;
          break;
        }
      }
    }
    if (idx === -1) return errRes_(404, 'ไม่พบรายการสินค้า');
    var updated = {
      id: products[idx].id,
      code: body.code !== undefined ? String(body.code).trim() || '-' : products[idx].code,
      name: body.name !== undefined ? String(body.name).trim() || products[idx].name : products[idx].name,
      pkg: body.pkg !== undefined ? String(body.pkg).trim() || '-' : products[idx].pkg,
      unit: body.unit !== undefined ? String(body.unit).trim() || 'ชิ้น' : products[idx].unit,
      price:
        body.price !== undefined
          ? Math.max(0, Math.round(parseNumericAmount_(body.price, products[idx].price) * 100) / 100)
          : products[idx].price,
      discount: body.discount !== undefined ? normalizeDiscountCol_(body.discount) : products[idx].discount,
      cashPercent: body.cashPercent !== undefined ? normalizeCashCol_(body.cashPercent) : products[idx].cashPercent,
      note: body.note !== undefined ? String(body.note).trim() || '-' : products[idx].note,
      category: detectCategoryCode_(
        body.code !== undefined ? body.code : products[idx].code,
        body.name !== undefined ? body.name : products[idx].name,
        body.category !== undefined ? String(body.category) : products[idx].category
      ),
      updatedAt: new Date().toISOString()
    };
    var beforeProd = Object.assign({}, products[idx]);
    var rowNum = parseInt(products[idx].id.replace('prod-row-', ''), 10);
    if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow()) {
      var lastCol = Math.max(sheet.getLastColumn(), PRODUCT_HEADERS.length);
      var existingCells = sheet.getRange(rowNum, 1, 1, lastCol).getDisplayValues()[0];
      var alignedCells = buildAlignedProductRow_(sheet, updated, existingCells);
      sheet.getRange(rowNum, 1, 1, alignedCells.length).setValues([alignedCells]);
      products[idx] = updated;
    } else {
      products[idx] = updated;
      writeSheetMatrix_(sheet, [PRODUCT_HEADERS].concat(products.map(productToRowCells_)));
    }
    var prodHash = computeProductsHash_(products);
    setCachedProducts_(ss.getId(), mapping.products, products, prodHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.products = products;
      REQ_MEMO_.productsHash = prodHash;
    }
    var priceAudit = buildProductPriceAuditGas_(beforeProd, updated, actor);
    var latestAuditLogs = priceAudit ? appendAuditLog_(priceAudit) : null;
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'แก้ไขสินค้า ' + updated.name,
      'product',
      'updated',
      'แก้ไขรายการสินค้า',
      actor.username + ': ' + updated.name,
      actor.username,
      updated.id
    );
    syncProductRecordToSupabaseFast_(updated, actor.name || actor.username);
    var out = {
      success: true,
      status: 200,
      product: updated,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { products: prodHash }
    };
    if (latestAuditLogs && canViewAuditLogsGas_(actor.role)) {
      out.auditLogs = latestAuditLogs;
      out.hashes.auditLogs = computeAuditLogsHash_(latestAuditLogs);
    }
    return out;
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteProduct_(ss, mapping, actor, clientId, prodId) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์ลบรายการสินค้า');
  }
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var sheet = ss.getSheetByName(mapping.products);
    var products = readProducts_(ss, mapping.products);
    var remaining = [];
    var removed = null;
    for (var i = 0; i < products.length; i++) {
      if (products[i].id === prodId) {
        removed = products[i];
      } else {
        remaining.push(products[i]);
      }
    }
    if (!removed) return errRes_(404, 'ไม่พบรายการสินค้า');
    var rowNum = parseInt(removed.id.replace('prod-row-', ''), 10);
    if (sheet && !isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow() && typeof sheet.deleteRow === 'function') {
      sheet.deleteRow(rowNum);
      for (var pIdx = 0; pIdx < remaining.length; pIdx++) {
        var r = parseInt(String(remaining[pIdx].id || '').replace('prod-row-', ''), 10);
        if (!isNaN(r) && r > rowNum) {
          remaining[pIdx] = Object.assign({}, remaining[pIdx], { id: 'prod-row-' + (r - 1) });
        }
      }
    } else if (sheet) {
      writeSheetMatrix_(sheet, [PRODUCT_HEADERS].concat(remaining.map(productToRowCells_)));
      remaining = remaining.map(function (item, idx) {
        return Object.assign({}, item, { id: 'prod-row-' + (idx + 2) });
      });
    }
    var prodHash = computeProductsHash_(remaining);
    setCachedProducts_(ss.getId(), mapping.products, remaining, prodHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.products = remaining;
      REQ_MEMO_.productsHash = prodHash;
    }
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'ลบสินค้า ' + removed.name,
      'product',
      'deleted',
      'ลบรายการสินค้า',
      actor.username + ': ' + removed.name,
      actor.username,
      prodId
    );
    deleteProductFromSupabaseFast_(removed.code && removed.code !== '-' ? removed.code : prodId);
    return {
      success: true,
      status: 200,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { products: prodHash }
    };
  } finally {
    lock.releaseLock();
  }
}

function parseCsvRows_(csvText) {
  var cleanText = csvText && csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : String(csvText || '');
  var rows = [];
  var row = [];
  var field = '';
  var inQuotes = false;
  for (var i = 0; i < cleanText.length; i++) {
    var ch = cleanText[i];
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

function handleImportCsv_(ss, mapping, actor, clientId, body) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์นำเข้าไฟล์รายการสินค้า');
  }
  if (body.useBundled) {
    invalidateProductsCache_(ss, mapping);
    var reloaded = readProducts_(ss, mapping.products);
    if (reloaded.length === 0) {
      return errRes_(400, 'ในแท็บ Price list ยังไม่มีข้อมูล กรุณากด "อัปโหลด CSV" หรือวางข้อมูลลงในแท็บ ' + mapping.products);
    }
    return {
      success: true,
      status: 200,
      count: reloaded.length,
      products: reloaded,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { products: computeProductsHash_(reloaded) }
    };
  }
  var csvText = String(body.csvText || '');
  var rows = parseCsvRows_(csvText);
  if (rows.length === 0) return errRes_(400, 'ไม่พบข้อมูลในไฟล์ CSV');
  var nowIso = new Date().toISOString();
  var resolvedCsv = resolveHeaderColumnMap_(rows[0], PRODUCT_ALIASES_, PRODUCT_ORDER_);
  var startIdx = resolvedCsv.isHeader ? 1 : 0;
  var parsed = [];
  for (var i = startIdx; i < rows.length; i++) {
    var p = rowCellsToProduct_(rows[i], parsed.length + 2, nowIso, resolvedCsv.indices);
    if (p) parsed.push(p);
  }
  if (parsed.length === 0) return errRes_(400, 'ไม่สามารถอ่านรายการสินค้าจากไฟล์ CSV ได้');
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var sheet = ensureSheetWithHeaders_(ss, mapping.products, PRODUCT_HEADERS);
    writeSheetMatrix_(sheet, [PRODUCT_HEADERS].concat(parsed.map(productToRowCells_)));
    invalidateHeaderCache_(ss.getId(), mapping.products);
    var prodHash = computeProductsHash_(parsed);
    setCachedProducts_(ss.getId(), mapping.products, parsed, prodHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.products = parsed;
      REQ_MEMO_.productsHash = prodHash;
    }
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'นำเข้าสินค้า ' + parsed.length + ' รายการ',
      'product',
      'updated',
      'นำเข้า Price List CSV',
      actor.username + ': ' + parsed.length + ' รายการ',
      actor.username,
      ''
    );
    return {
      success: true,
      status: 200,
      count: parsed.length,
      products: parsed,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { products: prodHash }
    };
  } finally {
    lock.releaseLock();
  }
}

function generateUniqueCustomerCode_(customers) {
  var used = {};
  for (var i = 0; i < customers.length; i++) {
    used[String(customers[i].code || '').trim().toUpperCase()] = true;
  }
  var n = customers.length + 1;
  var candidate = 'CUST-' + String(n).padStart(3, '0');
  while (used[candidate.toUpperCase()]) {
    n += 1;
    candidate = 'CUST-' + String(n).padStart(3, '0');
  }
  return candidate;
}

function buildAlignedCustomerRow_(sheet, c, existingRowCells) {
  var defaultCells = [c.code, c.name, c.address, c.taxId, c.phone, c.shipping, c.paymentTerm, c.branch || '', c.ownerUsername || ''];
  return buildAlignedRowValues_(
    sheet,
    CUSTOMER_ORDER_,
    CUSTOMER_ALIASES_,
    CUSTOMER_HEADERS,
    {
      code: c.code,
      name: c.name,
      address: c.address,
      taxId: c.taxId,
      phone: c.phone,
      shipping: c.shipping,
      paymentTerm: c.paymentTerm,
      branch: c.branch || '',
      ownerUsername: c.ownerUsername || ''
    },
    defaultCells,
    existingRowCells
  );
}

function writeCustomerRowSafe_(sheet, rowNum, alignedCells, ownerValue) {
  var headerInfo = getFreshHeaderInfo_(sheet, CUSTOMER_ALIASES_, CUSTOMER_ORDER_);
  var ownerColIdx = headerInfo.indices.ownerUsername;
  var ownerHeader =
    ownerColIdx >= 0 && ownerColIdx < headerInfo.headerRow.length
      ? String(headerInfo.headerRow[ownerColIdx] || '').trim()
      : '';
  var hasOwnerCol =
    headerInfo.isHeader &&
    ownerColIdx >= 0 &&
    isHeaderMatchingKey_(ownerHeader, CUSTOMER_ALIASES_, 'ownerUsername');

  if (hasOwnerCol) {
    clearStalePaymentValidationOnColumn_(
      sheet,
      ownerColIdx + 1,
      rowNum,
      1,
      ownerHeader,
      'ownerUsername',
      CUSTOMER_ALIASES_
    );
  }

  try {
    sheet.getRange(rowNum, 1, 1, alignedCells.length).setValues([alignedCells]);
  } catch (err) {
    var msg = err && err.message ? String(err.message) : String(err || '');
    if (hasOwnerCol && /data validation/i.test(msg)) {
      var cleared = clearStalePaymentValidationOnColumn_(
        sheet,
        ownerColIdx + 1,
        rowNum,
        1,
        ownerHeader,
        'ownerUsername',
        CUSTOMER_ALIASES_
      );
      if (cleared > 0) {
        sheet.getRange(rowNum, 1, 1, alignedCells.length).setValues([alignedCells]);
        return;
      }
      // Write non-owner columns first, then let writeOwnerCellSafe_ raise a precise A1 error for the owner cell.
      for (var c = 0; c < alignedCells.length; c++) {
        if (c === ownerColIdx) continue;
        sheet.getRange(rowNum, c + 1, 1, 1).setValues([[alignedCells[c]]]);
      }
      writeOwnerCellSafe_(
        sheet,
        rowNum,
        ownerColIdx,
        ownerValue,
        ownerHeader,
        'ownerUsername',
        CUSTOMER_ALIASES_
      );
      return;
    }
    throw err;
  }
}

function cascadeCustomerOwnerToRecordsGas_(ss, mapping, matchedCustomers, canonicalOwner, nowIso) {
  var quotations = readQuotations_(ss, mapping.quotations).slice();
  var boTab = mapping.backorders || DEFAULT_MAPPING.backorders;
  var backorders = readBackorders_(ss, boTab).slice();

  var updatedQuotationsCount = 0;
  if (quotations.length > 0) {
    var qSheet = ss.getSheetByName(mapping.quotations);
    if (qSheet) {
      ensureMissingHeaderColumns_(qSheet, QUOTATION_ORDER_, QUOTATION_ALIASES_, QUOTATION_HEADERS, ['ownerUsername', 'createdBy']);
      var qHeaderInfo = getFreshHeaderInfo_(qSheet, QUOTATION_ALIASES_, QUOTATION_ORDER_);
      var qOwnerColIdx = qHeaderInfo.indices.ownerUsername;
      var qOwnerHeader =
        qOwnerColIdx >= 0 && qOwnerColIdx < qHeaderInfo.headerRow.length
          ? String(qHeaderInfo.headerRow[qOwnerColIdx] || '').trim()
          : '';
      for (var qi = 0; qi < quotations.length; qi++) {
        var q = quotations[qi];
        var qMatches = matchedCustomers.some(function (mc) {
          return doesRecordBelongToCustomerGas_(q, mc);
        });
        if (!qMatches) continue;
        var nextQ = Object.assign({}, q, { updatedAt: nowIso });
        if (canonicalOwner) nextQ.ownerUsername = canonicalOwner;
        else delete nextQ.ownerUsername;
        quotations[qi] = nextQ;
        updatedQuotationsCount += 1;
        var qRowNum = Number(nextQ._rowNum);
        if (
          qHeaderInfo.isHeader &&
          qOwnerColIdx >= 0 &&
          isHeaderMatchingKey_(qOwnerHeader, QUOTATION_ALIASES_, 'ownerUsername') &&
          !isNaN(qRowNum) &&
          qRowNum >= 2 &&
          qRowNum <= qSheet.getLastRow()
        ) {
          writeOwnerCellSafe_(qSheet, qRowNum, qOwnerColIdx, canonicalOwner, qOwnerHeader, 'ownerUsername', QUOTATION_ALIASES_);
        }
      }
    }
  }

  var updatedBackordersCount = 0;
  if (backorders.length > 0) {
    var bSheet = ss.getSheetByName(boTab);
    if (bSheet) {
      ensureMissingHeaderColumns_(bSheet, BACKORDER_ORDER_, BACKORDER_ALIASES_, BACKORDER_HEADERS, ['ownerUsername']);
      var bHeaderInfo = getFreshHeaderInfo_(bSheet, BACKORDER_ALIASES_, BACKORDER_ORDER_);
      var bOwnerColIdx = bHeaderInfo.indices.ownerUsername;
      var bOwnerHeader =
        bOwnerColIdx >= 0 && bOwnerColIdx < bHeaderInfo.headerRow.length
          ? String(bHeaderInfo.headerRow[bOwnerColIdx] || '').trim()
          : '';
      for (var bi = 0; bi < backorders.length; bi++) {
        var b = backorders[bi];
        var bMatches = matchedCustomers.some(function (mc) {
          return doesRecordBelongToCustomerGas_(b, mc);
        });
        if (!bMatches) continue;
        var nextB = Object.assign({}, b, { updatedAt: nowIso });
        if (canonicalOwner) nextB.ownerUsername = canonicalOwner;
        else delete nextB.ownerUsername;
        backorders[bi] = nextB;
        updatedBackordersCount += 1;
        var bRowNum = Number(nextB._rowNum);
        if (
          bHeaderInfo.isHeader &&
          bOwnerColIdx >= 0 &&
          isHeaderMatchingKey_(bOwnerHeader, BACKORDER_ALIASES_, 'ownerUsername') &&
          !isNaN(bRowNum) &&
          bRowNum >= 2 &&
          bRowNum <= bSheet.getLastRow()
        ) {
          writeOwnerCellSafe_(bSheet, bRowNum, bOwnerColIdx, canonicalOwner, bOwnerHeader, 'ownerUsername', BACKORDER_ALIASES_);
        }
      }
    }
  }

  var nextQuoteHash = computeQuotationsHash_(quotations);
  setCachedEntity_(ss.getId(), 'quotations', mapping.quotations, quotations, nextQuoteHash);
  var nextBoHash = computeBackordersHash_(backorders);
  setCachedEntity_(ss.getId(), 'backorders', boTab, backorders, nextBoHash);
  if (REQ_MEMO_) {
    REQ_MEMO_.quotations = quotations;
    REQ_MEMO_.quotationsHash = nextQuoteHash;
    REQ_MEMO_.backorders = backorders;
    REQ_MEMO_.backordersHash = nextBoHash;
  }

  return {
    quotations: quotations,
    quotationsHash: nextQuoteHash,
    updatedQuotationsCount: updatedQuotationsCount,
    backorders: backorders,
    backordersHash: nextBoHash,
    updatedBackordersCount: updatedBackordersCount
  };
}

function isBlankCustomerFieldGas_(val) {
  var s = String(val === undefined || val === null ? '' : val).trim();
  return s === '' || s === '-';
}

function syncCustomerFieldsToQuotationGas_(q, beforeCust, afterCust, mode) {
  if (!q || !afterCust || mode === 'none') {
    return { quotation: q, changed: false, changedKeys: [] };
  }
  var nextQ = Object.assign({}, q);
  var changedKeys = [];
  var prev = beforeCust || {};

  function applyText_(qKey, beforeRaw, afterRaw, allowClearOnChange) {
    var qVal = String(nextQ[qKey] === undefined || nextQ[qKey] === null ? '' : nextQ[qKey]).trim();
    var beforeVal = String(beforeRaw === undefined || beforeRaw === null ? '' : beforeRaw).trim();
    var afterVal = String(afterRaw === undefined || afterRaw === null ? '' : afterRaw).trim();
    var qBlank = isBlankCustomerFieldGas_(qVal);
    var custChanged = beforeVal !== afterVal;

    if (mode === 'overwrite') {
      if (afterVal !== '') {
        if (qVal !== afterVal) {
          nextQ[qKey] = afterVal;
          changedKeys.push(qKey);
        }
      } else if (allowClearOnChange && custChanged && qVal !== '') {
        nextQ[qKey] = '';
        changedKeys.push(qKey);
      }
      return;
    }

    // 'fill_and_changed'
    if (qBlank && afterVal !== '') {
      nextQ[qKey] = afterVal;
      changedKeys.push(qKey);
      return;
    }
    if (custChanged && qVal.toLowerCase() === beforeVal.toLowerCase()) {
      if ((afterVal !== '' || allowClearOnChange) && qVal !== afterVal) {
        nextQ[qKey] = afterVal;
        changedKeys.push(qKey);
      }
    }
  }

  applyText_('customerId', prev.code, afterCust.code, false);
  applyText_('customerName', prev.name, afterCust.name, false);
  applyText_('customerBranch', prev.branch, afterCust.branch, true);
  applyText_('customerAddress', prev.address, afterCust.address, true);
  applyText_('customerTaxId', prev.taxId, afterCust.taxId, true);
  applyText_('customerContact', prev.phone, afterCust.phone, true);
  applyText_('customerShipping', prev.shipping, afterCust.shipping, true);

  var afterTermRaw = String(afterCust.paymentTerm === undefined || afterCust.paymentTerm === null ? '' : afterCust.paymentTerm).trim();
  if (afterTermRaw !== '') {
    var qTermNorm = isBlankCustomerFieldGas_(nextQ.paymentTerm) ? '' : normalizePaymentTerm_(nextQ.paymentTerm);
    var beforeTermNorm = isBlankCustomerFieldGas_(prev.paymentTerm) ? '' : normalizePaymentTerm_(prev.paymentTerm);
    var afterTermNorm = normalizePaymentTerm_(afterTermRaw);
    if (mode === 'overwrite') {
      if (qTermNorm !== afterTermNorm) {
        nextQ.paymentTerm = afterTermNorm;
        changedKeys.push('paymentTerm');
      }
    } else if (qTermNorm === '') {
      nextQ.paymentTerm = afterTermNorm;
      changedKeys.push('paymentTerm');
    } else if (beforeTermNorm !== afterTermNorm && qTermNorm === beforeTermNorm) {
      nextQ.paymentTerm = afterTermNorm;
      changedKeys.push('paymentTerm');
    }
  }

  return {
    quotation: changedKeys.length > 0 ? nextQ : q,
    changed: changedKeys.length > 0,
    changedKeys: changedKeys
  };
}

function syncCustomerFieldsToQuotationsGas_(ss, mapping, matchedCustomers, beforeCust, afterCust, mode, nowIso, existingQuotations) {
  if (!mode || mode === 'none') {
    return { quotations: existingQuotations || readQuotations_(ss, mapping.quotations), quotationsHash: null, syncedQuotationsCount: 0 };
  }
  var quotations = (existingQuotations || readQuotations_(ss, mapping.quotations)).slice();
  var syncedQuotationsCount = 0;
  var pendingWrites = [];
  var keysToEnsureMap = {};

  for (var qi = 0; qi < quotations.length; qi++) {
    var q = quotations[qi];
    var qMatches = matchedCustomers.some(function (mc) {
      return doesRecordBelongToCustomerGas_(q, mc);
    });
    if (!qMatches) continue;
    var synced = syncCustomerFieldsToQuotationGas_(q, beforeCust, afterCust, mode);
    if (!synced.changed) continue;
    var nextQ = Object.assign({}, synced.quotation, { updatedAt: nowIso });
    quotations[qi] = nextQ;
    syncedQuotationsCount += 1;
    for (var k = 0; k < synced.changedKeys.length; k++) {
      keysToEnsureMap[synced.changedKeys[k]] = true;
    }
    pendingWrites.push({
      rowNum: Number(nextQ._rowNum),
      record: nextQ,
      keys: synced.changedKeys
    });
  }

  if (pendingWrites.length > 0) {
    var qSheet = ss.getSheetByName(mapping.quotations);
    if (qSheet) {
      var keysToEnsure = Object.keys(keysToEnsureMap);
      if (keysToEnsure.length > 0) {
        ensureMissingHeaderColumns_(qSheet, QUOTATION_ORDER_, QUOTATION_ALIASES_, QUOTATION_HEADERS, keysToEnsure);
      }
      var qHeaderInfo = getFreshHeaderInfo_(qSheet, QUOTATION_ALIASES_, QUOTATION_ORDER_);
      if (qHeaderInfo.isHeader) {
        for (var wi = 0; wi < pendingWrites.length; wi++) {
          var w = pendingWrites[wi];
          if (isNaN(w.rowNum) || w.rowNum < 2 || w.rowNum > qSheet.getLastRow()) continue;
          for (var ki = 0; ki < w.keys.length; ki++) {
            var fieldKey = w.keys[ki];
            var colIdx = qHeaderInfo.indices[fieldKey];
            if (colIdx === undefined || colIdx < 0) continue;
            var headerText = colIdx < qHeaderInfo.headerRow.length ? String(qHeaderInfo.headerRow[colIdx] || '').trim() : '';
            if (headerText && !isHeaderMatchingKey_(headerText, QUOTATION_ALIASES_, fieldKey)) continue;
            var val = w.record[fieldKey] !== undefined && w.record[fieldKey] !== null ? w.record[fieldKey] : '';
            qSheet.getRange(w.rowNum, colIdx + 1, 1, 1).setValues([[val]]);
          }
        }
      }
    }
    var nextQuoteHash = computeQuotationsHash_(quotations);
    setCachedEntity_(ss.getId(), 'quotations', mapping.quotations, quotations, nextQuoteHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.quotations = quotations;
      REQ_MEMO_.quotationsHash = nextQuoteHash;
    }
    return {
      quotations: quotations,
      quotationsHash: nextQuoteHash,
      syncedQuotationsCount: syncedQuotationsCount
    };
  }

  return {
    quotations: quotations,
    quotationsHash: computeQuotationsHash_(quotations),
    syncedQuotationsCount: 0
  };
}

function upsertCustomerInternal_(ss, mapping, data, actor) {
  var custMeta = readCustomersWithMeta_(ss, mapping.customers);
  var customers = custMeta.items.slice();
  var rawCode = String(data.code || '').trim();
  var prevCode = String(data.previousCode || '').trim();
  var name = String(data.name || '').trim();
  var prevName = String(data.previousName || '').trim();
  if (!name && !rawCode) return { success: false, message: 'กรุณาระบุชื่อลูกค้า' };
  var nowIso = new Date().toISOString();
  var idx = -1;
  if (data.id) {
    for (var i = 0; i < customers.length; i++) {
      if (customers[i].id === data.id) {
        idx = i;
        break;
      }
    }
  }
  if (idx === -1 && rawCode) {
    for (var cIdx = 0; cIdx < customers.length; cIdx++) {
      if (customers[cIdx].code.toLowerCase() === rawCode.toLowerCase()) {
        idx = cIdx;
        break;
      }
    }
  }
  if (idx === -1 && prevCode) {
    for (var pcIdx = 0; pcIdx < customers.length; pcIdx++) {
      if (customers[pcIdx].code.toLowerCase() === prevCode.toLowerCase()) {
        idx = pcIdx;
        break;
      }
    }
  }
  if (idx === -1 && name) {
    for (var nIdx = 0; nIdx < customers.length; nIdx++) {
      if (customers[nIdx].name.toLowerCase() === name.toLowerCase()) {
        idx = nIdx;
        break;
      }
    }
  }
  if (idx === -1 && prevName) {
    for (var pnIdx = 0; pnIdx < customers.length; pnIdx++) {
      if (customers[pnIdx].name.toLowerCase() === prevName.toLowerCase()) {
        idx = pnIdx;
        break;
      }
    }
  }
  var base = idx !== -1 ? customers[idx] : null;
  var actorIsSale = actor && !isPrivilegedRoleGas_(actor.role);
  if (base && actorIsSale && !canViewCustomerGas_(actor, base)) {
    return {
      success: false,
      status: 403,
      message: 'ไม่มีสิทธิ์แก้ไขข้อมูลลูกค้าของพนักงานขายท่านอื่น หรือลูกค้าที่ยังไม่มีผู้รับผิดชอบ'
    };
  }

  var nextOwner = '';
  if (base) {
    if (actorIsSale) {
      nextOwner = base.ownerUsername || '';
    } else if (data.ownerUsername !== undefined) {
      var reqEditOwner = String(data.ownerUsername === null ? '' : data.ownerUsername).trim();
      if (reqEditOwner) {
        nextOwner = resolveCanonicalOwnerUsernameGas_(ss, mapping, reqEditOwner);
        if (!nextOwner) {
          return {
            success: false,
            status: 400,
            message: 'ไม่พบบัญชีผู้ใช้งาน "' + reqEditOwner + '" ในระบบ'
          };
        }
      } else {
        nextOwner = '';
      }
    } else {
      nextOwner = base.ownerUsername || '';
    }
  } else {
    if (actorIsSale && actor && actor.username) {
      nextOwner = actor.username;
    } else if (data.ownerUsername !== undefined) {
      var reqNewOwner = String(data.ownerUsername === null ? '' : data.ownerUsername).trim();
      if (reqNewOwner) {
        nextOwner = resolveCanonicalOwnerUsernameGas_(ss, mapping, reqNewOwner);
        if (!nextOwner) {
          return {
            success: false,
            status: 400,
            message: 'ไม่พบบัญชีผู้ใช้งาน "' + reqNewOwner + '" ในระบบ'
          };
        }
      } else {
        nextOwner = '';
      }
    }
  }

  var code = rawCode || (base && base.code) || generateUniqueCustomerCode_(customers);
  var record = {
    id: base ? base.id : 'cust-row-' + (customers.length + 2),
    code: code,
    name: name || (base ? base.name : code),
    branch: data.branch !== undefined ? String(data.branch || '').trim() : (base ? (base.branch || '') : ''),
    address: data.address !== undefined ? String(data.address || '').trim() : (base ? base.address : ''),
    taxId: data.taxId !== undefined ? String(data.taxId || '').trim() : (base ? base.taxId : ''),
    phone: data.phone !== undefined ? String(data.phone || '').trim() : (base ? base.phone : ''),
    shipping: data.shipping !== undefined ? String(data.shipping || '').trim() : (base ? base.shipping : ''),
    paymentTerm: normalizePaymentTerm_(data.paymentTerm !== undefined && String(data.paymentTerm).trim() !== '' ? data.paymentTerm : (base ? base.paymentTerm : '30')),
    updatedAt: nowIso
  };
  if (nextOwner) {
    record.ownerUsername = nextOwner;
  }

  var prevOwnerKey = normalizeOwnerKey_(base ? base.ownerUsername : '');
  var nextOwnerKey = normalizeOwnerKey_(record.ownerUsername);
  var ownerChanged = Boolean(base) && !actorIsSale && prevOwnerKey !== nextOwnerKey;
  var rawSyncMode = String(data.syncQuotationsMode || '').trim();
  var syncQuotationsMode =
    base && (rawSyncMode === 'fill_and_changed' || rawSyncMode === 'overwrite')
      ? rawSyncMode
      : 'none';
  var beforeForSync =
    base && data.previousCustomer && typeof data.previousCustomer === 'object'
      ? Object.assign({}, base, data.previousCustomer)
      : base;

  var customerRowUnchanged =
    base &&
    base.code === record.code &&
    base.name === record.name &&
    (base.branch || '') === (record.branch || '') &&
    base.address === record.address &&
    base.taxId === record.taxId &&
    base.phone === record.phone &&
    base.shipping === record.shipping &&
    base.paymentTerm === record.paymentTerm &&
    (base.ownerUsername || '') === (record.ownerUsername || '');

  if (customerRowUnchanged && syncQuotationsMode === 'none') {
    return {
      success: true,
      customer: base,
      customers: customers,
      hash: custMeta.hash,
      changed: false,
      ownerChanged: false
    };
  }

  var nextCustHash = custMeta.hash;
  if (!customerRowUnchanged) {
    var sheet = ensureSheetWithHeaders_(ss, mapping.customers, CUSTOMER_HEADERS);
    var custColsToEnsure = ['paymentTerm', 'branch'];
    if (record.ownerUsername || data.ownerUsername !== undefined) {
      custColsToEnsure.push('ownerUsername');
    }
    ensureMissingHeaderColumns_(sheet, CUSTOMER_ORDER_, CUSTOMER_ALIASES_, CUSTOMER_HEADERS, custColsToEnsure);
    if (idx !== -1) {
      var rowNum = parseInt(base.id.replace('cust-row-', ''), 10);
      if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow()) {
        var lastCol = Math.max(sheet.getLastColumn(), CUSTOMER_HEADERS.length);
        var existingCells = sheet.getRange(rowNum, 1, 1, lastCol).getDisplayValues()[0];
        var alignedCells = buildAlignedCustomerRow_(sheet, record, existingCells);
        writeCustomerRowSafe_(sheet, rowNum, alignedCells, record.ownerUsername || '');
        customers[idx] = record;
      } else {
        customers[idx] = record;
        writeSheetMatrix_(
          sheet,
          [CUSTOMER_HEADERS].concat(
            customers.map(function (c) {
              return [c.code, c.name, c.address, c.taxId, c.phone, c.shipping, c.paymentTerm, c.branch || '', c.ownerUsername || ''];
            })
          )
        );
      }
    } else {
      var newCells = buildAlignedCustomerRow_(sheet, record);
      var nextRowNum = Math.max(2, sheet.getLastRow() + 1);
      writeCustomerRowSafe_(sheet, nextRowNum, newCells, record.ownerUsername || '');
      record.id = 'cust-row-' + nextRowNum;
      customers.push(record);
    }
    nextCustHash = computeCustomersHash_(customers);
    setCachedEntity_(ss.getId(), 'customers', mapping.customers, customers, nextCustHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.customers = customers;
      REQ_MEMO_.customersHash = nextCustHash;
    }
  }

  var cascadeResult = null;
  if (ownerChanged && base) {
    cascadeResult = cascadeCustomerOwnerToRecordsGas_(
      ss,
      mapping,
      [base, record],
      record.ownerUsername || '',
      nowIso
    );
  }

  var syncResult = null;
  if (syncQuotationsMode !== 'none' && base) {
    syncResult = syncCustomerFieldsToQuotationsGas_(
      ss,
      mapping,
      [base, record],
      beforeForSync,
      record,
      syncQuotationsMode,
      nowIso,
      cascadeResult ? cascadeResult.quotations : null
    );
  }

  var out = {
    success: true,
    customer: customerRowUnchanged ? base : record,
    customers: customers,
    hash: nextCustHash,
    changed: !customerRowUnchanged,
    ownerChanged: ownerChanged,
    previousPaymentTerm: !customerRowUnchanged && base ? base.paymentTerm : null
  };
  if (cascadeResult) {
    out.updatedQuotationsCount = cascadeResult.updatedQuotationsCount;
    out.updatedBackordersCount = cascadeResult.updatedBackordersCount;
    out.quotations = cascadeResult.quotations;
    out.quotationsHash = cascadeResult.quotationsHash;
    out.backorders = cascadeResult.backorders;
    out.backordersHash = cascadeResult.backordersHash;
  }
  if (syncResult && syncResult.syncedQuotationsCount > 0) {
    out.syncedQuotationsCount = syncResult.syncedQuotationsCount;
    out.quotations = syncResult.quotations;
    out.quotationsHash = syncResult.quotationsHash;
  }
  return out;
}

function handleUpsertCustomer_(ss, mapping, actor, clientId, body) {
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var payload = body && typeof body === 'object' ? Object.assign({}, body) : {};
    if (payload.syncQuotationsMode === undefined) {
      payload.syncQuotationsMode = 'fill_and_changed';
    }
    var res = upsertCustomerInternal_(ss, mapping, payload, actor);
    if (!res.success) return errRes_(res.status || 400, res.message);
    var latestAuditLogs = null;
    if (res.previousPaymentTerm !== null && res.previousPaymentTerm !== undefined) {
      var termAudit = buildPaymentTermAuditGas_(
        'customer',
        res.customer.code || res.customer.id,
        '[' + res.customer.code + '] ' + res.customer.name,
        res.previousPaymentTerm,
        res.customer.paymentTerm,
        res.customer.name,
        '',
        actor
      );
      if (termAudit) {
        if (res.customer.ownerUsername) {
          termAudit.before = Object.assign({}, termAudit.before, { ownerUsername: res.customer.ownerUsername });
          termAudit.after = Object.assign({}, termAudit.after, { ownerUsername: res.customer.ownerUsername });
        }
        latestAuditLogs = appendAuditLog_(termAudit);
      }
    }
    var notifMessage = actor.username + ': ' + res.customer.name;
    var msgParts = [];
    if (res.ownerChanged) {
      var movedQ = Number(res.updatedQuotationsCount || 0);
      var movedB = Number(res.updatedBackordersCount || 0);
      var ownerLabel = res.customer.ownerUsername || 'ยังไม่ระบุ';
      if (movedQ > 0 || movedB > 0) {
        msgParts.push('ย้ายใบเสนอราคา ' + movedQ + ' ใบ, ค้างส่ง ' + movedB + ' รายการ ไปยัง ' + ownerLabel);
      } else {
        msgParts.push('เปลี่ยนผู้รับผิดชอบเป็น ' + ownerLabel);
      }
    }
    var syncedQ = Number(res.syncedQuotationsCount || 0);
    if (syncedQ > 0) {
      msgParts.push('อัปเดตข้อมูลลูกค้าในใบเสนอราคา ' + syncedQ + ' ใบ');
    }
    if (msgParts.length > 0) {
      notifMessage += ' (' + msgParts.join(', ') + ')';
    }
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'อัปเดตลูกค้า ' + res.customer.name,
      'customer',
      'updated',
      'บันทึกข้อมูลลูกค้า',
      notifMessage,
      actor.username,
      res.customer.id,
      res.customer.ownerUsername || ''
    );
    var visibleCustomers = filterCustomersForActorGas_(actor, res.customers);
    var scopedCustHash = computeCustomersHash_(visibleCustomers);
    var allQuotations = res.quotations || readQuotations_(ss, mapping.quotations);
    var allBackorders = res.backorders || readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders);
    var fullCtx = {
      customers: res.customers,
      quotations: allQuotations,
      backorders: allBackorders
    };
    var visibleNotifs = filterNotificationsForActorGas_(actor, meta.notifications, fullCtx);
    var out = {
      success: true,
      status: 200,
      customer: res.customer,
      notifications: visibleNotifs,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { customers: scopedCustHash }
    };
    var quotesTouched = Boolean(res.ownerChanged || syncedQ > 0);
    if (quotesTouched) {
      var visibleQuotes = filterQuotationsForActorGas_(actor, allQuotations, res.customers);
      out.quotations = visibleQuotes;
      out.hashes.quotations = computeQuotationsHash_(visibleQuotes);
    }
    if (syncedQ > 0) {
      out.syncedQuotationsCount = syncedQ;
    }
    if (res.ownerChanged) {
      var visibleBackorders = filterBackordersForActorGas_(actor, allBackorders, res.customers);
      out.ownerChanged = true;
      out.updatedQuotationsCount = Number(res.updatedQuotationsCount || 0);
      out.updatedBackordersCount = Number(res.updatedBackordersCount || 0);
      out.backorders = visibleBackorders;
      out.hashes.backorders = computeBackordersHash_(visibleBackorders);
    }
    if (latestAuditLogs && canViewAuditLogsGas_(actor.role)) {
      var visibleLogs = filterAuditLogsForActorGas_(actor, latestAuditLogs, fullCtx);
      out.auditLogs = visibleLogs;
      out.hashes.auditLogs = computeAuditLogsHash_(visibleLogs);
    }
    if (!body.compactResponse) {
      out.customers = visibleCustomers;
    }
    return out;
  } finally {
    lock.releaseLock();
  }
}

function handleBulkAssignCustomerOwners_(ss, mapping, actor, clientId, body) {
  if (!canAssignCustomerOwnersGas_(actor.role)) {
    return errRes_(403, 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กำหนดผู้รับผิดชอบลูกค้าได้');
  }
  var customerIds = Array.isArray(body.customerIds) ? body.customerIds : [];
  var customerRefs = Array.isArray(body.customerRefs) ? body.customerRefs : [];
  var idMap = {};
  var codeMap = {};
  var nameMap = {};
  var idCount = 0;
  for (var i = 0; i < customerIds.length; i++) {
    var cleanId = String(customerIds[i] || '').trim();
    if (cleanId && !idMap[cleanId]) {
      idMap[cleanId] = true;
      idCount += 1;
    }
  }
  var refCount = 0;
  for (var ri = 0; ri < customerRefs.length; ri++) {
    var ref = customerRefs[ri];
    if (!ref || typeof ref !== 'object') continue;
    var refId = String(ref.id || '').trim();
    var refCode = String(ref.code || '').trim().toLowerCase();
    var refName = String(ref.name || '').trim().toLowerCase();
    if (refId && !idMap[refId]) {
      idMap[refId] = true;
      idCount += 1;
    }
    if (refCode) {
      codeMap[refCode] = true;
      refCount += 1;
    } else if (refName) {
      nameMap[refName] = true;
      refCount += 1;
    }
  }
  if (idCount === 0 && refCount === 0) {
    return errRes_(400, 'กรุณาเลือกลูกค้าอย่างน้อย 1 รายการ');
  }
  var requestedOwner = String(body.ownerUsername !== undefined ? body.ownerUsername : '').trim();
  var canonicalOwner = '';
  if (requestedOwner) {
    canonicalOwner = resolveCanonicalOwnerUsernameGas_(ss, mapping, requestedOwner);
    if (!canonicalOwner) {
      return errRes_(400, 'ไม่พบบัญชีผู้ใช้งาน "' + requestedOwner + '" ในระบบ');
    }
  }

  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var customers = readCustomers_(ss, mapping.customers).slice();
    var matchedCustomers = [];
    var nowIso = new Date().toISOString();

    var custSheet = ensureSheetWithHeaders_(ss, mapping.customers, CUSTOMER_HEADERS);
    ensureMissingHeaderColumns_(custSheet, CUSTOMER_ORDER_, CUSTOMER_ALIASES_, CUSTOMER_HEADERS, ['ownerUsername']);
    var custHeaderInfo = getFreshHeaderInfo_(custSheet, CUSTOMER_ALIASES_, CUSTOMER_ORDER_);
    var custOwnerColIdx = custHeaderInfo.indices.ownerUsername;
    var custOwnerHeader =
      custOwnerColIdx >= 0 && custOwnerColIdx < custHeaderInfo.headerRow.length
        ? String(custHeaderInfo.headerRow[custOwnerColIdx] || '').trim()
        : '';
    if (!custHeaderInfo.isHeader || custOwnerColIdx < 0 || !isHeaderMatchingKey_(custOwnerHeader, CUSTOMER_ALIASES_, 'ownerUsername')) {
      return errRes_(500, 'ไม่พบคอลัมน์ "เจ้าของข้อมูล (Username)" ในแท็บลูกค้า กรุณาตรวจสอบหัวตารางใน Google Sheet');
    }

    for (var ci = 0; ci < customers.length; ci++) {
      var c = customers[ci];
      if (!c) continue;
      var cCodeKey = String(c.code || '').trim().toLowerCase();
      var cNameKey = String(c.name || '').trim().toLowerCase();
      var isMatched =
        Boolean(idMap[c.id]) ||
        Boolean(cCodeKey && codeMap[cCodeKey]) ||
        Boolean(!cCodeKey && cNameKey && nameMap[cNameKey]);
      if (!isMatched) continue;
      var updatedC = Object.assign({}, c, { updatedAt: nowIso });
      if (canonicalOwner) updatedC.ownerUsername = canonicalOwner;
      else delete updatedC.ownerUsername;
      customers[ci] = updatedC;
      matchedCustomers.push(updatedC);
      var cRowNum = parseInt(String(updatedC.id || '').replace('cust-row-', ''), 10);
      if (!isNaN(cRowNum) && cRowNum >= 2 && cRowNum <= custSheet.getLastRow()) {
        writeOwnerCellSafe_(custSheet, cRowNum, custOwnerColIdx, canonicalOwner, custOwnerHeader, 'ownerUsername', CUSTOMER_ALIASES_);
      }
    }

    if (matchedCustomers.length === 0) {
      return errRes_(400, 'ไม่พบลูกค้าที่เลือกในระบบ');
    }

    var nextCustHash = computeCustomersHash_(customers);
    setCachedEntity_(ss.getId(), 'customers', mapping.customers, customers, nextCustHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.customers = customers;
      REQ_MEMO_.customersHash = nextCustHash;
    }

    var cascadeResult = cascadeCustomerOwnerToRecordsGas_(
      ss,
      mapping,
      matchedCustomers,
      canonicalOwner,
      nowIso
    );

    var ownerLabel = canonicalOwner || 'ไม่ระบุเจ้าของ (เห็นเฉพาะ Admin)';
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'ย้ายเจ้าของลูกค้า ' + matchedCustomers.length + ' ราย',
      'customer',
      'updated',
      'กำหนดผู้รับผิดชอบลูกค้า',
      actor.username + ' ย้ายลูกค้า ' + matchedCustomers.length + ' ราย (พร้อมใบเสนอราคา ' + cascadeResult.updatedQuotationsCount + ' ใบ, ค้างส่ง ' + cascadeResult.updatedBackordersCount + ' รายการ) ไปยัง ' + ownerLabel,
      actor.username,
      matchedCustomers[0].id,
      canonicalOwner
    );

    return {
      success: true,
      status: 200,
      assignedCount: matchedCustomers.length,
      updatedQuotationsCount: cascadeResult.updatedQuotationsCount,
      updatedBackordersCount: cascadeResult.updatedBackordersCount,
      ownerUsername: canonicalOwner,
      customers: customers,
      quotations: cascadeResult.quotations,
      backorders: cascadeResult.backorders,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: {
        customers: nextCustHash,
        quotations: cascadeResult.quotationsHash,
        backorders: cascadeResult.backordersHash,
        notifications: computeNotificationsHash_(meta.notifications)
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteCustomer_(ss, mapping, actor, clientId, custId) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์ลบข้อมูลลูกค้า');
  }
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var customers = readCustomers_(ss, mapping.customers);
    var targetIdx = -1;
    for (var i = 0; i < customers.length; i++) {
      if (customers[i].id === custId) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      for (var cIdx = 0; cIdx < customers.length; cIdx++) {
        if (customers[cIdx].code === custId) {
          targetIdx = cIdx;
          break;
        }
      }
    }
    var remaining = [];
    var removed = targetIdx !== -1 ? customers[targetIdx] : null;
    for (var rIdx = 0; rIdx < customers.length; rIdx++) {
      if (rIdx !== targetIdx) remaining.push(customers[rIdx]);
    }
    if (!removed) return errRes_(404, 'ไม่พบข้อมูลลูกค้า');
    var sheet = ensureSheetWithHeaders_(ss, mapping.customers, CUSTOMER_HEADERS);
    var rowNum = parseInt(removed.id.replace('cust-row-', ''), 10);
    if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow() && typeof sheet.deleteRow === 'function') {
      sheet.deleteRow(rowNum);
      for (var k = 0; k < remaining.length; k++) {
        var r = parseInt(String(remaining[k].id || '').replace('cust-row-', ''), 10);
        if (!isNaN(r) && r > rowNum) {
          remaining[k] = Object.assign({}, remaining[k], { id: 'cust-row-' + (r - 1) });
        }
      }
    } else {
      writeSheetMatrix_(
        sheet,
        [CUSTOMER_HEADERS].concat(
          remaining.map(function (c) {
            return [c.code, c.name, c.address, c.taxId, c.phone, c.shipping, c.paymentTerm, c.branch || '', c.ownerUsername || ''];
          })
        )
      );
      remaining = remaining.map(function (c, idx) {
        return Object.assign({}, c, { id: 'cust-row-' + (idx + 2) });
      });
    }
    var custHash = computeCustomersHash_(remaining);
    setCachedEntity_(ss.getId(), 'customers', mapping.customers, remaining, custHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.customers = remaining;
      REQ_MEMO_.customersHash = custHash;
    }
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'ลบลูกค้า ' + removed.name,
      'customer',
      'deleted',
      'ลบข้อมูลลูกค้า',
      actor.username + ': ' + removed.name,
      actor.username,
      custId,
      removed.ownerUsername || ''
    );
    return {
      success: true,
      status: 200,
      customers: remaining,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { customers: custHash }
    };
  } finally {
    lock.releaseLock();
  }
}

function quotationToDefaultRow_(q) {
  return [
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
    q.createdBy || ''
  ];
}

function buildAlignedQuotationRow_(sheet, q, existingRowCells) {
  return buildAlignedRowValues_(
    sheet,
    QUOTATION_ORDER_,
    QUOTATION_ALIASES_,
    QUOTATION_HEADERS,
    {
      quoteNumber: q.quoteNumber,
      date: q.date,
      customerId: q.customerId,
      customerName: q.customerName,
      customerAddress: q.customerAddress,
      customerContact: q.customerContact,
      customerShipping: q.customerShipping,
      grandTotal: q.grandTotal,
      items: JSON.stringify(q.items),
      customerTaxId: q.customerTaxId,
      includeVat: q.includeVat ? 'TRUE' : 'FALSE',
      validDays: q.validDays,
      paymentTerm: q.paymentTerm,
      note: q.note || '',
      salesContact: q.salesContact || '',
      salesPhone: q.salesPhone || '',
      customerBranch: q.customerBranch || '',
      internalNote: q.internalNote || '',
      ownerUsername: q.ownerUsername || '',
      createdBy: q.createdBy || ''
    },
    quotationToDefaultRow_(q),
    existingRowCells
  );
}

function handleSaveQuotation_(ss, mapping, actor, clientId, body) {
  var quoteNumber = String(body.quoteNumber || '').trim();
  var customerName = String(body.customerName || '').trim();
  var items = Array.isArray(body.items) ? body.items : [];
  if (!quoteNumber) return errRes_(400, 'กรุณาระบุเลขที่ใบเสนอราคา');
  if (!customerName) return errRes_(400, 'กรุณาระบุชื่อลูกค้า');
  if (items.length === 0) return errRes_(400, 'กรุณาเลือกรายการสินค้าอย่างน้อย 1 รายการ');

  var itemsJson = JSON.stringify(items);
  if (itemsJson.length > 49500) {
    return errRes_(400, 'รายการสินค้าในใบเสนอราคามีขนาดเกินขีดจำกัด 50,000 ตัวอักษรของ Google Sheets กรุณาแบ่งเป็นหลายใบเสนอราคา');
  }

  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกใบเสนอราคาอื่นอยู่ กรุณากดบันทึกอีกครั้ง');
  try {
    var quotations = readQuotations_(ss, mapping.quotations).slice();
    var allCustomersBefore = readCustomers_(ss, mapping.customers);

    var existingIdx = -1;
    for (var i = 0; i < quotations.length; i++) {
      if (quotations[i].quoteNumber === quoteNumber) {
        existingIdx = i;
        break;
      }
    }

    if (body.expectNew && existingIdx !== -1) {
      var nextNum = getNextQuoteNumber_(quotations);
      return errRes_(
        409,
        'เลขที่ใบเสนอราคา ' + quoteNumber + ' ถูกผู้ใช้งานอื่นบันทึกไปแล้ว กรุณาใช้เลขที่ใหม่ ' + nextNum,
        { conflict: true, nextQuoteNumber: nextNum }
      );
    }

    var customerCode = String(body.customerId || '').trim();
    var existingQuote = existingIdx !== -1 ? quotations[existingIdx] : null;
    var existingCustBefore = resolveCustomerByRefGas_(allCustomersBefore, customerCode, customerName);

    if (!isPrivilegedRoleGas_(actor.role)) {
      if (existingQuote && !canViewQuotationGas_(actor, existingQuote, allCustomersBefore)) {
        return errRes_(403, 'ไม่มีสิทธิ์แก้ไขใบเสนอราคาของพนักงานขายท่านอื่น');
      }
      if (existingCustBefore && !canViewCustomerGas_(actor, existingCustBefore)) {
        return errRes_(403, 'ไม่มีสิทธิ์ใช้ข้อมูลลูกค้าของพนักงานขายท่านอื่น หรือลูกค้าที่ยังไม่มีผู้รับผิดชอบ');
      }
    }

    // createdBy is recorded once on creation and never changed on edit
    var resolvedCreatedBy = existingQuote
      ? (existingQuote.createdBy ? String(existingQuote.createdBy).trim() : '')
      : actor.username;

    var resolvedOwnerUsername = '';
    if (!isPrivilegedRoleGas_(actor.role)) {
      resolvedOwnerUsername =
        (existingCustBefore && existingCustBefore.ownerUsername) ||
        (existingQuote && existingQuote.ownerUsername) ||
        actor.username;
    } else if (existingCustBefore && existingCustBefore.ownerUsername) {
      resolvedOwnerUsername = existingCustBefore.ownerUsername;
    } else if (body.ownerUsername !== undefined) {
      resolvedOwnerUsername = resolveCanonicalOwnerUsernameGas_(ss, mapping, body.ownerUsername);
    } else if (existingQuote && existingQuote.ownerUsername) {
      resolvedOwnerUsername = existingQuote.ownerUsername;
    }

    // Auto-sync customer record alongside quotation (skips sheet read/write when warm & unchanged)
    var custPayload = {
      code: customerCode,
      name: customerName,
      branch: body.customerBranch,
      address: body.customerAddress,
      taxId: body.customerTaxId,
      phone: body.customerContact,
      shipping: body.customerShipping,
      paymentTerm: body.paymentTerm
    };
    if (!existingCustBefore && resolvedOwnerUsername) {
      custPayload.ownerUsername = resolvedOwnerUsername;
    }
    var custResult = upsertCustomerInternal_(ss, mapping, custPayload, actor);

    var actorDisplayName =
      actor && actor.role !== 'Super Admin'
        ? String(actor.name || actor.username || '').trim()
        : '';
    var actorPhone =
      actor && actor.role !== 'Super Admin'
        ? String(actor.phone || '').trim()
        : '';
    var resolvedSalesContact = existingQuote
      ? String(existingQuote.salesContact || '').trim()
      : actorDisplayName;
    var resolvedSalesPhone = existingQuote
      ? String(
          existingQuote.salesPhone ||
            (actorDisplayName && resolvedSalesContact === actorDisplayName ? actorPhone : '') ||
            body.salesPhone ||
            ''
        ).trim()
      : actorPhone;
    var rawBodyPaymentTerm =
      body.paymentTerm !== undefined ? String(body.paymentTerm).trim() : '30';

    var record = {
      quoteNumber: quoteNumber,
      date: String(body.date || '').trim(),
      customerId: custResult.success ? custResult.customer.code : customerCode,
      customerName: customerName,
      customerBranch: String(body.customerBranch || '').trim(),
      customerAddress: String(body.customerAddress || '').trim(),
      customerTaxId: String(body.customerTaxId || '').trim(),
      customerContact: String(body.customerContact || '').trim(),
      customerShipping: String(body.customerShipping || '').trim(),
      validDays: normalizeValidDays_(body.validDays || '30'),
      paymentTerm: normalizePaymentTerm_(rawBodyPaymentTerm !== '' ? rawBodyPaymentTerm : '30'),
      note: String(body.note || '').trim(),
      internalNote: String(body.internalNote || '').trim(),
      includeVat: Boolean(body.includeVat),
      grandTotal: Math.round(parseNumericAmount_(body.grandTotal, 0) * 100) / 100,
      items: items,
      updatedBy: actor.username,
      updatedAt: new Date().toISOString()
    };
    if (resolvedSalesContact) {
      record.salesContact = resolvedSalesContact;
    }
    if (resolvedSalesPhone) {
      record.salesPhone = resolvedSalesPhone;
    }
    if (resolvedOwnerUsername) {
      record.ownerUsername = resolvedOwnerUsername;
    }
    if (resolvedCreatedBy) {
      record.createdBy = resolvedCreatedBy;
    }

    var sheet = ensureSheetWithHeaders_(ss, mapping.quotations, QUOTATION_HEADERS);
    ensureMissingHeaderColumns_(sheet, QUOTATION_ORDER_, QUOTATION_ALIASES_, QUOTATION_HEADERS, ['paymentTerm', 'salesContact', 'salesPhone', 'customerBranch', 'internalNote', 'ownerUsername', 'createdBy']);
    if (existingIdx !== -1) {
      var existingRowNum = Number(quotations[existingIdx]._rowNum);
      if (!isNaN(existingRowNum) && existingRowNum >= 2 && existingRowNum <= sheet.getLastRow()) {
        var lastCol = Math.max(sheet.getLastColumn(), QUOTATION_HEADERS.length);
        var existingCells = sheet.getRange(existingRowNum, 1, 1, lastCol).getDisplayValues()[0];
        var alignedCells = buildAlignedQuotationRow_(sheet, record, existingCells);
        sheet.getRange(existingRowNum, 1, 1, alignedCells.length).setValues([alignedCells]);
        record._rowNum = existingRowNum;
        quotations[existingIdx] = record;
      } else {
        quotations[existingIdx] = record;
        writeSheetMatrix_(sheet, [QUOTATION_HEADERS].concat(quotations.slice().reverse().map(quotationToDefaultRow_)));
      }
    } else {
      // O(1) fast append at bottom avoids shifting thousands of rows via insertRowBefore(2)
      var alignedNew = buildAlignedQuotationRow_(sheet, record);
      sheet.appendRow(alignedNew);
      record._rowNum = sheet.getLastRow();
      quotations.unshift(record);
    }

    var quoteHash = computeQuotationsHash_(quotations);
    setCachedEntity_(ss.getId(), 'quotations', mapping.quotations, quotations, quoteHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.quotations = quotations;
      REQ_MEMO_.quotationsHash = quoteHash;
    }

    var latestAuditLogs = null;
    if (existingQuote) {
      var quoteTermAudit = buildPaymentTermAuditGas_(
        'quotation',
        record.quoteNumber,
        record.quoteNumber + ' · ' + record.customerName,
        existingQuote.paymentTerm,
        record.paymentTerm,
        record.customerName,
        '',
        actor
      );
      if (quoteTermAudit) {
        quoteTermAudit.before = Object.assign({}, quoteTermAudit.before, { ownerUsername: existingQuote.ownerUsername || '', createdBy: existingQuote.createdBy || '' });
        quoteTermAudit.after = Object.assign({}, quoteTermAudit.after, { ownerUsername: record.ownerUsername || '', createdBy: record.createdBy || '' });
        latestAuditLogs = appendAuditLog_(quoteTermAudit);
      }
    } else if (custResult.success && custResult.previousPaymentTerm !== null && custResult.previousPaymentTerm !== undefined) {
      var custTermAudit = buildPaymentTermAuditGas_(
        'customer',
        custResult.customer.code || custResult.customer.id,
        '[' + custResult.customer.code + '] ' + custResult.customer.name,
        custResult.previousPaymentTerm,
        record.paymentTerm,
        record.customerName,
        record.quoteNumber,
        actor
      );
      if (custTermAudit) {
        custTermAudit.before = Object.assign({}, custTermAudit.before, { ownerUsername: custResult.customer.ownerUsername || '' });
        custTermAudit.after = Object.assign({}, custTermAudit.after, { ownerUsername: custResult.customer.ownerUsername || '' });
        latestAuditLogs = appendAuditLog_(custTermAudit);
      }
    }

    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'บันทึกใบเสนอราคา ' + record.quoteNumber,
      'quotation',
      existingIdx !== -1 ? 'updated' : 'created',
      existingIdx !== -1 ? 'แก้ไขใบเสนอราคา' : 'บันทึกใบเสนอราคาใหม่',
      actor.username + ': ' + record.quoteNumber + ' (' + record.customerName + ')',
      actor.username,
      record.quoteNumber,
      record.ownerUsername || '',
      record.createdBy || ''
    );

    var allCustomersAfter = custResult.success ? custResult.customers : allCustomersBefore;
    var visibleCustomersAfter = filterCustomersForActorGas_(actor, allCustomersAfter);
    var visibleQuotationsAfter = filterQuotationsForActorGas_(actor, quotations, allCustomersAfter);
    var scopedQuoteHash = isPrivilegedRoleGas_(actor.role) ? quoteHash : computeQuotationsHash_(visibleQuotationsAfter);
    var scopedCustHash = custResult.success
      ? (isPrivilegedRoleGas_(actor.role) ? (custResult.hash || computeCustomersHash_(allCustomersAfter)) : computeCustomersHash_(visibleCustomersAfter))
      : undefined;
    var fullCtxAfter = {
      customers: allCustomersAfter,
      quotations: quotations,
      backorders: readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders)
    };
    var visibleNotifsAfter = filterNotificationsForActorGas_(actor, meta.notifications, fullCtxAfter);

    var response = {
      success: true,
      status: 200,
      quotation: record,
      nextQuoteNumber: getNextQuoteNumber_(quotations),
      notifications: visibleNotifsAfter,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: {
        quotations: scopedQuoteHash,
        customers: scopedCustHash
      }
    };
    if (latestAuditLogs && canViewAuditLogsGas_(actor.role)) {
      var visibleAuditAfter = filterAuditLogsForActorGas_(actor, latestAuditLogs, fullCtxAfter);
      response.auditLogs = visibleAuditAfter;
      response.hashes.auditLogs = computeAuditLogsHash_(visibleAuditAfter);
    }
    if (!body.compactResponse) {
      response.quotations = visibleQuotationsAfter;
    }
    if (custResult.success && custResult.changed) {
      response.customers = visibleCustomersAfter;
    }
    return response;
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteQuotation_(ss, mapping, actor, clientId, quoteNumber) {
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var quotations = readQuotations_(ss, mapping.quotations);
    var allCustomers = readCustomers_(ss, mapping.customers);
    var remaining = [];
    var removed = null;
    for (var i = 0; i < quotations.length; i++) {
      if (quotations[i].quoteNumber === quoteNumber) {
        removed = quotations[i];
      } else {
        remaining.push(quotations[i]);
      }
    }
    if (!removed) return errRes_(404, 'ไม่พบใบเสนอราคา');
    if (!canDeleteQuotationGas_(actor, removed, allCustomers)) {
      return errRes_(403, 'ไม่มีสิทธิ์ลบใบเสนอราคาของพนักงานขายท่านอื่น');
    }
    var sheet = ensureSheetWithHeaders_(ss, mapping.quotations, QUOTATION_HEADERS);
    var rowNum = Number(removed._rowNum);
    if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow() && typeof sheet.deleteRow === 'function') {
      sheet.deleteRow(rowNum);
      for (var qIdx = 0; qIdx < remaining.length; qIdx++) {
        var qr = Number(remaining[qIdx]._rowNum);
        if (!isNaN(qr) && qr > rowNum) {
          remaining[qIdx] = Object.assign({}, remaining[qIdx], { _rowNum: qr - 1 });
        }
      }
    } else {
      writeSheetMatrix_(sheet, [QUOTATION_HEADERS].concat(remaining.slice().reverse().map(quotationToDefaultRow_)));
      for (var qrIdx = 0; qrIdx < remaining.length; qrIdx++) {
        remaining[qrIdx] = Object.assign({}, remaining[qrIdx], { _rowNum: remaining.length + 1 - qrIdx });
      }
    }
    var quoteHash = computeQuotationsHash_(remaining);
    setCachedEntity_(ss.getId(), 'quotations', mapping.quotations, remaining, quoteHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.quotations = remaining;
      REQ_MEMO_.quotationsHash = quoteHash;
    }
    var latestAuditLogs = appendAuditLog_(buildQuotationDeleteAuditGas_(removed, actor));
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'ลบใบเสนอราคา ' + quoteNumber,
      'quotation',
      'deleted',
      'ลบใบเสนอราคา',
      actor.username + ': ' + quoteNumber,
      actor.username,
      quoteNumber,
      removed.ownerUsername || resolveEffectiveQuotationOwnerGas_(removed, allCustomers),
      removed.createdBy || ''
    );
    var visibleRemaining = filterQuotationsForActorGas_(actor, remaining, allCustomers);
    var scopedQuoteHash = isPrivilegedRoleGas_(actor.role) ? quoteHash : computeQuotationsHash_(visibleRemaining);
    var fullCtxDel = {
      customers: allCustomers,
      quotations: remaining,
      backorders: readBackorders_(ss, mapping.backorders || DEFAULT_MAPPING.backorders)
    };
    var visibleNotifsDel = filterNotificationsForActorGas_(actor, meta.notifications, fullCtxDel);
    var visibleLogsDel = filterAuditLogsForActorGas_(actor, latestAuditLogs, fullCtxDel);
    return {
      success: true,
      status: 200,
      quotations: visibleRemaining,
      notifications: visibleNotifsDel,
      auditLogs: visibleLogsDel,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { quotations: scopedQuoteHash, auditLogs: computeAuditLogsHash_(visibleLogsDel) }
    };
  } finally {
    lock.releaseLock();
  }
}

function extractDriveFileIdFromUrl_(url) {
  var raw = String(url || '').trim();
  if (!raw) return '';
  var pathMatch = raw.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,120})/i);
  if (pathMatch && pathMatch[1]) return pathMatch[1];
  var queryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/i);
  if (queryMatch && queryMatch[1] && /drive\.google\.com|googleusercontent\.com/i.test(raw)) {
    return queryMatch[1];
  }
  return '';
}

function parseBackorderImagesCell_(raw) {
  if (Array.isArray(raw)) {
    return sanitizeBackorderImagesList_(raw);
  }
  var text = String(raw || '').trim();
  if (!text) return [];
  if (text.charAt(0) === '[') {
    try {
      var parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return sanitizeBackorderImagesList_(parsed);
    } catch (e) {
      // fall through to line/comma split
    }
  }
  return sanitizeBackorderImagesList_(text.split(/[\r\n,]+/));
}

function sanitizeBackorderImagesList_(list) {
  if (!Array.isArray(list)) return [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var item = typeof list[i] === 'string' ? list[i].trim() : '';
    if (!item) continue;
    var isData = /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(item);
    var isHttp = /^https?:\/\//i.test(item);
    if (!isData && !isHttp) continue;
    if (out.indexOf(item) === -1) {
      out.push(item);
    }
    if (out.length >= MAX_BACKORDER_IMAGES_) break;
  }
  return out;
}

function getOrCreateBackorderImagesFolder_() {
  var savedId = '';
  try {
    savedId = String(PropertiesService.getScriptProperties().getProperty(PROP_BACKORDER_IMAGES_FOLDER_ID) || '').trim();
  } catch (e) {
    savedId = '';
  }

  var folder = null;
  if (savedId && typeof DriveApp.getFolderById === 'function') {
    try {
      var candidate = DriveApp.getFolderById(savedId);
      if (candidate && (!candidate.isTrashed || !candidate.isTrashed())) {
        folder = candidate;
      }
    } catch (e) {
      folder = null;
    }
  }

  if (!folder && typeof DriveApp.getFoldersByName === 'function') {
    try {
      var iter = DriveApp.getFoldersByName(BACKORDER_IMAGES_FOLDER_NAME);
      while (iter.hasNext()) {
        var nextFolder = iter.next();
        if (!nextFolder.isTrashed || !nextFolder.isTrashed()) {
          folder = nextFolder;
          break;
        }
      }
    } catch (e) {
      folder = null;
    }
  }

  if (!folder && typeof DriveApp.createFolder === 'function') {
    folder = DriveApp.createFolder(BACKORDER_IMAGES_FOLDER_NAME);
  }

  if (folder) {
    try {
      PropertiesService.getScriptProperties().setProperty(PROP_BACKORDER_IMAGES_FOLDER_ID, folder.getId());
    } catch (e) {
      // ignore property persistence failure
    }
  }
  return folder;
}

function setupBackorderDriveFolder() {
  var folder = getOrCreateBackorderImagesFolder_();
  var folderId = folder ? folder.getId() : '';
  var folderUrl = folderId ? ('https://drive.google.com/drive/folders/' + folderId) : '';
  try {
    SpreadsheetApp.getUi().alert(
      'ตั้งค่าโฟลเดอร์รูปภาพค้างส่งบน Google Drive สำเร็จแล้ว\n\n' +
        'ชื่อโฟลเดอร์: ' + BACKORDER_IMAGES_FOLDER_NAME + '\n' +
        'Folder ID: ' + folderId + '\n' +
        'ลิงก์: ' + folderUrl + '\n\n' +
        'ขั้นต่อไป: กด Deploy → Manage deployments → Edit → New version → Deploy เพื่อเปิดใช้งานในแอปทันที'
    );
  } catch (err) {
    // ignore when invoked outside Spreadsheet UI
  }
  return {
    success: Boolean(folderId),
    folderId: folderId,
    folderName: BACKORDER_IMAGES_FOLDER_NAME,
    folderUrl: folderUrl
  };
}

function uploadBackorderImageDataUrlToDrive_(folder, backorderId, index, dataUrl) {
  var match = String(dataUrl || '').match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i);
  if (!match) return '';
  var mime = match[1].toLowerCase();
  if (mime === 'image/jpg') mime = 'image/jpeg';
  var ext = 'jpg';
  if (mime === 'image/png') ext = 'png';
  else if (mime === 'image/webp') ext = 'webp';
  else if (mime === 'image/gif') ext = 'gif';

  var base64Data = match[2];
  var safeId = String(backorderId || 'BO').replace(/[^a-zA-Z0-9_-]/g, '_');
  var fileName = safeId + '_' + (index + 1) + '_' + Date.now() + '.' + ext;
  var bytes = Utilities.base64Decode(base64Data);
  var blob = Utilities.newBlob(bytes, mime, fileName);

  var file = null;
  if (folder && typeof folder.createFile === 'function') {
    file = folder.createFile(blob);
  } else {
    file = DriveApp.createFile(blob);
  }
  if (typeof file.setSharing === 'function') {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }
  var fileId = file.getId();
  return 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600';
}

function trashDriveFileByUrl_(url) {
  var fileId = extractDriveFileIdFromUrl_(url);
  if (!fileId) return false;
  try {
    var file = DriveApp.getFileById(fileId);
    if (!file) return false;
    if (typeof file.isTrashed === 'function' && file.isTrashed()) return false;
    if (typeof file.setTrashed === 'function') {
      file.setTrashed(true);
      return true;
    }
  } catch (e) {
    return false;
  }
  return false;
}

function syncBackorderImagesWithDrive_(backorderId, incomingImages, previousImages) {
  var prevList = sanitizeBackorderImagesList_(Array.isArray(previousImages) ? previousImages : []);
  var nextList = sanitizeBackorderImagesList_(Array.isArray(incomingImages) ? incomingImages : []);
  var finalUrls = [];
  var uploadedCount = 0;
  var trashedCount = 0;
  var folder = null;

  for (var i = 0; i < nextList.length; i++) {
    var entry = nextList[i];
    if (/^data:image\//i.test(entry)) {
      if (!folder) {
        try {
          folder = getOrCreateBackorderImagesFolder_();
        } catch (e) {
          folder = null;
        }
      }
      try {
        var driveUrl = uploadBackorderImageDataUrlToDrive_(folder, backorderId, i, entry);
        if (driveUrl) {
          finalUrls.push(driveUrl);
          uploadedCount += 1;
        }
      } catch (uploadErr) {
        // Fallback: preserve data URL only if it fits within Google Sheets 50,000-char cell limit
        if (JSON.stringify(finalUrls).length + entry.length < 48000) {
          finalUrls.push(entry);
        }
      }
    } else if (/^https?:\/\//i.test(entry)) {
      if (finalUrls.indexOf(entry) === -1) {
        finalUrls.push(entry);
      }
    }
  }

  var keptFileIds = {};
  for (var k = 0; k < finalUrls.length; k++) {
    var keptId = extractDriveFileIdFromUrl_(finalUrls[k]);
    if (keptId) keptFileIds[keptId] = true;
  }
  for (var p = 0; p < prevList.length; p++) {
    var oldUrl = prevList[p];
    var oldId = extractDriveFileIdFromUrl_(oldUrl);
    if (oldId && !keptFileIds[oldId]) {
      if (trashDriveFileByUrl_(oldUrl)) {
        trashedCount += 1;
      }
    }
  }

  return {
    images: finalUrls,
    uploaded: uploadedCount,
    trashed: trashedCount
  };
}

function backorderToDefaultRow_(b) {
  return [
    b.id,
    b.date,
    b.poNumber || '',
    b.customerId || '',
    b.customerName || '',
    b.customerAddress || '',
    b.customerShipping || '',
    b.grandTotal || 0,
    JSON.stringify(b.items || []),
    b.note || '',
    b.status || 'ค้างส่ง',
    b.updatedBy || '',
    b.updatedAt || '',
    b.customerBranch || '',
    JSON.stringify(Array.isArray(b.images) ? b.images : []),
    b.ownerUsername || ''
  ];
}

function buildAlignedBackorderRow_(sheet, b, existingRowCells) {
  return buildAlignedRowValues_(
    sheet,
    BACKORDER_ORDER_,
    BACKORDER_ALIASES_,
    BACKORDER_HEADERS,
    {
      id: b.id,
      date: b.date,
      poNumber: b.poNumber || '',
      customerId: b.customerId || '',
      customerName: b.customerName || '',
      customerAddress: b.customerAddress || '',
      customerShipping: b.customerShipping || '',
      grandTotal: b.grandTotal || 0,
      items: JSON.stringify(b.items || []),
      note: b.note || '',
      status: b.status || 'ค้างส่ง',
      updatedBy: b.updatedBy || '',
      updatedAt: b.updatedAt || '',
      customerBranch: b.customerBranch || '',
      images: JSON.stringify(Array.isArray(b.images) ? b.images : []),
      ownerUsername: b.ownerUsername || ''
    },
    backorderToDefaultRow_(b),
    existingRowCells
  );
}

function handleSaveBackorder_(ss, mapping, actor, clientId, body) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'เฉพาะ Super Admin และ Admin เท่านั้นที่ใช้งานรายการค้างส่งได้');
  }
  var customerName = String(body.customerName || '').trim();
  var items = Array.isArray(body.items) ? body.items : [];
  if (!customerName) return errRes_(400, 'กรุณาระบุชื่อลูกค้า');
  if (items.length === 0) return errRes_(400, 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ');

  var itemsJson = JSON.stringify(items);
  if (itemsJson.length > 49500) {
    return errRes_(400, 'ข้อมูลสินค้ามีขนาดเกินขีดจำกัด 50,000 ตัวอักษรของ Google Sheets');
  }

  var tabName = mapping.backorders || DEFAULT_MAPPING.backorders;
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var backorders = readBackorders_(ss, tabName).slice();
    var allCustomers = readCustomers_(ss, mapping.customers);
    var requestedId = String(body.id || '').trim();
    var existingIdx = -1;
    if (requestedId) {
      for (var i = 0; i < backorders.length; i++) {
        if (backorders[i].id === requestedId) {
          existingIdx = i;
          break;
        }
      }
    }
    var existingBo = existingIdx !== -1 ? backorders[existingIdx] : null;
    var boCustId = String(body.customerId || '').trim();
    var matchedCust = resolveCustomerByRefGas_(allCustomers, boCustId, customerName);
    var resolvedBoOwner = '';
    if (body.ownerUsername !== undefined) {
      resolvedBoOwner = resolveCanonicalOwnerUsernameGas_(ss, mapping, body.ownerUsername);
    } else if (matchedCust && matchedCust.ownerUsername) {
      resolvedBoOwner = matchedCust.ownerUsername;
    } else if (existingBo && existingBo.ownerUsername) {
      resolvedBoOwner = existingBo.ownerUsername;
    }

    var now = new Date();
    var todayIso = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    var recordId = existingIdx !== -1
      ? backorders[existingIdx].id
      : (requestedId || ('BO' + String(now.getFullYear() + 543).slice(-2) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase()));

    var previousImages = existingIdx !== -1 && Array.isArray(backorders[existingIdx].images)
      ? backorders[existingIdx].images
      : [];
    var hasImagesInBody = Object.prototype.hasOwnProperty.call(body, 'images');
    var imageSync = hasImagesInBody
      ? syncBackorderImagesWithDrive_(recordId, body.images, previousImages)
      : { images: previousImages, uploaded: 0, trashed: 0 };

    var dateVal = String(body.date || '').trim() || todayIso;
    var record = {
      id: recordId,
      date: dateVal,
      poNumber: String(body.poNumber || '').trim(),
      customerId: boCustId,
      customerName: customerName,
      customerBranch: String(body.customerBranch || '').trim(),
      customerAddress: String(body.customerAddress || '').trim(),
      customerShipping: String(body.customerShipping || '').trim(),
      grandTotal: Math.round(parseNumericAmount_(body.grandTotal, 0) * 100) / 100,
      items: items,
      note: String(body.note || '').trim(),
      images: imageSync.images,
      status: String(body.status || '').trim() || 'ค้างส่ง',
      updatedBy: actor.username,
      updatedAt: now.toISOString()
    };
    if (resolvedBoOwner) {
      record.ownerUsername = resolvedBoOwner;
    }

    var sheet = ensureSheetWithHeaders_(ss, tabName, BACKORDER_HEADERS);
    var boColsToEnsure = [];
    if (record.customerBranch) boColsToEnsure.push('customerBranch');
    if (hasImagesInBody && Array.isArray(body.images) && body.images.length > 0) boColsToEnsure.push('images');
    if (record.ownerUsername || body.ownerUsername !== undefined) boColsToEnsure.push('ownerUsername');
    if (boColsToEnsure.length > 0) {
      ensureMissingHeaderColumns_(sheet, BACKORDER_ORDER_, BACKORDER_ALIASES_, BACKORDER_HEADERS, boColsToEnsure);
    }
    if (existingIdx !== -1) {
      var existingRowNum = Number(backorders[existingIdx]._rowNum);
      if (!isNaN(existingRowNum) && existingRowNum >= 2 && existingRowNum <= sheet.getLastRow()) {
        var lastCol = Math.max(sheet.getLastColumn(), 1);
        var existingCells = sheet.getRange(existingRowNum, 1, 1, lastCol).getDisplayValues()[0];
        var alignedCells = buildAlignedBackorderRow_(sheet, record, existingCells);
        sheet.getRange(existingRowNum, 1, 1, alignedCells.length).setValues([alignedCells]);
        record._rowNum = existingRowNum;
        backorders[existingIdx] = record;
      } else {
        backorders[existingIdx] = record;
        writeSheetMatrix_(sheet, [BACKORDER_HEADERS].concat(backorders.slice().reverse().map(backorderToDefaultRow_)));
      }
    } else {
      var alignedNew = buildAlignedBackorderRow_(sheet, record);
      sheet.appendRow(alignedNew);
      record._rowNum = sheet.getLastRow();
      var boLastCol = Math.max(sheet.getLastColumn(), 1);
      var boHdr = getCachedHeaderRow_(ss.getId(), tabName) || sheet.getRange(1, 1, 1, boLastCol).getDisplayValues()[0];
      var boMap = resolveHeaderColumnMap_(boHdr, BACKORDER_ALIASES_, BACKORDER_ORDER_);
      if (boMap.isHeader && boMap.indices.id < 0) {
        record.id = 'BO-ROW-' + record._rowNum;
      }
      backorders.unshift(record);
    }

    var boHash = computeBackordersHash_(backorders);
    setCachedEntity_(ss.getId(), 'backorders', tabName, backorders, boHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.backorders = backorders;
      REQ_MEMO_.backordersHash = boHash;
    }

    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'บันทึกรายการค้างส่ง ' + record.customerName,
      'backorder',
      existingIdx !== -1 ? 'updated' : 'created',
      existingIdx !== -1 ? 'แก้ไขรายการค้างส่ง' : 'บันทึกรายการค้างส่งใหม่',
      actor.username + ': ' + record.customerName + (record.poNumber ? ' (PO: ' + record.poNumber + ')' : ''),
      actor.username,
      record.id,
      record.ownerUsername || ''
    );

    var response = {
      success: true,
      status: 200,
      backorder: record,
      driveSync: {
        uploaded: imageSync.uploaded,
        trashed: imageSync.trashed
      },
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { backorders: boHash }
    };
    if (!body.compactResponse) {
      response.backorders = backorders;
    }
    return response;
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteBackorder_(ss, mapping, actor, clientId, backorderId) {
  if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
    return errRes_(403, 'เฉพาะ Super Admin และ Admin เท่านั้นที่ลบรายการค้างส่งได้');
  }
  var tabName = mapping.backorders || DEFAULT_MAPPING.backorders;
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var backorders = readBackorders_(ss, tabName);
    var allCustomers = readCustomers_(ss, mapping.customers);
    var remaining = [];
    var removed = null;
    for (var i = 0; i < backorders.length; i++) {
      if (backorders[i].id === backorderId) {
        removed = backorders[i];
      } else {
        remaining.push(backorders[i]);
      }
    }
    if (!removed) return errRes_(404, 'ไม่พบรายการค้างส่ง');

    // Automatically move all attached Google Drive images for this backorder to Trash
    var trashedDriveFiles = 0;
    var removedImages = Array.isArray(removed.images) ? removed.images : [];
    for (var imgIdx = 0; imgIdx < removedImages.length; imgIdx++) {
      if (trashDriveFileByUrl_(removedImages[imgIdx])) {
        trashedDriveFiles += 1;
      }
    }

    var sheet = ensureSheetWithHeaders_(ss, tabName, BACKORDER_HEADERS);
    var rowNum = Number(removed._rowNum);
    if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow() && typeof sheet.deleteRow === 'function') {
      sheet.deleteRow(rowNum);
      for (var bIdx = 0; bIdx < remaining.length; bIdx++) {
        var br = Number(remaining[bIdx]._rowNum);
        if (!isNaN(br) && br > rowNum) {
          remaining[bIdx] = Object.assign({}, remaining[bIdx], { _rowNum: br - 1 });
        }
      }
    } else {
      writeSheetMatrix_(sheet, [BACKORDER_HEADERS].concat(remaining.slice().reverse().map(backorderToDefaultRow_)));
      for (var brIdx = 0; brIdx < remaining.length; brIdx++) {
        remaining[brIdx] = Object.assign({}, remaining[brIdx], { _rowNum: remaining.length + 1 - brIdx });
      }
    }
    var boHash = computeBackordersHash_(remaining);
    setCachedEntity_(ss.getId(), 'backorders', tabName, remaining, boHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.backorders = remaining;
      REQ_MEMO_.backordersHash = boHash;
    }
    var removedWithOwner = Object.assign({}, removed, {
      ownerUsername: resolveEffectiveBackorderOwnerGas_(removed, allCustomers)
    });
    var latestAuditLogs = appendAuditLog_(buildBackorderDeleteAuditGas_(removedWithOwner, actor));
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'ลบรายการค้างส่ง ' + removed.customerName,
      'backorder',
      'deleted',
      'ลบรายการค้างส่ง',
      actor.username + ': ' + removed.customerName,
      actor.username,
      backorderId,
      removedWithOwner.ownerUsername || ''
    );
    return {
      success: true,
      status: 200,
      backorders: remaining,
      trashedDriveFiles: trashedDriveFiles,
      notifications: meta.notifications,
      auditLogs: latestAuditLogs,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { backorders: boHash, auditLogs: computeAuditLogsHash_(latestAuditLogs) }
    };
  } finally {
    lock.releaseLock();
  }
}

function buildAlignedUserRow_(sheet, u, existingRowCells) {
  var defaultCells = [u.username, u.password || '', u.role, u.name, u.status, u.phone || ''];
  return buildAlignedRowValues_(
    sheet,
    USER_ORDER_,
    USER_ALIASES_,
    USER_HEADERS,
    {
      username: u.username,
      password: u.password || '',
      role: u.role,
      name: u.name,
      status: u.status,
      phone: u.phone || ''
    },
    defaultCells,
    existingRowCells
  );
}

function handleSaveUser_(ss, mapping, actor, clientId, body) {
  if (actor.role !== 'Super Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์จัดการผู้ใช้งาน (เฉพาะ Super Admin เท่านั้น)');
  }
  var username = String(body.username || '').trim();
  if (!username) return errRes_(400, 'กรุณาระบุชื่อผู้ใช้งาน');

  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var users = readUsersRawForAuth_(ss, mapping.users).slice();

    var idx = -1;
    if (body.id) {
      for (var i = 0; i < users.length; i++) {
        if (users[i].id === body.id) {
          idx = i;
          break;
        }
      }
    }

    for (var j = 0; j < users.length; j++) {
      if (
        users[j].username.trim().toLowerCase() === username.toLowerCase() &&
        (!body.id || users[j].id !== body.id)
      ) {
        return errRes_(400, 'Username "' + username + '" มีอยู่ในระบบแล้ว');
      }
    }

    var password = String(body.password || '').trim();
    if (idx === -1 && !password) {
      return errRes_(400, 'กรุณากำหนดรหัสผ่านสำหรับผู้ใช้ใหม่');
    }
    if (password && !isPasswordHashGas_(password) && password.length < 8) {
      return errRes_(400, 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร');
    }

    var base = idx !== -1 ? users[idx] : null;
    var nextRole = normalizeRoleName_(body.role !== undefined ? body.role : (base ? base.role : 'Sale'));
    var nextStatus =
      String(body.status !== undefined ? body.status : (base ? base.status : 'Active')).toLowerCase() === 'inactive'
        ? 'Inactive'
        : 'Active';

    if (
      base &&
      base.role === 'Super Admin' &&
      base.status === 'Active' &&
      (nextRole !== 'Super Admin' || nextStatus !== 'Active')
    ) {
      var hasOtherActiveSuperAdmin = users.some(function (u, k) {
        return k !== idx && u.role === 'Super Admin' && u.status === 'Active';
      });
      if (!hasOtherActiveSuperAdmin) {
        return errRes_(400, 'ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี');
      }
    }

    var storedPassword = password
      ? (isPasswordHashGas_(password) ? password : hashPasswordGas_(password))
      : (base ? base.password : '');

    if (
      base &&
      (Boolean(password) ||
        nextRole !== base.role ||
        (nextStatus === 'Inactive' && base.status !== 'Inactive'))
    ) {
      bumpUserTokenVersionGas_(base.username);
      if (base.username.toLowerCase() !== username.toLowerCase()) {
        bumpUserTokenVersionGas_(username);
      }
    }

    var savedUser = {
      id: base ? base.id : 'user-row-' + (users.length + 2),
      username: username,
      password: storedPassword,
      role: nextRole,
      name: String(body.name || username).trim() || username,
      phone: String(body.phone !== undefined ? body.phone : (base ? base.phone || '' : '')).trim(),
      status: nextStatus,
      updatedAt: new Date().toISOString()
    };

    var sheet = ensureSheetWithHeaders_(ss, mapping.users, USER_HEADERS);
    ensureMissingHeaderColumns_(sheet, USER_ORDER_, USER_ALIASES_, USER_HEADERS, ['phone']);
    if (idx !== -1) {
      var rowNum = parseInt(base.id.replace('user-row-', ''), 10);
      if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow()) {
        var lastCol = Math.max(sheet.getLastColumn(), USER_HEADERS.length);
        var existingCells = sheet.getRange(rowNum, 1, 1, lastCol).getDisplayValues()[0];
        var alignedCells = buildAlignedUserRow_(sheet, savedUser, existingCells);
        sheet.getRange(rowNum, 1, 1, alignedCells.length).setValues([alignedCells]);
        users[idx] = savedUser;
      } else {
        users[idx] = savedUser;
        writeSheetMatrix_(
          sheet,
          [USER_HEADERS].concat(
            users.map(function (u) {
              return [u.username, u.password || '', u.role, u.name, u.status, u.phone || ''];
            })
          )
        );
      }
    } else {
      var newCells = buildAlignedUserRow_(sheet, savedUser);
      sheet.appendRow(newCells);
      savedUser.id = 'user-row-' + sheet.getLastRow();
      users.push(savedUser);
    }

    var safeUsers = users.map(stripPassword_);
    var userHash = computeUsersHash_(safeUsers);
    setCachedEntity_(ss.getId(), 'users', mapping.users, safeUsers, userHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.usersRaw = users;
      REQ_MEMO_.users = safeUsers;
      REQ_MEMO_.usersHash = userHash;
    }

    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'อัปเดตผู้ใช้ ' + savedUser.username,
      'user',
      idx !== -1 ? 'updated' : 'created',
      'อัปเดตบัญชีผู้ใช้',
      actor.username + ': ' + savedUser.username,
      actor.username,
      savedUser.id
    );
    return {
      success: true,
      status: 200,
      user: stripPassword_(savedUser),
      users: safeUsers,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { users: userHash }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteUser_(ss, mapping, actor, clientId, userId) {
  if (actor.role !== 'Super Admin') {
    return errRes_(403, 'ไม่มีสิทธิ์ลบบัญชีผู้ใช้งาน (เฉพาะ Super Admin เท่านั้น)');
  }
  var lock = acquireWriteLock_();
  if (!lock) return errRes_(429, 'ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  try {
    var users = readUsersRawForAuth_(ss, mapping.users);
    var targetIdx = -1;
    for (var i = 0; i < users.length; i++) {
      if (users[i].id === userId) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) {
      for (var uIdx = 0; uIdx < users.length; uIdx++) {
        if (users[uIdx].username === userId) {
          targetIdx = uIdx;
          break;
        }
      }
    }
    var target = targetIdx !== -1 ? users[targetIdx] : null;
    var remaining = [];
    for (var rIdx = 0; rIdx < users.length; rIdx++) {
      if (rIdx !== targetIdx) remaining.push(users[rIdx]);
    }
    if (!target) return errRes_(404, 'ไม่พบบัญชีผู้ใช้งาน');
    if (target.username.toLowerCase() === actor.username.toLowerCase()) {
      return errRes_(400, 'ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่ได้');
    }
    var hasSuperAdmin = remaining.some(function (u) {
      return u.role === 'Super Admin' && u.status === 'Active';
    });
    if (!hasSuperAdmin) {
      return errRes_(400, 'ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี');
    }
    bumpUserTokenVersionGas_(target.username);
    var sheet = ensureSheetWithHeaders_(ss, mapping.users, USER_HEADERS);
    var rowNum = parseInt(target.id.replace('user-row-', ''), 10);
    if (!isNaN(rowNum) && rowNum >= 2 && rowNum <= sheet.getLastRow() && typeof sheet.deleteRow === 'function') {
      sheet.deleteRow(rowNum);
      for (var k = 0; k < remaining.length; k++) {
        var r = parseInt(String(remaining[k].id || '').replace('user-row-', ''), 10);
        if (!isNaN(r) && r > rowNum) {
          remaining[k] = Object.assign({}, remaining[k], { id: 'user-row-' + (r - 1) });
        }
      }
    } else {
      writeSheetMatrix_(
        sheet,
        [USER_HEADERS].concat(
          remaining.map(function (u) {
            return [u.username, u.password || '', u.role, u.name, u.status, u.phone || ''];
          })
        )
      );
      remaining = remaining.map(function (u, idx) {
        return Object.assign({}, u, { id: 'user-row-' + (idx + 2) });
      });
    }
    var safeRemaining = remaining.map(stripPassword_);
    var userHash = computeUsersHash_(safeRemaining);
    setCachedEntity_(ss.getId(), 'users', mapping.users, safeRemaining, userHash);
    if (REQ_MEMO_) {
      REQ_MEMO_.usersRaw = remaining;
      REQ_MEMO_.users = safeRemaining;
      REQ_MEMO_.usersHash = userHash;
    }
    var meta = saveMetaBatch_(
      ss,
      mapping,
      'app-to-sheets',
      'ลบผู้ใช้ ' + target.username,
      'user',
      'deleted',
      'ลบบัญชีผู้ใช้',
      actor.username + ': ' + target.username,
      actor.username,
      userId
    );
    return {
      success: true,
      status: 200,
      users: safeRemaining,
      notifications: meta.notifications,
      sheetsConfig: meta.sheetsConfig,
      onlineUsers: touchPresence_(actor, clientId),
      hashes: { users: userHash }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleInspectSheet_(body) {
  var sheetId = extractSpreadsheetId_(body.spreadsheetInput);
  if (!sheetId) return errRes_(400, 'ลิงก์หรือ Spreadsheet ID ไม่ถูกต้อง');
  var targetSs = SpreadsheetApp.openById(sheetId);
  var available = getAvailableTabNames_(targetSs);
  return {
    success: true,
    status: 200,
    spreadsheetId: targetSs.getId(),
    spreadsheetTitle: targetSs.getName(),
    spreadsheetUrl: targetSs.getUrl(),
    availableTabs: available,
    suggestedMapping: resolveTabMapping_(available)
  };
}

function handleCreateSpreadsheet_(currentSs, currentMapping, actor, body) {
  var title = String(body.title || 'SSK Price List & Quotation Database').trim();
  var newSs = SpreadsheetApp.create(title);
  var products = readProducts_(currentSs, currentMapping.products);
  var customers = readCustomers_(currentSs, currentMapping.customers);
  var quotations = readQuotations_(currentSs, currentMapping.quotations);
  var backorders = readBackorders_(currentSs, currentMapping.backorders || DEFAULT_MAPPING.backorders);
  var users = actor.role === 'Super Admin' ? readUsersRawForAuth_(currentSs, currentMapping.users) : [];

  var defaultSheet = newSs.getSheets()[0];
  defaultSheet.setName(DEFAULT_MAPPING.products);
  writeSheetMatrix_(defaultSheet, [PRODUCT_HEADERS].concat(products.map(productToRowCells_)));

  var qSheet = newSs.insertSheet(DEFAULT_MAPPING.quotations);
  writeSheetMatrix_(qSheet, [QUOTATION_HEADERS].concat(quotations.slice().reverse().map(quotationToDefaultRow_)));

  var cSheet = newSs.insertSheet(DEFAULT_MAPPING.customers);
  writeSheetMatrix_(
    cSheet,
    [CUSTOMER_HEADERS].concat(
      customers.map(function (c) {
        return [c.code, c.name, c.address, c.taxId, c.phone, c.shipping, c.paymentTerm, c.branch || '', c.ownerUsername || ''];
      })
    )
  );

  var bSheet = newSs.insertSheet(DEFAULT_MAPPING.backorders);
  writeSheetMatrix_(
    bSheet,
    [BACKORDER_HEADERS].concat(backorders.slice().reverse().map(backorderToDefaultRow_))
  );

  var uSheet = newSs.insertSheet(DEFAULT_MAPPING.users);
  if (actor.role === 'Super Admin') {
    writeSheetMatrix_(
      uSheet,
      [USER_HEADERS].concat(
        users.map(function (u) {
          return [u.username, u.password || '', u.role, u.name, u.status, u.phone || ''];
        })
      )
    );
  } else {
    uSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
  }

  PropertiesService.getScriptProperties().setProperty(PROP_SPREADSHEET_ID, newSs.getId());
  if (REQ_MEMO_) {
    REQ_MEMO_.ss = newSs;
    REQ_MEMO_.mapping = DEFAULT_MAPPING;
    REQ_MEMO_.mappingSsId = newSs.getId();
  }
  invalidateAllCaches_(newSs, DEFAULT_MAPPING);
  var cfg = updateSheetsMeta_(newSs, DEFAULT_MAPPING, 'init', 'สร้างและเชื่อมต่อไฟล์ Google Sheets ใหม่สำเร็จ');
  return { success: true, status: 200, sheetsConfig: cfg };
}

function handleConnectSpreadsheet_(actor, body) {
  var sheetId = extractSpreadsheetId_(body.spreadsheetInput);
  if (!sheetId) return errRes_(400, 'ลิงก์หรือ Spreadsheet ID ไม่ถูกต้อง');
  var targetSs = SpreadsheetApp.openById(sheetId);
  var available = getAvailableTabNames_(targetSs, true);
  var mapping = resolveTabMapping_(available, body.tabMapping || {});

  ensureSheetWithHeaders_(targetSs, mapping.products, PRODUCT_HEADERS);
  ensureSheetWithHeaders_(targetSs, mapping.quotations, QUOTATION_HEADERS);
  ensureSheetWithHeaders_(targetSs, mapping.customers, CUSTOMER_HEADERS);
  ensureSheetWithHeaders_(targetSs, mapping.backorders, BACKORDER_HEADERS);
  seedUsersIfEmpty_(targetSs, mapping.users);

  PropertiesService.getScriptProperties().setProperty(PROP_SPREADSHEET_ID, targetSs.getId());
  if (REQ_MEMO_) {
    REQ_MEMO_.ss = targetSs;
    REQ_MEMO_.mapping = mapping;
    REQ_MEMO_.mappingSsId = targetSs.getId();
  }
  invalidateAllCaches_(targetSs, mapping);
  var cfg = updateSheetsMeta_(
    targetSs,
    mapping,
    body.initialDirection === 'push' ? 'app-to-sheets' : 'sheets-to-app',
    actor.username + ' เชื่อมต่อไฟล์ Google Sheet เรียบร้อยแล้ว'
  );
  return { success: true, status: 200, sheetsConfig: cfg };
}

function handleUpdateSheetsSettings_(ss, mapping, body) {
  var nextMapping = body.tabMapping
    ? {
        products: body.tabMapping.products || mapping.products,
        quotations: body.tabMapping.quotations || mapping.quotations,
        customers: body.tabMapping.customers || mapping.customers,
        backorders: body.tabMapping.backorders || mapping.backorders || DEFAULT_MAPPING.backorders,
        categoryRules: body.tabMapping.categoryRules || mapping.categoryRules || DEFAULT_MAPPING.categoryRules,
        users: body.tabMapping.users || mapping.users
      }
    : mapping;
  var cfg = buildSheetsConfig_(ss, nextMapping);
  if (typeof body.autoSyncEnabled === 'boolean') {
    cfg.autoSyncEnabled = body.autoSyncEnabled;
  }
  PropertiesService.getScriptProperties().setProperty(PROP_SHEETS_CONFIG, JSON.stringify(cfg));
  if (REQ_MEMO_) REQ_MEMO_.savedConfig = cfg;
  return { success: true, status: 200, sheetsConfig: cfg };
}

function filterAllowedTargets_(targets, role) {
  var normRole = normalizeRoleName_(role);
  var allowed = {
    'Super Admin': ['products', 'customers', 'quotations', 'backorders', 'categoryRules', 'users'],
    Admin: ['products', 'customers', 'quotations', 'backorders', 'categoryRules'],
    Sale: ['customers', 'quotations', 'categoryRules']
  };
  var list = allowed[normRole] || [];
  var out = [];
  for (var i = 0; i < targets.length; i++) {
    if (list.indexOf(targets[i]) !== -1 && out.indexOf(targets[i]) === -1) {
      out.push(targets[i]);
    }
  }
  return out;
}

/* ==================== Supabase Realtime & Delta Sync ==================== */

function getSupabaseServerConfig_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var url = String(props.getProperty(PROP_SUPABASE_URL) || DEFAULT_SUPABASE_URL || '').trim();
    var serviceKey = String(props.getProperty(PROP_SUPABASE_SERVICE_ROLE_KEY) || '').trim();
    if (!url || !serviceKey || url.indexOf('https://') !== 0) {
      return null;
    }
    return {
      url: url.replace(/\/+$/, ''),
      serviceKey: serviceKey
    };
  } catch (err) {
    return null;
  }
}

function configureSupabaseRealtime() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var currentUrl = props.getProperty(PROP_SUPABASE_URL) || DEFAULT_SUPABASE_URL;

  var urlPrompt = ui.prompt(
    'ตั้งค่า Supabase URL',
    'กรอก Project URL (ปัจจุบัน: ' + currentUrl + ')',
    ui.ButtonSet.OK_CANCEL
  );
  if (urlPrompt.getSelectedButton() !== ui.Button.OK) return;
  var nextUrl = String(urlPrompt.getResponseText() || currentUrl).trim().replace(/\/+$/, '');
  if (!nextUrl || nextUrl.indexOf('https://') !== 0) {
    ui.alert('Supabase URL ต้องขึ้นต้นด้วย https://');
    return;
  }

  var keyPrompt = ui.prompt(
    'ตั้งค่า Supabase Service Role Key',
    'วาง service_role key จาก Supabase Dashboard > Project Settings > API (จะเก็บไว้อย่างปลอดภัยใน Script Properties)',
    ui.ButtonSet.OK_CANCEL
  );
  if (keyPrompt.getSelectedButton() !== ui.Button.OK) return;
  var nextKey = String(keyPrompt.getResponseText() || '').trim();
  if (!nextKey || nextKey.length < 20) {
    ui.alert('Service Role Key ไม่ถูกต้อง');
    return;
  }

  props.setProperty(PROP_SUPABASE_URL, nextUrl);
  props.setProperty(PROP_SUPABASE_SERVICE_ROLE_KEY, nextKey);
  ui.alert('บันทึกการตั้งค่า Supabase Realtime เรียบร้อยแล้ว');
}

function supabaseRestRequest_(method, path, bodyObj, extraHeaders) {
  var cfg = getSupabaseServerConfig_();
  if (!cfg) return null;

  var headers = {
    apikey: cfg.serviceKey,
    Authorization: 'Bearer ' + cfg.serviceKey,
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

  var response = UrlFetchApp.fetch(cfg.url + path, options);
  var status = response.getResponseCode();
  var text = response.getContentText();
  if (status < 200 || status >= 300) {
    throw new Error('Supabase HTTP ' + status + ': ' + text);
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    return text;
  }
}

function normalizePushServerOrigin_(rawUrl) {
  var cleaned = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned || cleaned.indexOf('https://') !== 0) {
    return '';
  }
  var match = cleaned.match(/^(https:\/\/[^\/?#]+)/i);
  var origin = match ? match[1].replace(/\/+$/, '') : '';
  var lower = origin.toLowerCase();
  if (
    !origin ||
    lower.indexOf('script.google.com') !== -1 ||
    lower.indexOf('googleusercontent.com') !== -1 ||
    lower.indexOf('supabase.co') !== -1 ||
    lower.indexOf('supabase.in') !== -1
  ) {
    return '';
  }
  return origin;
}

function getPushRelayConfig_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var url = normalizePushServerOrigin_(props.getProperty(PROP_PUSH_SERVER_URL));
    var secret = String(props.getProperty(PROP_GAS_PUSH_SECRET) || '').trim();
    if (!url || !secret) {
      return null;
    }
    return {
      url: url,
      secret: secret
    };
  } catch (err) {
    return null;
  }
}

function configurePushRelay() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var currentUrl = props.getProperty(PROP_PUSH_SERVER_URL) || '';
  var currentSecret = String(props.getProperty(PROP_GAS_PUSH_SECRET) || '').trim();

  var urlPrompt = ui.prompt(
    'ตั้งค่า URL เซิร์ฟเวอร์แอป (Web Push Relay)',
    'กรอก URL ของ Node Server (server.ts) ที่ขึ้นต้นด้วย https:// (เช่น https://your-app.onrender.com — ไม่ใช่ลิงก์ Google Apps Script /exec)' +
      (currentUrl ? '\nปัจจุบัน: ' + currentUrl : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (urlPrompt.getSelectedButton() !== ui.Button.OK) return;
  var rawUrlInput = String(urlPrompt.getResponseText() || currentUrl).trim();
  if (rawUrlInput.toLowerCase().indexOf('script.google.com') !== -1) {
    ui.alert('ไม่สามารถใช้ลิงก์ Google Apps Script (/exec) เป็น Web Push Relay ได้ กรุณาใส่ URL ของ Node Server (เช่น Render / Cloud Run)');
    return;
  }
  var nextUrl = normalizePushServerOrigin_(rawUrlInput);
  if (!nextUrl) {
    ui.alert('URL เซิร์ฟเวอร์แจ้งเตือนต้องเป็นเซิร์ฟเวอร์ Node ที่ขึ้นต้นด้วย https:// (ห้ามใส่ URL ของ Supabase หรือ script.google.com)');
    return;
  }

  var secretPrompt = ui.prompt(
    'ตั้งค่ารหัสลับ GAS_PUSH_SECRET',
    'กรอกค่า GAS_PUSH_SECRET ให้ตรงกับที่ตั้งไว้บนเซิร์ฟเวอร์แอป' +
      (currentSecret ? ' (เว้นว่างเพื่อใช้ค่าเดิม)' : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (secretPrompt.getSelectedButton() !== ui.Button.OK) return;
  var nextSecret = String(secretPrompt.getResponseText() || currentSecret).trim();
  if (!nextSecret || nextSecret.length < 8) {
    ui.alert('รหัสลับต้องมีความยาวอย่างน้อย 8 ตัวอักษร');
    return;
  }

  props.setProperty(PROP_PUSH_SERVER_URL, nextUrl);
  props.setProperty(PROP_GAS_PUSH_SECRET, nextSecret);

  try {
    var verifyRes = UrlFetchApp.fetch(nextUrl + '/api/push/gas-event?verify=1', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-gas-webhook-secret': nextSecret
      },
      payload: JSON.stringify({ verify: true }),
      muteHttpExceptions: true
    });
    var code = verifyRes.getResponseCode();
    var bodyText = String(verifyRes.getContentText() || '').trim();
    if (code >= 200 && code < 300 && bodyText.indexOf('"verified":true') !== -1) {
      var parsed = {};
      try { parsed = JSON.parse(bodyText); } catch (e) {}
      var subCount = typeof parsed.totalSubscriptions === 'number' ? parsed.totalSubscriptions : 0;
      ui.alert(
        'บันทึกและทดสอบเชื่อมต่อ Web Push Relay สำเร็จ!\n' +
        'URL: ' + nextUrl + '\n' +
        'อุปกรณ์ที่ลงทะเบียนรับแจ้งเตือนบนเซิร์ฟเวอร์ขณะนี้: ' + subCount + ' เครื่อง\n' +
        '(อย่าลืมกด "ติดตั้ง Trigger อัตโนมัติ" ในเมนู SSK ระบบซิงค์ หากยังไม่เคยติดตั้ง)'
      );
      return;
    }
    if (code === 401) {
      ui.alert('บันทึกการตั้งค่าแล้ว แต่ GAS_PUSH_SECRET ไม่ตรงกับเซิร์ฟเวอร์ (HTTP 401) กรุณาตรวจสอบค่า GAS_PUSH_SECRET บนเซิร์ฟเวอร์ให้ตรงกัน');
      return;
    }
    ui.alert(
      'บันทึกการตั้งค่าแล้ว แต่เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ' + code + ')\n' +
      'กรุณาตรวจสอบว่า URL ' + nextUrl + ' เป็น Node Server ที่เปิดใช้งานสาธารณะ (ไม่ติดหน้าล็อกอิน Google หรือเป็นเว็บ Static)'
    );
  } catch (err) {
    ui.alert(
      'บันทึกการตั้งค่าแล้ว แต่ไม่สามารถเชื่อมต่อไปยัง ' + nextUrl + ' ได้ (' +
      (err && err.message ? err.message : String(err)) + ')'
    );
  }
}

function relayGasPushNotification_(item) {
  var cfg = getPushRelayConfig_();
  if (!cfg || !item) return;
  try {
    UrlFetchApp.fetch(cfg.url + '/api/push/gas-event', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-gas-webhook-secret': cfg.secret
      },
      payload: JSON.stringify({
        notification: {
          id: item.id,
          category: item.category || 'product',
          action: item.action || 'updated',
          title: item.title || 'อัปเดตสินค้าใน Google Sheets',
          message: item.message || '',
          actor: item.actor || 'Google Sheets',
          targetId: item.targetId || '',
          createdAt: item.createdAt || new Date().toISOString()
        }
      }),
      muteHttpExceptions: true
    });
  } catch (err) {
    // Non-blocking: ignore relay errors so sheet edits stay fast
  }
}

function buildSupabaseBroadcastRequest_(title, body, productId, actionType, sender, category, targetId, customId, customTimestamp) {
  var cfg = getSupabaseServerConfig_();
  if (!cfg) return null;
  var alertId = customId || ('gas-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000));
  var ts = customTimestamp || new Date().toISOString();
  return {
    url: cfg.url + '/realtime/v1/api/broadcast',
    method: 'post',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: 'Bearer ' + cfg.serviceKey,
      'Content-Type': 'application/json'
    },
    payload: JSON.stringify({
      messages: [
        {
          topic: 'realtime:live-alerts',
          event: 'product-alert',
          payload: {
            id: alertId,
            category: category || 'product',
            targetId: targetId || productId || '',
            actionType: actionType || 'update',
            title: title || 'อัปเดตรายการสินค้า',
            body: body || '',
            productId: productId || '',
            sender: sender || 'Google Sheets',
            timestamp: ts
          }
        }
      ]
    }),
    muteHttpExceptions: true
  };
}

function buildPushRelayRequest_(item) {
  var cfg = getPushRelayConfig_();
  if (!cfg || !item) return null;
  return {
    url: cfg.url + '/api/push/gas-event',
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-gas-webhook-secret': cfg.secret
    },
    payload: JSON.stringify({
      notification: {
        id: item.id,
        category: item.category || 'product',
        action: item.action || 'updated',
        title: item.title || 'อัปเดตสินค้าใน Google Sheets',
        message: item.message || '',
        actor: item.actor || 'Google Sheets',
        targetId: item.targetId || '',
        createdAt: item.createdAt || new Date().toISOString()
      }
    }),
    muteHttpExceptions: true
  };
}

function executeParallelGasRequests_(requests) {
  var valid = [];
  if (!Array.isArray(requests)) return;
  for (var i = 0; i < requests.length; i++) {
    if (requests[i] && requests[i].url) valid.push(requests[i]);
  }
  if (valid.length === 0) return;
  try {
    if (valid.length > 1 && typeof UrlFetchApp !== 'undefined' && typeof UrlFetchApp.fetchAll === 'function') {
      UrlFetchApp.fetchAll(valid);
      return;
    }
    for (var j = 0; j < valid.length; j++) {
      var req = valid[j];
      UrlFetchApp.fetch(req.url, {
        method: req.method || 'post',
        contentType: req.contentType,
        headers: req.headers,
        payload: req.payload,
        muteHttpExceptions: true
      });
    }
  } catch (err) {
    // Non-blocking: never stall Sheet writes or API responses
  }
}

function dispatchGasRealtimeAndPush_(item, options) {
  if (!item) return;
  var opts = options || {};
  var requests = [];
  if (Array.isArray(opts.extraRequests)) {
    for (var i = 0; i < opts.extraRequests.length; i++) {
      if (opts.extraRequests[i]) requests.push(opts.extraRequests[i]);
    }
  }
  if (!opts.skipBroadcast) {
    var rawAlertId = String(item.id || '').trim();
    var broadcastId =
      rawAlertId && (rawAlertId.indexOf('gas-') === 0 || rawAlertId.indexOf('ssk-') === 0)
        ? rawAlertId
        : ('gas-' + (rawAlertId || (new Date().getTime() + '-' + Math.floor(Math.random() * 10000))));
    var bReq = buildSupabaseBroadcastRequest_(
      item.title,
      item.message,
      item.targetId || '',
      item.action === 'deleted' ? 'delete' : item.action === 'created' ? 'create' : 'update',
      item.actor,
      item.category,
      item.targetId || '',
      broadcastId,
      item.createdAt
    );
    if (bReq) requests.push(bReq);
  }
  if (!opts.skipPushRelay) {
    var pReq = buildPushRelayRequest_(item);
    if (pReq) requests.push(pReq);
  }
  executeParallelGasRequests_(requests);
}

function sendSupabaseRealtimeBroadcast_(title, body, productId, actionType, sender, category, targetId, customId, customTimestamp) {
  var req = buildSupabaseBroadcastRequest_(title, body, productId, actionType, sender, category, targetId, customId, customTimestamp);
  if (req) executeParallelGasRequests_([req]);
}

function syncProductRecordToSupabaseFast_(product, updatedBy) {
  var cfg = getSupabaseServerConfig_();
  if (!cfg || !product) return;
  var code = String(product.code || '').trim();
  var name = String(product.name || '').trim();
  var id = code && code !== '-' ? code : String(product.id || name).trim();
  if (!id) return;
  var row = {
    id: id,
    code: code,
    name: name || code,
    pkg: String(product.pkg || '-').trim() || '-',
    unit: String(product.unit || 'ชิ้น').trim() || 'ชิ้น',
    price: isFinite(Number(product.price)) ? Number(product.price) : 0,
    discount: formatSupabasePercent_(product.discount, '0%'),
    cash_percent: formatSupabasePercent_(product.cashPercent, '3%'),
    note: String(product.note || '-').trim() || '-',
    category: String(product.category || 'อื่นๆ').trim() || 'อื่นๆ',
    updated_by: String(updatedBy || 'Web App').trim() || 'Web App',
    updated_at: product.updatedAt || new Date().toISOString()
  };
  executeParallelGasRequests_([{
    url: cfg.url + '/rest/v1/products?on_conflict=id',
    method: 'post',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: 'Bearer ' + cfg.serviceKey,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    payload: JSON.stringify([row]),
    muteHttpExceptions: true
  }]);
}

function deleteProductFromSupabaseFast_(idOrCode) {
  var cfg = getSupabaseServerConfig_();
  var cleanId = String(idOrCode || '').trim();
  if (!cfg || !cleanId) return;
  executeParallelGasRequests_([{
    url: cfg.url + '/rest/v1/products?id=eq.' + encodeURIComponent(cleanId),
    method: 'delete',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: 'Bearer ' + cfg.serviceKey,
      'Content-Type': 'application/json'
    },
    muteHttpExceptions: true
  }]);
}

function notifyDirectSheetTabEdit_(category, title, sheet, range) {
  var cfg = getSupabaseServerConfig_();
  var pushCfg = getPushRelayConfig_();
  if (!cfg && !pushCfg) return;
  var startRow = Math.max(2, range.getRow());
  var preview = '';
  try {
    var rowVals = sheet.getRange(startRow, 1, 1, Math.min(3, Math.max(1, sheet.getLastColumn()))).getDisplayValues()[0];
    var parts = [];
    for (var i = 0; i < rowVals.length; i++) {
      var v = String(rowVals[i] || '').trim();
      if (v) parts.push(v);
    }
    preview = parts.slice(0, 2).join(' - ');
  } catch (err) {
    preview = '';
  }
  var numRows = range.getNumRows();
  var extra = numRows > 1 ? ' (และอีก ' + (numRows - 1) + ' แถว)' : '';
  var message = (preview || ('แถว ' + startRow)) + extra;
  var alertId = 'gas-' + category + '-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000);
  var ts = new Date().toISOString();
  addNotification_(category, 'updated', title, message, 'Google Sheets', preview || '', {
    id: alertId,
    createdAt: ts
  });
}

function formatSupabasePercent_(val, fallback) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') {
    var pct = val > 0 && val <= 1 ? Math.round(val * 10000) / 100 : val;
    return pct + '%';
  }
  return String(val).trim() || fallback;
}

function sheetRowToSupabaseProduct_(row) {
  var code = String(row[0] !== undefined && row[0] !== null ? row[0] : '').trim();
  var name = String(row[1] !== undefined && row[1] !== null ? row[1] : '').trim();
  if (!code && !name) return null;

  var id = code || name;
  var rawPrice = String(row[4] !== undefined && row[4] !== null ? row[4] : '0').replace(/,/g, '').trim();
  var parsedPrice = Number(rawPrice);
  if (!isFinite(parsedPrice)) parsedPrice = 0;

  return {
    id: id,
    code: code,
    name: name || code,
    pkg: String(row[2] || '-').trim() || '-',
    unit: String(row[3] || 'ชิ้น').trim() || 'ชิ้น',
    price: parsedPrice,
    discount: formatSupabasePercent_(row[5], '0%'),
    cash_percent: formatSupabasePercent_(row[6], '3%'),
    note: String(row[7] || '-').trim() || '-',
    category: String(row[8] || 'อื่นๆ').trim() || 'อื่นๆ',
    updated_by: 'Google Sheets',
    updated_at: new Date().toISOString()
  };
}

function formatGasPrice_(val) {
  var num = Number(val);
  if (!isFinite(num)) return '0.00';
  var parts = num.toFixed(2).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

function fetchExistingSupabaseProductsMap_(records) {
  if (!getSupabaseServerConfig_()) return null;
  if (!records || records.length === 0 || records.length > 50) return null;
  var map = {};
  try {
    var encodedIds = [];
    for (var i = 0; i < records.length; i++) {
      var id = String(records[i].id || '').trim();
      if (!id) continue;
      encodedIds.push('"' + id.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');
    }
    if (encodedIds.length === 0) return null;
    var filter = encodeURIComponent('(' + encodedIds.join(',') + ')');
    var rows = supabaseRestRequest_(
      'GET',
      '/rest/v1/products?id=in.' + filter + '&select=id,code,name,price',
      null
    );
    if (!Array.isArray(rows)) return null;
    for (var j = 0; j < rows.length; j++) {
      var row = rows[j];
      if (row && row.id) {
        map[String(row.id)] = row;
      }
    }
    return map;
  } catch (err) {
    // Non-blocking: fall back to generic update notification if pre-read fails
    return null;
  }
}

function summarizeGasEditedProducts_(records, existingById, e) {
  var first = records[0];
  var createdCount = 0;
  var priceChangedCount = 0;
  var sampleOldPrice = null;
  var sampleNewPrice = null;
  var lookupOk = existingById !== null && existingById !== undefined;

  if (lookupOk && records.length <= 50) {
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      var existing = existingById[rec.id];
      if (!existing) {
        createdCount++;
      } else if (
        existing.price !== undefined &&
        existing.price !== null &&
        isFinite(Number(existing.price)) &&
        Math.abs(Number(existing.price) - rec.price) > 0.0001
      ) {
        priceChangedCount++;
        if (sampleOldPrice === null) {
          sampleOldPrice = Number(existing.price);
          sampleNewPrice = rec.price;
        }
      }
    }
  }

  if (
    priceChangedCount === 0 &&
    records.length === 1 &&
    e &&
    e.range &&
    e.range.getNumRows() === 1 &&
    e.range.getNumColumns() === 1 &&
    e.range.getColumn() === 5
  ) {
    var oldRaw = e.oldValue !== undefined && e.oldValue !== null ? String(e.oldValue).replace(/,/g, '').trim() : '';
    var newRaw = e.value !== undefined && e.value !== null ? String(e.value).replace(/,/g, '').trim() : '';
    var oldNum = oldRaw === '' ? NaN : Number(oldRaw);
    var newNum = newRaw === '' ? NaN : Number(newRaw);
    if (isFinite(oldNum) && isFinite(newNum) && Math.abs(oldNum - newNum) > 0.0001) {
      createdCount = 0;
      priceChangedCount = 1;
      sampleOldPrice = oldNum;
      sampleNewPrice = newNum;
    }
  }

  var displayName = String(first.name || first.code || first.id || '').trim();
  var extra = records.length > 1 ? ' (และอีก ' + (records.length - 1) + ' รายการ)' : '';

  if (createdCount > 0 && createdCount === records.length) {
    return {
      action: 'created',
      title: 'เพิ่มสินค้าใหม่จาก Google Sheets',
      message: displayName + ' (ราคา ' + formatGasPrice_(first.price) + ' บาท)' + extra,
      targetId: first.id
    };
  }
  if (priceChangedCount > 0) {
    var targetName = displayName;
    var finalNewPrice = sampleNewPrice !== null ? sampleNewPrice : first.price;
    if (sampleOldPrice !== null && sampleNewPrice !== null) {
      for (var pIdx = 0; pIdx < records.length; pIdx++) {
        var rItem = records[pIdx];
        var exItem = existingById ? existingById[rItem.id] : null;
        if (
          exItem &&
          Math.abs(Number(exItem.price) - sampleOldPrice) < 0.0001 &&
          Math.abs(rItem.price - sampleNewPrice) < 0.0001
        ) {
          targetName = String(rItem.name || rItem.code || rItem.id || displayName).trim();
          break;
        }
      }
    }
    var priceDetail =
      sampleOldPrice !== null
        ? ' · ราคาใหม่ ' + formatGasPrice_(finalNewPrice) + ' บาท (เดิม ' + formatGasPrice_(sampleOldPrice) + ' บาท)'
        : ' · ราคาใหม่ ' + formatGasPrice_(finalNewPrice) + ' บาท';
    return {
      action: 'updated',
      title: 'แก้ไขราคาสินค้าใน Google Sheets',
      message: targetName + priceDetail + extra,
      targetId: first.id
    };
  }
  if (createdCount > 0) {
    return {
      action: 'created',
      title: 'เพิ่มสินค้าใหม่จาก Google Sheets',
      message: displayName + ' (ราคา ' + formatGasPrice_(first.price) + ' บาท)' + extra,
      targetId: first.id
    };
  }
  return {
    action: 'updated',
    title: 'อัปเดตสินค้าใน Google Sheets',
    message: displayName + extra,
    targetId: first.id
  };
}

function syncEditedProductRangeToSupabase_(sheet, range, e) {
  var cfg = getSupabaseServerConfig_();
  var pushCfg = getPushRelayConfig_();
  if (!cfg && !pushCfg) return;
  var startRow = range.getRow();
  var numRows = range.getNumRows();
  var firstDataRow = Math.max(2, startRow);
  var lastDataRow = startRow + numRows - 1;
  if (lastDataRow < firstDataRow) return;

  var values = sheet.getRange(firstDataRow, 1, lastDataRow - firstDataRow + 1, 9).getValues();
  var records = [];
  for (var i = 0; i < values.length; i++) {
    var rec = sheetRowToSupabaseProduct_(values[i]);
    if (rec) records.push(rec);
  }
  if (records.length === 0) return;

  var isSingleCellEdit =
    records.length === 1 &&
    e &&
    e.range &&
    e.range.getNumRows() === 1 &&
    e.range.getNumColumns() === 1;
  // Skip slow pre-read GET on single-cell edits (zero extra round-trip -> sub-second sync)
  var existingById = !cfg || isSingleCellEdit ? null : fetchExistingSupabaseProductsMap_(records);
  var summary = summarizeGasEditedProducts_(records, existingById, e);
  var alertId = 'gas-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000);
  var ts = new Date().toISOString();
  var upsertRequest = cfg
    ? {
        url: cfg.url + '/rest/v1/products?on_conflict=id',
        method: 'post',
        headers: {
          apikey: cfg.serviceKey,
          Authorization: 'Bearer ' + cfg.serviceKey,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        payload: JSON.stringify(records),
        muteHttpExceptions: true
      }
    : null;

  addNotification_(
    'product',
    summary.action,
    summary.title,
    summary.message,
    'Google Sheets',
    summary.targetId,
    {
      id: alertId,
      createdAt: ts,
      extraRequests: upsertRequest ? [upsertRequest] : []
    }
  );
}

function syncDeletedProductRowsToSupabase_(ss, mapping) {
  var cfg = getSupabaseServerConfig_();
  var pushCfg = getPushRelayConfig_();
  if (!cfg && !pushCfg) return;
  var sheet = ss.getSheetByName(mapping.products);
  if (!sheet) return;
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  var idValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  var seen = {};
  var activeIds = [];
  for (var i = 0; i < idValues.length; i++) {
    var id = String(idValues[i][0] !== undefined && idValues[i][0] !== null ? idValues[i][0] : '').trim();
    if (id && !seen[id]) {
      seen[id] = true;
      activeIds.push(id);
    }
  }
  if (activeIds.length === 0) return;

  if (cfg) {
    supabaseRestRequest_(
      'POST',
      '/rest/v1/rpc/cleanup_deleted_products',
      { active_ids: activeIds }
    );
  }
  var alertId = 'gas-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000);
  var ts = new Date().toISOString();
  addNotification_(
    'product',
    'deleted',
    'ลบสินค้าใน Google Sheets',
    'ซิงก์รายการสินค้าที่คงเหลือ ' + activeIds.length + ' รายการ',
    'Google Sheets',
    '',
    { id: alertId, createdAt: ts }
  );
}

function onEditSyncSingleRow(e) {
  handleSheetEditTrigger_(e, true);
}

function syncDeletedRowsOnly(e) {
  handleSheetEditTrigger_(e || { changeType: 'REMOVE_ROW' }, true);
}

function keepSupabaseAlive() {
  if (!getSupabaseServerConfig_()) return null;
  return supabaseRestRequest_('GET', '/rest/v1/products?select=id&limit=1', null);
}

function syncAllProductsToSupabaseInBatches() {
  if (!getSupabaseServerConfig_()) {
    throw new Error('กรุณาตั้งค่า Supabase URL และ Service Role Key ผ่านเมนู "SSK ระบบซิงค์ > ตั้งค่า Supabase Realtime" ก่อน');
  }
  var ss = getTargetSpreadsheet_();
  var mapping = getResolvedMapping_(ss);
  var sheet = ss.getSheetByName(mapping.products);
  if (!sheet) throw new Error('ไม่พบชีต: ' + mapping.products);

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  var values = sheet.getRange(2, 1, lastRow - 1, 9).getValues();
  var allRecords = [];
  var activeIds = [];
  var seen = {};

  for (var i = 0; i < values.length; i++) {
    var rec = sheetRowToSupabaseProduct_(values[i]);
    if (rec && !seen[rec.id]) {
      seen[rec.id] = true;
      allRecords.push(rec);
      activeIds.push(rec.id);
    }
  }

  for (var offset = 0; offset < allRecords.length; offset += SUPABASE_BATCH_SIZE) {
    var chunk = allRecords.slice(offset, offset + SUPABASE_BATCH_SIZE);
    supabaseRestRequest_(
      'POST',
      '/rest/v1/products?on_conflict=id',
      chunk,
      { Prefer: 'resolution=merge-duplicates,return=minimal' }
    );
  }

  if (activeIds.length > 0) {
    supabaseRestRequest_(
      'POST',
      '/rest/v1/rpc/cleanup_deleted_products',
      { active_ids: activeIds }
    );
  }

  sendSupabaseRealtimeBroadcast_(
    'ซิงก์สินค้าทั้งหมดสำเร็จ',
    'อัปเดตสินค้าเข้า Supabase จำนวน ' + allRecords.length + ' รายการ',
    '',
    'sync',
    'Google Sheets'
  );
  return allRecords.length;
}

function verifyGasWebhookSecret_(provided, stored) {
  var p = String(provided || '').trim();
  var s = String(stored || '').trim();
  if (!p || !s) return false;
  if (p.length !== s.length) return false;
  var mismatch = 0;
  for (var i = 0; i < p.length; i++) {
    if (p.charCodeAt(i) !== s.charCodeAt(i)) {
      mismatch++;
    }
  }
  return mismatch === 0;
}

function handleSupabaseBackupAction_(payload) {
  var action = String(payload.action || '');
  if (action === 'ping') {
    return { success: true, ok: true, pong: new Date().toISOString() };
  }

  var providedWebhookSecret = String(payload.secret || '').trim();
  var providedMirrorSecret = String(payload.mirrorSecret || '').trim();
  var sessionToken = String(payload.sessionToken || '').trim();
  var isAuthorized = false;
  var storedPushSecret = PropertiesService.getScriptProperties().getProperty(PROP_GAS_PUSH_SECRET) || '';
  if (providedMirrorSecret) {
    isAuthorized = isValidGasMirrorSecret_(providedMirrorSecret);
  }
  if (!isAuthorized && providedWebhookSecret) {
    isAuthorized = verifyGasWebhookSecret_(providedWebhookSecret, storedPushSecret);
  }
  if (!isAuthorized && sessionToken) {
    var verified = verifyGasSessionToken_(sessionToken);
    if (verified.valid && (verified.role === 'Super Admin' || verified.role === 'Admin')) {
      isAuthorized = true;
    }
  }
  if (!isAuthorized) {
    return { success: false, ok: false, error: 'Unauthorized backup action request.' };
  }

  var lock = acquireWriteLock_();
  try {
    var ss = getTargetSpreadsheet_();
    var mapping = getResolvedMapping_(ss);
    var sheet = ss.getSheetByName(mapping.products);
    if (!sheet) {
      return { success: false, ok: false, error: 'ไม่พบชีต: ' + mapping.products };
    }

    if (action === 'upsertProduct' && payload.product) {
      var prod = payload.product;
      var id = String(prod.id || prod.code || '').trim();
      var code = String(prod.code || '').trim();
      var rowValues = [
        code,
        String(prod.name || '').trim(),
        String(prod.pkg || '-').trim() || '-',
        String(prod.unit || 'ชิ้น').trim() || 'ชิ้น',
        Number(prod.price || 0),
        String(prod.discount || '0%').trim() || '0%',
        String(prod.cash_percent || prod.cashPercent || '3%').trim() || '3%',
        String(prod.note || '-').trim() || '-',
        String(prod.category || 'อื่นๆ').trim() || 'อื่นๆ'
      ];
      var lastRow = sheet.getLastRow();
      var targetRow = -1;
      if (lastRow >= 2 && (code || id)) {
        var codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (var i = 0; i < codes.length; i++) {
          var cellId = String(codes[i][0] || '').trim();
          if (cellId && (cellId === code || cellId === id)) {
            targetRow = i + 2;
            break;
          }
        }
      }
      if (targetRow > 0) {
        sheet.getRange(targetRow, 1, 1, 9).setValues([rowValues]);
      } else {
        sheet.getRange(Math.max(2, lastRow + 1), 1, 1, 9).setValues([rowValues]);
      }
      invalidateProductsCache_(ss, mapping);
      return { success: true, ok: true, action: action, row: targetRow > 0 ? targetRow : Math.max(2, lastRow + 1) };
    }

    if (action === 'deleteProduct' && payload.id) {
      var delId = String(payload.id).trim();
      var totalRows = sheet.getLastRow();
      if (totalRows >= 2) {
        var allCodes = sheet.getRange(2, 1, totalRows - 1, 1).getValues();
        for (var j = allCodes.length - 1; j >= 0; j--) {
          if (String(allCodes[j][0] || '').trim() === delId) {
            sheet.deleteRow(j + 2);
            invalidateProductsCache_(ss, mapping);
            return { success: true, ok: true, deleted: true, row: j + 2 };
          }
        }
      }
      return { success: true, ok: true, deleted: false };
    }

    return { success: false, ok: false, error: 'Unsupported action: ' + action };
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}


