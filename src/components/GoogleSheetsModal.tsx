import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Link2,
  LogOut,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Table2,
  Unlink,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocale } from '../shared/i18n';
import { DEFAULT_TAB_MAPPING } from '../shared/sheetsSchema';
import { isTopmostDialog, shouldHandleEscapeKey } from '../shared/keyboardNav';
import type {
  ServiceAccountPublicStatus,
  SheetsSyncConfig,
  SheetsTabMapping,
  UserRole,
} from '../shared/types';

interface InspectedSheetInfo {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  availableTabs: string[];
  suggestedMapping: SheetsTabMapping;
}

interface GoogleSheetsModalProps {
  open: boolean;
  onClose: () => void;
  userRole: UserRole;
  googleUser: FirebaseUser | null;
  needsGoogleAuth: boolean;
  googleSigningIn: boolean;
  serviceAccount: ServiceAccountPublicStatus;
  sheetsConfig: SheetsSyncConfig | null;
  sheetsSyncing: boolean;
  counts: {
    products: number;
    customers: number;
    quotations: number;
    backorders?: number;
    users: number;
  };
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onInspectSheet: (input: string) => Promise<InspectedSheetInfo>;
  onConnectSheet: (params: {
    spreadsheetInput: string;
    tabMapping: SheetsTabMapping;
    autoSyncEnabled: boolean;
    initialDirection: 'pull' | 'push';
  }) => Promise<void>;
  onCreateNewSheet: (title: string) => Promise<void>;
  onToggleAutoSync: (enabled: boolean) => void;
  onPullNow: () => Promise<void>;
  onPushNow: () => void;
  onDisconnect: () => void;
  onImportBundledCsv: () => void;
  onImportCsvFile: (csvText: string, fileName: string) => void;
}

export const GoogleSheetsModal: React.FC<GoogleSheetsModalProps> = ({
  open,
  onClose,
  userRole,
  googleUser,
  needsGoogleAuth,
  googleSigningIn,
  serviceAccount,
  sheetsConfig,
  sheetsSyncing,
  counts,
  onGoogleSignIn,
  onGoogleSignOut,
  onInspectSheet,
  onConnectSheet,
  onCreateNewSheet,
  onToggleAutoSync,
  onPullNow,
  onPushNow,
  onDisconnect,
  onImportBundledCsv,
  onImportCsvFile,
}) => {
  const { lang, t } = useLanguage();
  const [sheetInput, setSheetInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState(
    'SSK Price List & Quotation (Real-time)'
  );
  const [inspected, setInspected] = useState<InspectedSheetInfo | null>(null);
  const [tabMapping, setTabMapping] = useState<SheetsTabMapping>(DEFAULT_TAB_MAPPING);
  const [initialDirection, setInitialDirection] = useState<'pull' | 'push'>('pull');
  const [inspecting, setInspecting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (!shouldHandleEscapeKey(e)) return;
      if (!isTopmostDialog(dialogRef.current)) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const canAdminManage = userRole === 'Super Admin' || userRole === 'Admin';
  const isGoogleConnected = !needsGoogleAuth;
  const hasSheetsAuth = serviceAccount.configured || isGoogleConnected;

  const handleCopyServiceEmail = async () => {
    if (!serviceAccount.clientEmail) return;
    try {
      await navigator.clipboard.writeText(serviceAccount.clientEmail);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetInput.trim()) return;
    setLocalError(null);
    setInspecting(true);
    try {
      const info = await onInspectSheet(sheetInput);
      setInspected(info);
      setTabMapping(info.suggestedMapping);
    } catch (err) {
      setInspected(null);
      setLocalError(
        err instanceof Error
          ? err.message
          : t('ไม่สามารถตรวจสอบ Google Sheet ได้', 'Unable to inspect Google Sheet')
      );
    } finally {
      setInspecting(false);
    }
  };

  const handleConnectSubmit = async () => {
    if (!inspected) return;
    setLocalError(null);
    try {
      await onConnectSheet({
        spreadsheetInput: inspected.spreadsheetId,
        tabMapping,
        autoSyncEnabled: true,
        initialDirection,
      });
      setInspected(null);
      setSheetInput('');
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : t('เชื่อมต่อ Google Sheet ไม่สำเร็จ', 'Failed to connect Google Sheet')
      );
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = '';
    onImportCsvFile(text, file.name);
  };

  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-md p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('ตั้งค่าการซิงค์ข้อมูลสเปรดชีต', 'Spreadsheet Sync Settings')}
    >
      <div className="macos-sheet w-full max-w-2xl overflow-hidden flex flex-col max-h-full animate-modal-enter">
        {/* Header */}
        <div className="shrink-0 macos-toolbar px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[var(--macos-hairline)] flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-[#007AFF] dark:bg-[#0A84FF] text-white flex items-center justify-center shrink-0 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                {t('ตั้งค่าการซิงค์ข้อมูลสเปรดชีต', 'Spreadsheet Sync Settings')}
              </h3>
              <p className="text-[11px] sm:text-xs text-[var(--macos-text-secondary)] truncate tabular-nums">
                {t(
                  `ซิงค์ข้อมูลสองทางอัตโนมัติ (ระบบองค์กร ↔ Google Sheets) · สินค้า ${counts.products.toLocaleString('en-US')} รายการ`,
                  `Two-way automatic sync (Enterprise ↔ Google Sheets) · ${counts.products.toLocaleString('en-US')} Products`
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ปิดหน้าต่าง Google Sheets', 'Close Google Sheets settings')}
            className="shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full text-[var(--macos-text-secondary)] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-4 sm:space-y-5 overflow-y-auto overflow-x-hidden scroll-touch text-sm bg-[#F5F5F7]/55 dark:bg-[#161618]/45">
          {/* 1. Google Account / Server Service Account Authentication */}
          <div className="p-4 macos-inset-group space-y-3">
            {serviceAccount.configured ? (
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#86868B] dark:text-[#98989D]">
                      {serviceAccount.mode === 'gas'
                        ? t(
                            'ขั้นตอนที่ 1 · การเชื่อมต่อผ่าน Google Apps Script Web App',
                            'Step 1 · Google Apps Script Web App Direct Sync'
                          )
                        : t(
                            'ขั้นตอนที่ 1 · การเชื่อมต่อบัญชีกลางเซิร์ฟเวอร์ (Service Account)',
                            'Step 1 · Central Server Authentication (Service Account)'
                          )}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                        {serviceAccount.mode === 'gas'
                          ? t(
                              'เชื่อมต่อ Google Sheets โดยตรงผ่าน Apps Script แล้ว (พนักงาน Login ด้วย Username/Password ได้เลย)',
                              'Connected directly via Apps Script (Staff sign in with Username/Password only)'
                            )
                          : t(
                              'เปิดใช้งานการซิงค์กลางอัตโนมัติ (พนักงาน Login ด้วย Username/Password ได้เลย)',
                              'Server Service Account Active (Auto-Sync Enabled for All Roles)'
                            )}
                      </span>
                    </div>
                  </div>
                  {isGoogleConnected && (
                    <button
                      type="button"
                      onClick={onGoogleSignOut}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-black/[0.10] dark:border-white/[0.10] bg-white dark:bg-[#2C2C2E] text-[#1D1D1F]/85 dark:text-[#F5F5F7] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A] shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t('ออกจากบัญชี Google', 'Sign out Google')}</span>
                    </button>
                  )}
                </div>

                {serviceAccount.clientEmail && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#2C2C2E] border border-black/[0.07] dark:border-white/[0.08]">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#86868B] dark:text-[#98989D]">
                        {serviceAccount.mode === 'gas'
                          ? t(
                              'บัญชีเจ้าของสคริปต์ (Execute as: Me):',
                              'Script Owner Account (Execute as: Me):'
                            )
                          : t(
                              'กรุณาแชร์ Google Sheet ให้สิทธิ์ Editor แก่ Service Account อีเมลนี้:',
                              'Share your Google Sheet as Editor with this Service Account email:'
                            )}
                      </div>
                      <div className="text-xs font-mono-nums font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate mt-0.5">
                        {serviceAccount.clientEmail}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyServiceEmail}
                      className="min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F2F2F7] dark:bg-[#3A3A3C] hover:bg-[#E5E5EA] dark:hover:bg-[#48484A] text-[#1D1D1F] dark:text-[#F5F5F7] shrink-0"
                    >
                      {copiedEmail ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('คัดลอกแล้ว', 'Copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t('คัดลอกอีเมล', 'Copy Email')}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#86868B] dark:text-[#98989D]">
                      {t(
                        'ขั้นตอนที่ 1 · บัญชี Google สำหรับเข้าถึง Google Sheets',
                        'Step 1 · Google Account for Google Sheets Access'
                      )}
                    </div>
                    {isGoogleConnected && googleUser ? (
                      <div className="flex items-center gap-2 mt-1">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        <span className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {googleUser.displayName || googleUser.email}
                        </span>
                        {googleUser.email && (
                          <span className="text-xs text-[#86868B] dark:text-[#98989D]">
                            ({googleUser.email})
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                        {t(
                          'กรุณาเข้าสู่ระบบด้วย Google เพื่ออนุญาตให้อ่านและอัปเดตสเปรดชีตอัตโนมัติ',
                          'Sign in with Google to authorize automatic spreadsheet reading and updates.'
                        )}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isGoogleConnected ? (
                      <button
                        type="button"
                        onClick={onGoogleSignOut}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-black/[0.10] dark:border-white/[0.10] bg-white dark:bg-[#2C2C2E] text-[#1D1D1F]/85 dark:text-[#F5F5F7] hover:bg-[#E5E5EA]/70 dark:hover:bg-[#48484A]"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t('ออกจากบัญชี Google', 'Sign out Google')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onGoogleSignIn}
                        disabled={googleSigningIn}
                        className="gsi-material-button"
                      >
                        <div className="gsi-material-button-state" />
                        <div className="gsi-material-button-content-wrapper">
                          <div className="gsi-material-button-icon">
                            <svg
                              version="1.1"
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 48 48"
                              style={{ display: 'block' }}
                            >
                              <path
                                fill="#EA4335"
                                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                              />
                              <path
                                fill="#4285F4"
                                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                              />
                              <path
                                fill="#34A853"
                                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                              />
                              <path fill="none" d="M0 0h48v48H0z" />
                            </svg>
                          </div>
                          <span className="gsi-material-button-contents">
                            {googleSigningIn
                              ? t('กำลังเข้าสู่ระบบ...', 'Signing in...')
                              : 'Sign in with Google'}
                          </span>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-[#86868B] dark:text-[#98989D] leading-relaxed pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                  {t(
                    'สำหรับการ Deploy ใช้งานจริงให้พนักงานตำแหน่ง Sale ล็อกอินแค่ Username/Password แล้วซิงค์อัตโนมัติโดยไม่ต้องยืนยัน Google รายคน ให้ตั้งค่า GOOGLE_SERVICE_ACCOUNT_JSON และ GOOGLE_SHEETS_SPREADSHEET_ID บนเซิร์ฟเวอร์',
                    'For production deployment where Sale-role staff sync two-way with app login only (without per-user Google Sign-In), configure GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_SHEETS_SPREADSHEET_ID on the server.'
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Role Sync Permissions Matrix */}
          <div className="p-3.5 macos-inset-group space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              <ShieldCheck className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
              <span>{t('สิทธิ์การซิงค์สองทางตามตำแหน่งผู้ใช้งาน (Role)', 'Two-Way Sync Permissions by Role')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)] rounded-[10px] bg-[#F2F2F7]/70 dark:bg-[#1E1E22]/75 border border-[var(--macos-hairline)] text-[11px]">
              <div className="p-2.5">
                <div className="font-semibold text-[#007AFF] dark:text-[#0A84FF]">Super Admin</div>
                <div className="text-[var(--macos-text-secondary)] mt-0.5 leading-snug">
                  {t(
                    'ซิงค์ครบทั้ง 5 แท็บ (Price list, QuotationHistory, ลูกค้า, รายการค้างส่ง, Users) และตั้งค่าสเปรดชีต',
                    'All 5 tabs (Price list, QuotationHistory, ลูกค้า, รายการค้างส่ง, Users) + Sheet settings'
                  )}
                </div>
              </div>
              <div className="p-2.5">
                <div className="font-semibold text-[#34C759] dark:text-[#30D158]">Admin</div>
                <div className="text-[var(--macos-text-secondary)] mt-0.5 leading-snug">
                  {t(
                    'ซิงค์ Price list, QuotationHistory, ลูกค้า, รายการค้างส่ง และตั้งค่าสเปรดชีต (จำกัดแท็บ Users)',
                    'Price list, QuotationHistory, ลูกค้า, รายการค้างส่ง + Sheet settings (Users restricted)'
                  )}
                </div>
              </div>
              <div className="p-2.5">
                <div className="font-semibold text-amber-600 dark:text-amber-400">Sale</div>
                <div className="text-[var(--macos-text-secondary)] mt-0.5 leading-snug">
                  {t(
                    'รับอัปเดต Price list และซิงค์ QuotationHistory / ลูกค้า อัตโนมัติเมื่อบันทึก (ล็อกอินแอพอย่างเดียว)',
                    'Reads Price list and auto-syncs QuotationHistory & ลูกค้า on save (app login only)'
                  )}
                </div>
              </div>
            </div>
          </div>

          {localError && (
            <div className="p-3 rounded-xl bg-[#FF3B30]/[0.08] dark:bg-[#FF453A]/[0.14] border border-[#FF3B30]/20 dark:border-[#FF453A]/30 text-xs text-[#FF3B30] dark:text-[#FF6961] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          {/* 2. Connected Spreadsheet Card */}
          {sheetsConfig && (
            <div className="p-4 macos-inset-group border-emerald-500/25 dark:border-emerald-400/25 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#34C759] dark:text-[#30D158]">
                    {t('สเปรดชีตที่เชื่อมต่ออยู่', 'Connected Spreadsheet')}
                  </div>
                  <div className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mt-0.5 break-words">
                    {sheetsConfig.spreadsheetTitle}
                  </div>
                  <div className="text-[11px] font-mono-nums text-[var(--macos-text-secondary)] break-all">
                    ID: {sheetsConfig.spreadsheetId}
                  </div>
                </div>
                <a
                  href={sheetsConfig.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#34C759]/10 dark:bg-[#30D158]/15 border border-[#34C759]/25 dark:border-[#30D158]/30 text-[#1D7F3C] dark:text-[#30D158] hover:bg-[#34C759]/18 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('เปิด Google Sheet', 'Open Google Sheet')}</span>
                </a>
              </div>

              <div className={`grid grid-cols-2 ${canAdminManage ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)] rounded-[10px] bg-[#F2F2F7]/70 dark:bg-[#1E1E22]/75 border border-[var(--macos-hairline)] text-xs`}>
                <div className="p-2.5">
                  <div className="text-[11px] text-[var(--macos-text-secondary)]">{t('แท็บสินค้า', 'Products Tab')}</div>
                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {sheetsConfig.tabMapping.products}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[11px] text-[var(--macos-text-secondary)]">{t('แท็บใบเสนอราคา', 'Quotations Tab')}</div>
                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {sheetsConfig.tabMapping.quotations}
                  </div>
                </div>
                <div className="p-2.5">
                  <div className="text-[11px] text-[var(--macos-text-secondary)]">{t('แท็บลูกค้า', 'Customers Tab')}</div>
                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {sheetsConfig.tabMapping.customers}
                  </div>
                </div>
                {canAdminManage && (
                  <div className="p-2.5">
                    <div className="text-[11px] text-[var(--macos-text-secondary)]">{t('แท็บค้างส่ง', 'Backorders Tab')}</div>
                    <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                      {sheetsConfig.tabMapping.backorders || DEFAULT_TAB_MAPPING.backorders}
                    </div>
                  </div>
                )}
                <div className="p-2.5">
                  <div className="text-[11px] text-[var(--macos-text-secondary)]">{t('แท็บผู้ใช้งาน', 'Users Tab')}</div>
                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {sheetsConfig.tabMapping.users}
                  </div>
                </div>
              </div>

              {sheetsConfig.lastSyncedAt && (
                <div className="text-xs text-[var(--macos-text-secondary)] space-y-0.5 tabular-nums">
                  <div>
                    {t('ซิงค์ล่าสุด:', 'Last synced:')}{' '}
                    <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {new Date(sheetsConfig.lastSyncedAt).toLocaleString(getLocale(lang))}
                    </strong>{' '}
                    {sheetsConfig.lastSyncDirection === 'sheets-to-app'
                      ? t('(Google Sheets → แอพ)', '(Google Sheets → App)')
                      : sheetsConfig.lastSyncDirection === 'app-to-sheets'
                        ? t('(แอพ → Google Sheets)', '(App → Google Sheets)')
                        : t('(สร้างและนำเข้าเริ่มต้น)', '(Initial Setup & Import)')}
                  </div>
                  {sheetsConfig.lastSyncSummary && (
                    <div className="text-[11px] opacity-85">
                      {sheetsConfig.lastSyncSummary}
                    </div>
                  )}
                </div>
              )}

              {sheetsConfig.lastError && (
                <div className="text-xs text-[#FF3B30] dark:text-[#FF453A]">
                  {t('ข้อผิดพลาดล่าสุด:', 'Last error:')} {sheetsConfig.lastError}
                </div>
              )}

              {/* Sync Controls */}
              <div className="pt-2.5 border-t border-[var(--macos-hairline-subtle)] flex flex-wrap items-center justify-between gap-2">
                {canAdminManage && (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <input
                      type="checkbox"
                      checked={sheetsConfig.autoSyncEnabled}
                      onChange={(e) => onToggleAutoSync(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#34C759]"
                    />
                    <span>
                      {t(
                        'เปิดซิงค์อัตโนมัติสองทาง (ทุก 12 วินาที & เมื่อบันทึก)',
                        'Enable two-way auto-sync (every 12s & on save)'
                      )}
                    </span>
                  </label>
                )}

                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={!hasSheetsAuth || sheetsSyncing}
                    onClick={onPullNow}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] disabled:opacity-45 text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>
                      {sheetsSyncing
                        ? t('กำลังซิงค์...', 'Syncing...')
                        : t('ดึงจาก Google Sheets', 'Pull from Google Sheets')}
                    </span>
                  </button>

                  {canAdminManage && (
                    <>
                      <button
                        type="button"
                        disabled={!hasSheetsAuth || sheetsSyncing}
                        onClick={onPushNow}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#34C759] hover:bg-[#2DB84F] dark:bg-[#30D158] dark:hover:bg-[#3AE065] disabled:opacity-45 text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)]"
                      >
                        <ArrowUpFromLine className="w-3.5 h-3.5" />
                        <span>{t('ส่งข้อมูลไป Google Sheets', 'Push to Google Sheets')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onDisconnect}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.15] text-[#FF3B30] dark:text-[#FF453A] hover:bg-[#FF3B30]/[0.16]"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>{t('ตัดการเชื่อมต่อ', 'Disconnect')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. Setup / Connect / Create Spreadsheet (Admin / Super Admin) */}
          {canAdminManage && (
            <div className="space-y-4">
              {/* Connect Existing Sheet */}
              <div className="p-4 macos-inset-group space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  <Link2 className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>{t('เชื่อมต่อกับ Google Sheet ที่มีอยู่แล้ว', 'Connect Existing Google Sheet')}</span>
                </div>

                <form onSubmit={handleInspect} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder={t(
                      'วางลิงก์ Google Sheets หรือ Spreadsheet ID...',
                      'Paste Google Sheets URL or Spreadsheet ID...'
                    )}
                    className="flex-1 min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] px-3.5 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                  />
                  <button
                    type="submit"
                    disabled={!hasSheetsAuth || inspecting || !sheetInput.trim()}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#007AFF] hover:bg-[#006BE0] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] disabled:opacity-45 text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.28)] shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${inspecting ? 'animate-spin' : ''}`} />
                    <span>
                      {inspecting
                        ? t('กำลังตรวจสอบ...', 'Inspecting...')
                        : t('ตรวจสอบแท็บ', 'Inspect Tabs')}
                    </span>
                  </button>
                </form>

                {inspected && (
                  <div className="p-3.5 rounded-xl bg-[#F2F2F7]/80 dark:bg-[#1E1E22]/85 border border-[var(--macos-hairline)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                          {t('พบสเปรดชีต:', 'Spreadsheet Found:')} {inspected.spreadsheetTitle}
                        </div>
                        <div className="text-[11px] text-[var(--macos-text-secondary)]">
                          {t('แท็บที่มี:', 'Available Tabs:')} {inspected.availableTabs.join(', ')}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {(
                        [
                          { key: 'products', label: t('แท็บรายการสินค้า', 'Products Tab') },
                          { key: 'quotations', label: t('แท็บประวัติใบเสนอราคา', 'Quotations Tab') },
                          { key: 'customers', label: t('แท็บลูกค้า', 'Customers Tab') },
                          { key: 'backorders', label: t('แท็บรายการค้างส่ง', 'Backorders Tab') },
                          { key: 'users', label: t('แท็บผู้ใช้งาน (USERS)', 'Users Tab (USERS)') },
                        ] as const
                      ).map((field) => {
                        const defaultTab =
                          DEFAULT_TAB_MAPPING[field.key] || 'รายการค้างส่ง';
                        const currentVal = tabMapping[field.key] || defaultTab;
                        return (
                          <div key={field.key}>
                            <label className="block text-[11px] font-semibold text-[var(--macos-text-secondary)] mb-1">
                              {field.label}
                            </label>
                            <select
                              value={currentVal}
                              onChange={(e) =>
                                setTabMapping((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                              className="w-full min-h-[40px] bg-white dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] px-2.5 py-1.5 text-base sm:text-xs text-[#1D1D1F] dark:text-[#F5F5F7]"
                            >
                              {inspected.availableTabs.map((tab) => (
                                <option key={tab} value={tab}>
                                  {tab}
                                </option>
                              ))}
                              {!inspected.availableTabs.includes(defaultTab) && (
                                <option value={defaultTab}>
                                  + {t('สร้างแท็บ', 'Create tab')} "{defaultTab}"
                                </option>
                              )}
                            </select>
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="font-semibold text-[var(--macos-text-secondary)]">
                        {t('ทิศทางข้อมูลเริ่มต้นเมื่อเชื่อมต่อ:', 'Initial Sync Direction on Connect:')}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--macos-hairline-subtle)] rounded-[10px] bg-white dark:bg-[#242428] border border-[var(--macos-hairline)] overflow-hidden">
                        <label className="flex items-center gap-2 p-2.5 cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03]">
                          <input
                            type="radio"
                            name="initialDir"
                            checked={initialDirection === 'pull'}
                            onChange={() => setInitialDirection('pull')}
                            className="accent-[#007AFF]"
                          />
                          <span>
                            {t(
                              'ดึงข้อมูลจาก Google Sheets เข้าแอพ',
                              'Pull data from Google Sheets into App'
                            )}
                          </span>
                        </label>
                        <label className="flex items-center gap-2 p-2.5 cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03]">
                          <input
                            type="radio"
                            name="initialDir"
                            checked={initialDirection === 'push'}
                            onChange={() => setInitialDirection('push')}
                            className="accent-[#007AFF]"
                          />
                          <span>
                            {t(
                              'ส่งข้อมูลจากแอพไปเขียนลง Google Sheets',
                              'Push App data to Google Sheets'
                            )}
                          </span>
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setInspected(null)}
                        className="min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold bg-black/[0.06] dark:bg-white/[0.10] text-[#1D1D1F] dark:text-[#F5F5F7]"
                      >
                        {t('ยกเลิก', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={sheetsSyncing}
                        onClick={handleConnectSubmit}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-[#34C759] hover:bg-[#2DB84F] dark:bg-[#30D158] text-white disabled:opacity-50"
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        <span>
                          {sheetsSyncing
                            ? t('กำลังเชื่อมต่อ...', 'Connecting...')
                            : t('ยืนยันเชื่อมต่อ', 'Confirm Connect')}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Create Brand New Spreadsheet */}
              <div className="p-4 macos-inset-group space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  <PlusCircle className="w-4 h-4 text-[#34C759] dark:text-[#30D158]" />
                  <span>
                    {t(
                      `สร้าง Google Sheet ใหม่อัตโนมัติพร้อมข้อมูล Price List (${counts.products.toLocaleString('en-US')} รายการ)`,
                      `Create New Google Sheet with Price List (${counts.products.toLocaleString('en-US')} products)`
                    )}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder={t('ตั้งชื่อไฟล์ Google Sheet...', 'Google Sheet title...')}
                    className="flex-1 min-h-[42px] bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] rounded-[10px] px-3.5 py-2 text-base sm:text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#0A84FF]"
                  />
                  <button
                    type="button"
                    disabled={!hasSheetsAuth || sheetsSyncing}
                    onClick={() => onCreateNewSheet(newSheetTitle)}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#34C759] hover:bg-[#2DB84F] dark:bg-[#30D158] disabled:opacity-45 text-white shrink-0"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>
                      {sheetsSyncing
                        ? t('กำลังสร้าง...', 'Creating...')
                        : t('สร้าง Google Sheet ใหม่', 'Create New Google Sheet')}
                    </span>
                  </button>
                </div>
              </div>

              {/* CSV Import Controls */}
              <div className="p-4 macos-inset-group flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {t('นำเข้า / รีโหลดไฟล์ Price List CSV', 'Import / Reload Price List CSV')}
                  </div>
                  <p className="text-[11px] text-[var(--macos-text-secondary)]">
                    {t(
                      'อัปโหลดไฟล์ Price List (.csv) ใหม่ หรือโหลดจากไฟล์ที่แนบไว้ (11,777 รายการ)',
                      'Upload a new Price List (.csv) or reload the bundled catalog (11,777 products).'
                    )}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#F2F2F7] dark:bg-[#323236] border border-[var(--macos-hairline)] hover:bg-black/[0.06] dark:hover:bg-white/[0.10] text-[#1D1D1F] dark:text-[#F5F5F7]"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>{t('อัปโหลด CSV', 'Upload CSV')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onImportBundledCsv}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#FF9500] hover:bg-[#E08600] dark:bg-[#FF9F0A] text-white"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('โหลด Price List 11,777 รายการ', 'Load 11,777 Price List')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#F5F5F7]/85 dark:bg-[#1E1E22]/85 border-t border-[var(--macos-hairline)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold bg-black/[0.06] hover:bg-black/[0.10] dark:bg-white/[0.10] dark:hover:bg-white/[0.15] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors"
          >
            {t('ปิดหน้าต่าง', 'Close')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
