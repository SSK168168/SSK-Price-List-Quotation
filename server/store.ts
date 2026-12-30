import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  mergeBackordersPreservingOmittedImages,
  sanitizeBackorderImages,
} from '../src/shared/imageUpload.ts';
import path from 'node:path';
import { hashPassword, isPasswordHash, verifyPassword } from './passwordHash.ts';
import { parsePriceListCsv } from '../src/shared/csvPriceList.ts';
import {
  calculateQuotationTotals,
  detectCategoryCode,
  getNextQuoteNumber,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
  normalizeRoleName,
  normalizeValidDaysValue,
  parseQtyValue,
} from '../src/shared/quotationMath.ts';
import {
  buildBackorderId,
  computeBackorderGrandTotal,
  getTodayIsoDate,
  toIsoDateInputValue,
} from '../src/shared/backorderUtils.ts';
import { mergeQuotationsPreservingOmittedInternalNote } from '../src/shared/quotationHistoryHelpers.ts';
import {
  syncCustomerFieldsToQuotation,
  type CustomerQuotationSyncMode,
} from '../src/shared/customerQuotationSync.ts';
import {
  buildBackorderDeleteAuditEntry,
  buildCustomerPaymentTermAuditEntry,
  buildPaymentTermAuditEntry,
  buildProductPriceAuditEntriesFromSheetDiff,
  buildProductPriceAuditEntry,
  buildQuotationDeleteAuditEntry,
  MAX_AUDIT_LOG_ENTRIES,
  mergeAuditLogs,
} from '../src/shared/auditLog.ts';
import {
  canAssignCustomerOwners,
  canDeleteQuotation,
  canEditCustomer,
  canEditQuotation,
  canViewCustomer,
  doesRecordBelongToCustomer,
  isPrivilegedRole,
  isSaleRole,
  resolveCustomerByReference,
} from '../src/shared/ownershipRules.ts';
import type {
  AssignableUserOption,
  AuditLogEntry,
  BackorderItem,
  BackorderRecord,
  BulkAssignCustomerOwnerResult,
  CategoryRuleItem,
  Customer,
  DatabaseState,
  NotificationCategory,
  Product,
  QuotationRecord,
  RealtimeNotification,
  SheetsSyncConfig,
  UserAccount,
  UserRole,
} from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const DEFAULT_CSV_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/Price_list_13e14706'
);

function loadBundledCsvProducts(nowIso: string): Product[] | null {
  try {
    if (!fs.existsSync(DEFAULT_CSV_PATH)) return null;
    const raw = fs.readFileSync(DEFAULT_CSV_PATH, 'utf8');
    const parsed = parsePriceListCsv(raw, nowIso);
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function createSeedDatabase(): DatabaseState {
  const now = new Date().toISOString();
  const fallbackProducts: Product[] = [
    {
      id: 'prod-1',
      code: '01-01-1001',
      name: 'กลอนเหล็ก ชุบโครเมียม CR 4"',
      pkg: '1 : 20',
      unit: 'โหล',
      price: 65.0,
      discount: 'net',
      cashPercent: '3%',
      note: '-',
      category: 'HARDWARE',
      updatedAt: now,
    },
    {
      id: 'prod-2',
      code: '01-01-1227',
      name: 'กลอนสปริงห้องน้ำสแตนเลส 4" หนา',
      pkg: '1 : 24',
      unit: 'ตัว',
      price: 35.0,
      discount: 'net',
      cashPercent: '3%',
      note: '-',
      category: 'HARDWARE',
      updatedAt: now,
    },
    {
      id: 'prod-3',
      code: '01-01-1231',
      name: 'กลอนสับ SUS ห้องน้ำ CEGO หมุดทองเหลือง',
      pkg: '1 : 24',
      unit: 'ตัว',
      price: 55.0,
      discount: '10%',
      cashPercent: '3%',
      note: 'ขาย 11+1 ยกกล่องลด 15%',
      category: 'HARDWARE',
      updatedAt: now,
    },
    {
      id: 'prod-4',
      code: '01-03-2040',
      name: 'บานพับสแตนเลส 4"x3"x2.5mm ลูกปืนแท้ (แพ็ค 2 ชิ้น)',
      pkg: '1 : 50',
      unit: 'แพ็ค',
      price: 120.0,
      discount: '15%',
      cashPercent: '3%',
      note: 'พร้อมสกรูสแตนเลส',
      category: 'HARDWARE',
      updatedAt: now,
    },
    {
      id: 'prod-5',
      code: '18-07-0010',
      name: 'ใบเกรียงไม้สัก ด้ามจับถนัดมือ',
      pkg: '1 : 10',
      unit: 'โหล',
      price: 180.0,
      discount: 'net',
      cashPercent: '3%',
      note: '-',
      category: 'CONSTRUCTION',
      updatedAt: now,
    },
    {
      id: 'prod-6',
      code: '07-02-0115',
      name: 'ซิลิโคนยาแนวชนิดมีกรด 300ml สีใส',
      pkg: '1 : 24',
      unit: 'หลอด',
      price: 78.0,
      discount: '5%',
      cashPercent: '3%',
      note: 'ยกกล่องราคาพิเศษ',
      category: 'CONSTRUCTION',
      updatedAt: now,
    },
    {
      id: 'prod-7',
      code: '04-02-0015',
      name: 'คีมล็อคปากตรง 10" ชุบโครเมียมอย่างดี',
      pkg: '1 : 30',
      unit: 'อัน',
      price: 165.0,
      discount: '10%',
      cashPercent: '3%',
      note: '-',
      category: 'TOOLS',
      updatedAt: now,
    },
    {
      id: 'prod-8',
      code: '05-01-0088',
      name: 'ตลับเมตรหุ้มยางกันกระแทก 5 เมตร x 19 มม.',
      pkg: '1 : 60',
      unit: 'อัน',
      price: 95.0,
      discount: '5%',
      cashPercent: '3%',
      note: 'มาตรฐานชั่งตวงวัด',
      category: 'TOOLS',
      updatedAt: now,
    },
  ];
  const products = loadBundledCsvProducts(now) || fallbackProducts;

  const customers: Customer[] = [
    {
      id: 'cust-1',
      code: 'CUST-001',
      name: 'บจก. สยามฮาร์ดแวร์',
      branch: 'สำนักงานใหญ่',
      address: '123 ถ.พระราม 3 แขวงบางโพงพาง เขตยานนาวา กรุงเทพฯ 10120',
      taxId: '0105551234567',
      phone: '02-111-2222',
      shipping: 'ขนส่งเอกชน',
      paymentTerm: '30',
      updatedAt: now,
    },
    {
      id: 'cust-2',
      code: 'CUST-002',
      name: 'หจก. เจริญวัสดุก่อสร้าง',
      branch: 'สำนักงานใหญ่',
      address: '88/5 หมู่ 4 ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ 10540',
      taxId: '0113548009123',
      phone: '02-750-4488',
      shipping: 'รถบริษัทจัดส่ง',
      paymentTerm: 'เงินสด',
      updatedAt: now,
    },
  ];

  const sampleQuoteNumber = getNextQuoteNumber([]);
  const todayThai = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const quotations: QuotationRecord[] = [
    {
      quoteNumber: sampleQuoteNumber,
      date: todayThai,
      customerId: 'CUST-001',
      customerName: 'บจก. สยามฮาร์ดแวร์',
      customerBranch: 'สำนักงานใหญ่',
      customerAddress: '123 ถ.พระราม 3 แขวงบางโพงพาง เขตยานนาวา กรุงเทพฯ 10120',
      customerTaxId: '0105551234567',
      customerContact: '02-111-2222',
      customerShipping: 'ขนส่งเอกชน',
      validDays: '30',
      paymentTerm: '30',
      note: 'ส่งสินค้าภายใน 3 วันทำการหลังยืนยันคำสั่งซื้อ',
      includeVat: true,
      grandTotal: 674.64,
      items: [
        {
          id: 'qi-seed-1',
          productId: products[0]?.id || 'prod-1',
          code: products[0]?.code || '01-01-1001',
          name: products[0]?.name || 'กลอนเหล็ก ชุบโครเมียม CR 4"',
          pkg: products[0]?.pkg || '1 : 60',
          unit: products[0]?.unit || 'โหล',
          basePrice: products[0]?.price || 65,
          customPrice: products[0]?.price || 65,
          qty: 10,
          customDiscount: products[0]?.discount || 'net',
          itemDiscVal: 0,
          statusMode: 'normal',
          includeCash: true,
          cashPercent: products[0]?.cashPercent || '3%',
          note: products[0]?.note || '-',
        },
      ],
      updatedBy: 'admin',
      updatedAt: now,
    },
  ];

  const isProdSeed = process.env.NODE_ENV === 'production';
  const bootstrapAdminPwd =
    process.env.SEED_ADMIN_PASSWORD?.trim() ||
    (isProdSeed
      ? crypto.randomBytes(16).toString('base64url')
      : 'ChangeMe-Admin!2026');
  const users: UserAccount[] = [
    {
      id: 'user-1',
      username: 'admin',
      password: hashPassword(bootstrapAdminPwd),
      role: 'Super Admin',
      name: 'ผู้ดูแลระบบสูงสุด',
      status: 'Active',
      tokenVersion: 1,
      updatedAt: now,
    },
  ];
  if (isProdSeed && !process.env.SEED_ADMIN_PASSWORD?.trim()) {
    console.warn(
      '[DataStore] Generated one-time bootstrap password for admin (set SEED_ADMIN_PASSWORD env to override).'
    );
  }

  const notifications: RealtimeNotification[] = [
    {
      id: 'notif-seed-1',
      category: 'system',
      action: 'info',
      title: 'ระบบซิงค์ข้อมูลเรียลไทม์พร้อมใช้งาน',
      message: `โหลดรายการสินค้า ${products.length.toLocaleString('en-US')} รายการ พร้อมเชื่อมต่อ Google Sheets แบบเรียลไทม์`,
      actor: 'System',
      createdAt: now,
      readBy: [],
    },
  ];

  return {
    schemaVersion: 4,
    products,
    customers,
    quotations,
    backorders: [],
    categoryRules: [],
    users,
    notifications,
    auditLogs: [],
    deletedAuditLogIds: [],
    sheetsConfig: null,
  };
}

export class DataStore {
  private readonly dbPath: string;
  private readonly dataDir: string;
  private state: DatabaseState;
  private revision = 1;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private persistInFlight: Promise<void> = Promise.resolve();
  private persistDirty = false;
  private closed = false;

  constructor(dbPath = DB_PATH) {
    this.dbPath = dbPath;
    this.dataDir = path.dirname(dbPath);
    this.state = this.loadFromDisk();
    if (dbPath === DB_PATH) {
      process.once('exit', () => {
        this.flushPersistSync();
      });
    }
  }

  private loadFromDisk(): DatabaseState {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      if (!fs.existsSync(this.dbPath)) {
        const seed = createSeedDatabase();
        fs.writeFileSync(this.dbPath, JSON.stringify(seed), { encoding: 'utf8', mode: 0o600 });
        return seed;
      }
      try {
        fs.chmodSync(this.dbPath, 0o600);
      } catch {
        // ignore chmod errors on unsupported filesystems
      }
      const raw = fs.readFileSync(this.dbPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const seed = createSeedDatabase();

      // Upgrade placeholder 8-item seed catalog to full uploaded Price List CSV automatically
      let products = Array.isArray(parsed.products) ? parsed.products : seed.products;
      const isLegacySeedOnly =
        products.length <= 8 &&
        products.every((p) => /^prod-[1-8]$/.test(String(p.id)));
      if (isLegacySeedOnly && seed.products.length > 8) {
        products = seed.products;
      }

      const loadedVersion = Number(parsed.schemaVersion ?? 1);
      let migratedCashNet = false;
      if (loadedVersion < 2 && !isLegacySeedOnly) {
        const seedZeroCashKeys = new Set(
          seed.products
            .filter((p) => p.cashPercent === '0%')
            .map((p) => `${p.id}::${p.code}`)
        );
        products = products.map((p) => {
          const normalized = normalizeCashPercentColumn(p.cashPercent);
          const nextCash =
            seedZeroCashKeys.has(`${p.id}::${p.code}`) && normalized === '3%'
              ? '0%'
              : normalized;
          if (nextCash !== p.cashPercent) {
            migratedCashNet = true;
            return { ...p, cashPercent: nextCash };
          }
          return p;
        });
      }

      let upgradedNewCsv = false;
      if (loadedVersion < 3 && products.length === 11767 && seed.products.length > 11767) {
        products = seed.products;
        upgradedNewCsv = true;
      }

      let migratedUserRoles = false;
      let migratedUserPasswords = false;
      const loadedUsers =
        Array.isArray(parsed.users) && parsed.users.length > 0
          ? parsed.users.map((u) => {
              const nextRole = normalizeRoleName(u.role);
              if (nextRole !== u.role) {
                migratedUserRoles = true;
              }
              const rawPwd = typeof u.password === 'string' ? u.password.trim() : '';
              let nextPwd = rawPwd;
              if (rawPwd && !isPasswordHash(rawPwd)) {
                nextPwd = hashPassword(rawPwd);
                migratedUserPasswords = true;
              }
              const nextVer =
                typeof u.tokenVersion === 'number' && Number.isFinite(u.tokenVersion)
                  ? Math.max(1, Math.floor(u.tokenVersion))
                  : 1;
              if (nextRole !== u.role || nextPwd !== u.password || nextVer !== u.tokenVersion) {
                return { ...u, role: nextRole, password: nextPwd, tokenVersion: nextVer };
              }
              return u;
            })
          : seed.users;
      const loadedDeletedAuditLogIds = Array.isArray(parsed.deletedAuditLogIds)
        ? Array.from(
            new Set(
              parsed.deletedAuditLogIds
                .map((id) => String(id || '').trim())
                .filter(Boolean)
            )
          ).slice(-2000)
        : [];
      const loadedAuditLogsClearedAt =
        typeof parsed.auditLogsClearedAt === 'string' && parsed.auditLogsClearedAt.trim()
          ? parsed.auditLogsClearedAt.trim()
          : undefined;
      const deletedAuditSet = new Set(loadedDeletedAuditLogIds);
      const rawAuditLogs = Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [];
      const filteredAuditLogs = rawAuditLogs
        .filter((item) => {
          if (!item || !item.id) return false;
          if (deletedAuditSet.has(item.id)) return false;
          if (
            loadedAuditLogsClearedAt &&
            item.createdAt &&
            String(item.createdAt) <= loadedAuditLogsClearedAt
          ) {
            return false;
          }
          return true;
        })
        .slice(0, MAX_AUDIT_LOG_ENTRIES);

      const loaded: DatabaseState = {
        schemaVersion: 4,
        products,
        customers: Array.isArray(parsed.customers) ? parsed.customers : seed.customers,
        quotations: Array.isArray(parsed.quotations) ? parsed.quotations : seed.quotations,
        backorders: Array.isArray(parsed.backorders) ? parsed.backorders : [],
        categoryRules: Array.isArray(parsed.categoryRules) ? parsed.categoryRules : [],
        users: loadedUsers,
        notifications: Array.isArray(parsed.notifications)
          ? parsed.notifications
          : seed.notifications,
        auditLogs: filteredAuditLogs,
        deletedAuditLogIds: loadedDeletedAuditLogIds,
        auditLogsClearedAt: loadedAuditLogsClearedAt,
        sheetsConfig: parsed.sheetsConfig ?? null,
      };
      if (
        (isLegacySeedOnly && seed.products.length > 8) ||
        loadedVersion < 4 ||
        migratedCashNet ||
        upgradedNewCsv ||
        migratedUserRoles ||
        migratedUserPasswords ||
        filteredAuditLogs.length !== rawAuditLogs.length
      ) {
        fs.writeFileSync(this.dbPath, JSON.stringify(loaded), { encoding: 'utf8', mode: 0o600 });
      }
      return loaded;
    } catch {
      const seed = createSeedDatabase();
      return seed;
    }
  }

  public getRevision(): number {
    return this.revision;
  }

  private persist(): void {
    this.revision += 1;
    this.persistDirty = true;
    if (this.closed) return;
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flushPersistAsync();
    }, 40);
    if (typeof this.persistTimer.unref === 'function') {
      this.persistTimer.unref();
    }
  }

  public async close(): Promise<void> {
    this.closed = true;
    await this.flushPersistAsync();
  }

  public async flushPersistAsync(): Promise<void> {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const runWrite = async () => {
      while (this.persistDirty) {
        this.persistDirty = false;
        const snapshotJson = JSON.stringify(this.state);
        await fs.promises.mkdir(this.dataDir, { recursive: true });
        const tmpPath = `${this.dbPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
        try {
          await fs.promises.writeFile(tmpPath, snapshotJson, {
            encoding: 'utf8',
            mode: 0o600,
          });
          await fs.promises.rename(tmpPath, this.dbPath);
        } catch (err) {
          await fs.promises.unlink(tmpPath).catch(() => undefined);
          throw err;
        }
      }
    };
    this.persistInFlight = this.persistInFlight.then(runWrite, runWrite);
    await this.persistInFlight;
  }

  public flushPersistSync(): void {
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (!this.persistDirty) return;
    this.persistDirty = false;
    const tmpPath = `${this.dbPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      fs.writeFileSync(tmpPath, JSON.stringify(this.state), {
        encoding: 'utf8',
        mode: 0o600,
      });
      fs.renameSync(tmpPath, this.dbPath);
    } catch {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
  }

  public getSafeUsers(): UserAccount[] {
    return this.state.users.map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role,
      name: u.name,
      phone: String(u.phone || '').trim(),
      status: u.status,
      updatedAt: u.updatedAt,
    }));
  }

  public getSafeUsersForAdmin(): UserAccount[] {
    return this.getSafeUsers();
  }

  public getUsersForAdmin(): UserAccount[] {
    return this.state.users.map((u) => ({ ...u }));
  }

  public getAssignableUsers(): AssignableUserOption[] {
    return this.state.users.map((u) => ({
      id: u.id,
      username: u.username,
      name: u.name,
      role: normalizeRoleName(u.role),
      status: u.status,
    }));
  }

  private resolveActorIdentity(actorUsername: string): {
    username: string;
    name: string;
    role: UserRole;
  } {
    const clean = String(actorUsername || '').trim();
    const safeUser = clean ? this.getSafeUserByUsername(clean) : null;
    if (safeUser) {
      return {
        username: safeUser.username,
        name: safeUser.name,
        role: safeUser.role,
      };
    }
    const rawUser = clean
      ? this.state.users.find((u) => u.username.trim().toLowerCase() === clean.toLowerCase())
      : undefined;
    return {
      username: rawUser?.username || clean || 'system',
      name: rawUser?.name || clean || 'system',
      role: rawUser ? normalizeRoleName(rawUser.role) : ('Sale' as UserRole),
    };
  }

  private resolveCanonicalOwnerUsername(rawOwner: unknown): string | undefined {
    const clean = String(rawOwner ?? '').trim();
    if (!clean) return undefined;
    const matched = this.state.users.find(
      (u) => u.username.trim().toLowerCase() === clean.toLowerCase()
    );
    return matched ? matched.username : clean;
  }

  public getUserRole(username: string): UserRole | null {
    const target = String(username || '').trim().toLowerCase();
    if (!target) return null;
    const found = this.state.users.find(
      (u) => u.username.trim().toLowerCase() === target
    );
    if (!found || found.status === 'Inactive') return null;
    return normalizeRoleName(found.role);
  }

  public getSafeUserByUsername(username: string): UserAccount | null {
    const target = String(username || '').trim().toLowerCase();
    if (!target) return null;
    const found = this.state.users.find(
      (u) => u.username.trim().toLowerCase() === target
    );
    if (!found || found.status === 'Inactive') return null;
    return {
      id: found.id,
      username: found.username,
      role: normalizeRoleName(found.role),
      name: found.name,
      phone: String(found.phone || '').trim(),
      status: found.status,
      tokenVersion:
        typeof found.tokenVersion === 'number' && Number.isFinite(found.tokenVersion)
          ? Math.max(1, Math.floor(found.tokenVersion))
          : 1,
      updatedAt: found.updatedAt,
    };
  }

  public hasInactiveUserByUsername(username: string): boolean {
    const target = String(username || '').trim().toLowerCase();
    if (!target) return false;
    const found = this.state.users.find(
      (u) => u.username.trim().toLowerCase() === target
    );
    return Boolean(found && found.status === 'Inactive');
  }

  public authenticate(username: string, password: string) {
    const uIn = String(username || '').trim();
    const pIn = String(password || '').trim();
    if (!uIn || !pIn) {
      return { success: false as const, message: 'กรุณากรอกชื่อผู้ใช้งานและรหัสผ่าน' };
    }
    const found = this.state.users.find(
      (u) => u.username.toLowerCase() === uIn.toLowerCase()
    );
    if (!found || !verifyPassword(pIn, found.password)) {
      return { success: false as const, message: 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง' };
    }
    if (!isPasswordHash(found.password)) {
      found.password = hashPassword(pIn);
      this.persist();
    }
    if (found.status === 'Inactive') {
      return {
        success: false as const,
        message: 'บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน (Inactive)',
      };
    }
    const tokenVersion =
      typeof found.tokenVersion === 'number' && Number.isFinite(found.tokenVersion)
        ? Math.max(1, Math.floor(found.tokenVersion))
        : 1;
    return {
      success: true as const,
      user: {
        id: found.id,
        username: found.username,
        role: normalizeRoleName(found.role),
        name: found.name,
        phone: String(found.phone || '').trim(),
        status: found.status,
        tokenVersion,
      },
    };
  }

  public upsertSyncedUser(incoming: UserAccount): boolean {
    const uname = String(incoming.username || '').trim();
    if (!uname) return false;
    const idx = this.state.users.findIndex(
      (u) =>
        (incoming.id && u.id === incoming.id) ||
        u.username.trim().toLowerCase() === uname.toLowerCase()
    );
    const existing = idx >= 0 ? this.state.users[idx] : null;
    const normalizedRole = normalizeRoleName(incoming.role);
    const nextStatus = incoming.status === 'Inactive' ? 'Inactive' : 'Active';
    const nextName = String(incoming.name || existing?.name || uname).trim() || uname;
    const nextPhone = String(incoming.phone ?? existing?.phone ?? '').trim();
    const rawPwd = typeof incoming.password === 'string' ? incoming.password.trim() : '';
    let nextPassword = existing?.password || '';
    if (rawPwd) {
      if (isPasswordHash(rawPwd)) {
        nextPassword = rawPwd;
      } else if (existing?.password && verifyPassword(rawPwd, existing.password)) {
        nextPassword = existing.password;
      } else {
        nextPassword = hashPassword(rawPwd);
      }
    }
    const prevVersion =
      existing && typeof existing.tokenVersion === 'number' && Number.isFinite(existing.tokenVersion)
        ? Math.max(1, Math.floor(existing.tokenVersion))
        : 1;
    const shouldBumpVersion =
      Boolean(existing) &&
      (nextPassword !== (existing?.password || '') ||
        normalizedRole !== normalizeRoleName(existing?.role) ||
        (nextStatus === 'Inactive' && existing?.status !== 'Inactive'));
    const nextTokenVersion = shouldBumpVersion ? prevVersion + 1 : prevVersion;

    const nextUser: UserAccount = {
      id: existing?.id || incoming.id || `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username: uname,
      password: nextPassword,
      role: normalizedRole,
      name: nextName,
      phone: nextPhone,
      status: nextStatus,
      tokenVersion: nextTokenVersion,
      updatedAt: incoming.updatedAt || new Date().toISOString(),
    };

    if (
      existing &&
      existing.username === nextUser.username &&
      existing.password === nextUser.password &&
      existing.role === nextUser.role &&
      existing.name === nextUser.name &&
      (existing.phone || '') === (nextUser.phone || '') &&
      existing.status === nextUser.status &&
      (existing.tokenVersion ?? 1) === nextUser.tokenVersion
    ) {
      return false;
    }

    if (idx >= 0) {
      this.state.users[idx] = nextUser;
    } else {
      this.state.users.push(nextUser);
    }
    this.persist();
    return true;
  }

  public applyRemoteMirrorSnapshot(params: {
    products?: Product[];
    customers?: Customer[];
    quotations?: QuotationRecord[];
    backorders?: BackorderRecord[];
    categoryRules?: CategoryRuleItem[];
    users?: UserAccount[];
    notifications?: RealtimeNotification[];
    auditLogs?: AuditLogEntry[];
    sheetsConfig?: SheetsSyncConfig | null;
  }): {
    changed: boolean;
    productsUpdated: boolean;
    customersUpdated: boolean;
    quotationsUpdated: boolean;
    backordersUpdated: boolean;
    categoryRulesUpdated: boolean;
    usersUpdated: boolean;
    notificationsUpdated: boolean;
    auditLogsUpdated: boolean;
    sheetsConfigUpdated: boolean;
  } {
    let productsUpdated = false;
    let customersUpdated = false;
    let quotationsUpdated = false;
    let backordersUpdated = false;
    let categoryRulesUpdated = false;
    let usersUpdated = false;
    let notificationsUpdated = false;
    let auditLogsUpdated = false;
    let sheetsConfigUpdated = false;

    if (Array.isArray(params.products) && params.products.length > 0) {
      this.state.products = params.products;
      productsUpdated = true;
    }
    if (Array.isArray(params.customers)) {
      this.state.customers = params.customers;
      customersUpdated = true;
    }
    if (Array.isArray(params.quotations)) {
      this.state.quotations = mergeQuotationsPreservingOmittedInternalNote(
        this.state.quotations,
        params.quotations
      );
      quotationsUpdated = true;
    }
    if (Array.isArray(params.backorders)) {
      this.state.backorders = mergeBackordersPreservingOmittedImages(
        this.state.backorders || [],
        params.backorders
      );
      backordersUpdated = true;
    }
    if (Array.isArray(params.categoryRules)) {
      this.state.categoryRules = params.categoryRules;
      categoryRulesUpdated = true;
    }
    if (Array.isArray(params.users) && params.users.length > 0) {
      this.state.users = params.users.map((u) => {
        const existing = this.state.users.find(
          (eu) => eu.username.trim().toLowerCase() === String(u.username || '').trim().toLowerCase()
        );
        const rawPwd = typeof u.password === 'string' ? u.password.trim() : '';
        let nextPwd = existing?.password || '';
        if (rawPwd) {
          if (isPasswordHash(rawPwd)) {
            nextPwd = rawPwd;
          } else if (existing?.password && verifyPassword(rawPwd, existing.password)) {
            nextPwd = existing.password;
          } else {
            nextPwd = hashPassword(rawPwd);
          }
        }
        const nextRole = normalizeRoleName(u.role);
        const nextStatus = u.status === 'Inactive' ? 'Inactive' : 'Active';
        const prevVer =
          existing && typeof existing.tokenVersion === 'number' && Number.isFinite(existing.tokenVersion)
            ? Math.max(1, Math.floor(existing.tokenVersion))
            : 1;
        const bumped =
          Boolean(existing) &&
          (nextPwd !== (existing?.password || '') ||
            nextRole !== normalizeRoleName(existing?.role) ||
            (nextStatus === 'Inactive' && existing?.status !== 'Inactive'));
        return {
          ...u,
          role: nextRole,
          status: nextStatus,
          password: nextPwd,
          tokenVersion: bumped ? prevVer + 1 : prevVer,
        };
      });
      usersUpdated = true;
    }
    if (Array.isArray(params.notifications)) {
      this.state.notifications = params.notifications.slice(0, 60);
      notificationsUpdated = true;
    }
    if (Array.isArray(params.auditLogs) && params.auditLogs.length > 0) {
      const filteredIncoming = this.filterAuditLogsByTombstones(params.auditLogs);
      if (filteredIncoming.length > 0) {
        const currentLogs = this.filterAuditLogsByTombstones(this.state.auditLogs || []);
        const merged = mergeAuditLogs(
          currentLogs,
          filteredIncoming,
          MAX_AUDIT_LOG_ENTRIES
        );
        const existingRaw = this.state.auditLogs || [];
        let changedAudit = merged.length !== existingRaw.length;
        if (!changedAudit) {
          for (let i = 0; i < merged.length; i++) {
            if (
              merged[i]?.id !== existingRaw[i]?.id ||
              merged[i]?.createdAt !== existingRaw[i]?.createdAt
            ) {
              changedAudit = true;
              break;
            }
          }
        }
        if (changedAudit) {
          this.state.auditLogs = merged;
          auditLogsUpdated = true;
        }
      }
    }
    if (params.sheetsConfig !== undefined) {
      this.state.sheetsConfig = params.sheetsConfig ?? null;
      sheetsConfigUpdated = true;
    }

    const changed =
      productsUpdated ||
      customersUpdated ||
      quotationsUpdated ||
      backordersUpdated ||
      categoryRulesUpdated ||
      usersUpdated ||
      notificationsUpdated ||
      auditLogsUpdated ||
      sheetsConfigUpdated;

    if (changed) {
      this.persist();
    }

    return {
      changed,
      productsUpdated,
      customersUpdated,
      quotationsUpdated,
      backordersUpdated,
      categoryRulesUpdated,
      usersUpdated,
      notificationsUpdated,
      auditLogsUpdated,
      sheetsConfigUpdated,
    };
  }

  private resolveAuditActor(actorUsername: string) {
    const clean = String(actorUsername || '').trim();
    const safeUser = clean ? this.getSafeUserByUsername(clean) : null;
    if (safeUser) {
      return {
        username: safeUser.username,
        name: safeUser.name,
        role: safeUser.role,
      };
    }
    const rawUser = clean
      ? this.state.users.find((u) => u.username.trim().toLowerCase() === clean.toLowerCase())
      : undefined;
    return {
      username: rawUser?.username || clean || 'system',
      name: rawUser?.name || clean || 'system',
      role: rawUser ? normalizeRoleName(rawUser.role) : ('Admin' as UserRole),
    };
  }

  private filterAuditLogsByTombstones(list: readonly AuditLogEntry[]): AuditLogEntry[] {
    const deletedSet = new Set(this.state.deletedAuditLogIds || []);
    const clearedAt = this.state.auditLogsClearedAt;
    return list.filter((item) => {
      if (!item || !item.id) return false;
      if (deletedSet.has(item.id)) return false;
      if (clearedAt && item.createdAt && String(item.createdAt) <= clearedAt) return false;
      return true;
    });
  }

  public addAuditLog(entry: AuditLogEntry | null | undefined): AuditLogEntry | null {
    if (!entry || !entry.id) return null;
    if ((this.state.deletedAuditLogIds || []).includes(entry.id)) {
      return null;
    }
    const current = this.state.auditLogs || [];
    if (current.some((item) => item.id === entry.id)) {
      return null;
    }
    this.state.auditLogs = [entry, ...current].slice(0, MAX_AUDIT_LOG_ENTRIES);
    this.persist();
    return entry;
  }

  public getAuditLogs(): AuditLogEntry[] {
    return [...(this.state.auditLogs || [])];
  }

  public clearAuditLogs(): AuditLogEntry[] {
    let maxMs = Date.now();
    for (const item of this.state.auditLogs || []) {
      const parsed = item?.createdAt ? Date.parse(item.createdAt) : NaN;
      if (Number.isFinite(parsed) && parsed > maxMs) {
        maxMs = parsed;
      }
    }
    this.state.auditLogs = [];
    this.state.auditLogsClearedAt = new Date(maxMs).toISOString();
    this.state.deletedAuditLogIds = [];
    this.persist();
    return [];
  }

  public deleteAuditLog(id: string): AuditLogEntry[] {
    const cleanId = String(id || '').trim();
    if (!cleanId) return this.getAuditLogs();
    this.state.auditLogs = (this.state.auditLogs || []).filter((item) => item.id !== cleanId);
    const existingDeleted = this.state.deletedAuditLogIds || [];
    if (!existingDeleted.includes(cleanId)) {
      this.state.deletedAuditLogIds = [...existingDeleted, cleanId].slice(-2000);
    }
    this.persist();
    return [...this.state.auditLogs];
  }

  public getSnapshot() {
    return {
      products: [...this.state.products],
      customers: [...this.state.customers],
      quotations: [...this.state.quotations],
      backorders: [...(this.state.backorders || [])],
      categoryRules: [...(this.state.categoryRules || [])],
      notifications: [...this.state.notifications],
      auditLogs: [...(this.state.auditLogs || [])],
      sheetsConfig: this.state.sheetsConfig ?? null,
    };
  }

  public addNotification(params: {
    id?: string;
    createdAt?: string;
    category: NotificationCategory;
    action: RealtimeNotification['action'];
    title: string;
    message: string;
    actor: string;
    targetId?: string;
    targetOwnerUsername?: string;
    targetCreatedBy?: string;
  }): RealtimeNotification {
    const rawActor = String(params.actor || '').trim();
    const matchedUser = rawActor
      ? this.state.users.find(
          (u) =>
            u.username.trim().toLowerCase() === rawActor.toLowerCase() ||
            u.name.trim().toLowerCase() === rawActor.toLowerCase()
        )
      : undefined;
    const displayActor = matchedUser?.name?.trim() || rawActor;
    let displayMessage = String(params.message || '');
    if (
      rawActor &&
      displayActor &&
      rawActor.toLowerCase() !== displayActor.toLowerCase() &&
      displayMessage.toLowerCase().startsWith(rawActor.toLowerCase())
    ) {
      const after = displayMessage.slice(rawActor.length);
      if (!after || /^[\s:：,\-]/.test(after)) {
        displayMessage = `${displayActor}${after}`;
      }
    }

    const explicitId = typeof params.id === 'string' ? params.id.trim() : '';
    const existing = explicitId
      ? this.state.notifications.find((n) => n.id === explicitId)
      : undefined;
    if (existing) {
      return existing;
    }

    const cleanTargetOwner = String(params.targetOwnerUsername || '').trim();
    const cleanTargetCreator = String(params.targetCreatedBy || '').trim();

    const notif: RealtimeNotification = {
      id: explicitId || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: params.category,
      action: params.action,
      title: params.title,
      message: displayMessage,
      actor: displayActor,
      targetId: params.targetId,
      ...(cleanTargetOwner ? { targetOwnerUsername: cleanTargetOwner } : {}),
      ...(cleanTargetCreator ? { targetCreatedBy: cleanTargetCreator } : {}),
      createdAt:
        typeof params.createdAt === 'string' && !Number.isNaN(Date.parse(params.createdAt))
          ? params.createdAt
          : new Date().toISOString(),
      readBy: [],
    };
    this.state.notifications = [notif, ...this.state.notifications].slice(0, 60);
    this.persist();
    return notif;
  }

  public markAllNotificationsRead(username: string): RealtimeNotification[] {
    const uKey = String(username || '').trim().toLowerCase();
    if (!uKey) return this.state.notifications;
    this.state.notifications = this.state.notifications.map((n) =>
      n.readBy.includes(uKey) ? n : { ...n, readBy: [...n.readBy, uKey] }
    );
    this.persist();
    return [...this.state.notifications];
  }

  public markNotificationRead(
    notificationId: string,
    username: string
  ): RealtimeNotification[] {
    const uKey = String(username || '').trim().toLowerCase();
    const targetId = String(notificationId || '').trim();
    if (!uKey || !targetId) return this.state.notifications;
    this.state.notifications = this.state.notifications.map((n) =>
      n.id !== targetId || n.readBy.includes(uKey)
        ? n
        : { ...n, readBy: [...n.readBy, uKey] }
    );
    this.persist();
    return [...this.state.notifications];
  }

  public deleteNotification(notificationId: string): RealtimeNotification[] {
    const targetId = String(notificationId || '').trim();
    if (!targetId) return [...this.state.notifications];
    const next = this.state.notifications.filter((n) => n.id !== targetId);
    if (next.length !== this.state.notifications.length) {
      this.state.notifications = next;
      this.persist();
    }
    return [...this.state.notifications];
  }

  public clearNotifications(): RealtimeNotification[] {
    this.state.notifications = [];
    this.persist();
    return [];
  }

  // Products
  public addProduct(
    input: Partial<Product>,
    actorUsername: string
  ): { success: true; product: Product } | { success: false; message: string } {
    const code = String(input.code || '').trim();
    const name = String(input.name || '').trim();
    if (!code || !name) {
      return { success: false, message: 'กรุณาระบุรหัสสินค้าและชื่อสินค้าให้ครบถ้วน' };
    }
    let price = 0;
    if (input.price !== undefined && input.price !== null && String(input.price).trim() !== '') {
      const parsedPrice = Number(String(input.price).replace(/,/g, '').trim());
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return { success: false, message: 'ราคาสินค้าต้องเป็นตัวเลขที่ไม่ติดลบ' };
      }
      price = parsedPrice;
    }
    const category = detectCategoryCode(code, name, input.category || '');
    const product: Product = {
      id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code,
      name,
      pkg: String(input.pkg || '-').trim() || '-',
      unit: String(input.unit || 'ชิ้น').trim() || 'ชิ้น',
      price: Math.round(price * 100) / 100,
      discount: normalizeDiscountColumn(input.discount),
      cashPercent: normalizeCashPercentColumn(input.cashPercent),
      note: String(input.note || '-').trim() || '-',
      category,
      updatedAt: new Date().toISOString(),
    };
    this.state.products.push(product);
    this.persist();
    this.addNotification({
      category: 'product',
      action: 'created',
      title: 'เพิ่มสินค้าใหม่',
      message: `${actorUsername} เพิ่มสินค้า [${product.code}] ${product.name}`,
      actor: actorUsername,
      targetId: product.id,
    });
    return { success: true, product };
  }

  public updateProduct(
    id: string,
    input: Partial<Product>,
    actorUsername: string
  ): { success: true; product: Product } | { success: false; message: string } {
    const idx = this.state.products.findIndex((p) => p.id === id);
    if (idx < 0) {
      return { success: false, message: 'ไม่พบรายการสินค้าที่ต้องการแก้ไข' };
    }
    const existing = this.state.products[idx];
    const code = String(input.code ?? existing.code).trim();
    const name = String(input.name ?? existing.name).trim();
    if (!code || !name) {
      return { success: false, message: 'กรุณาระบุรหัสสินค้าและชื่อสินค้าให้ครบถ้วน' };
    }
    let price = existing.price;
    if (input.price !== undefined) {
      const rawPrice = String(input.price ?? '').replace(/,/g, '').trim();
      if (rawPrice === '') {
        return { success: false, message: 'กรุณาระบุราคาสินค้าให้ถูกต้อง' };
      }
      const parsedPrice = Number(rawPrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return { success: false, message: 'ราคาสินค้าต้องเป็นตัวเลขที่ไม่ติดลบ' };
      }
      price = parsedPrice;
    }

    const updated: Product = {
      ...existing,
      code,
      name,
      pkg: String(input.pkg ?? existing.pkg).trim() || '-',
      unit: String(input.unit ?? existing.unit).trim() || 'ชิ้น',
      price: Math.round(price * 100) / 100,
      discount:
        input.discount !== undefined
          ? normalizeDiscountColumn(input.discount)
          : existing.discount,
      cashPercent:
        input.cashPercent !== undefined
          ? normalizeCashPercentColumn(input.cashPercent)
          : existing.cashPercent,
      note: String(input.note ?? existing.note).trim() || '-',
      category: detectCategoryCode(code, name, input.category || ''),
      updatedAt: new Date().toISOString(),
    };

    this.state.products[idx] = updated;
    const priceAudit = buildProductPriceAuditEntry({
      before: existing,
      after: updated,
      actor: this.resolveAuditActor(actorUsername),
    });
    if (priceAudit) {
      this.addAuditLog(priceAudit);
    }
    this.persist();
    this.addNotification({
      category: 'product',
      action: 'updated',
      title: 'อัปเดตรายการสินค้า',
      message: `${actorUsername} แก้ไขข้อมูลสินค้า [${updated.code}] ${updated.name}`,
      actor: actorUsername,
      targetId: updated.id,
    });
    return { success: true, product: updated };
  }

  public deleteProduct(
    id: string,
    actorUsername: string
  ): { success: true } | { success: false; message: string } {
    const target = this.state.products.find((p) => p.id === id);
    if (!target) {
      return { success: false, message: 'ไม่พบรายการสินค้าที่ต้องการลบ' };
    }
    this.state.products = this.state.products.filter((p) => p.id !== id);
    this.persist();
    this.addNotification({
      category: 'product',
      action: 'deleted',
      title: 'ลบรายการสินค้า',
      message: `${actorUsername} ลบสินค้า [${target.code}] ${target.name}`,
      actor: actorUsername,
      targetId: id,
    });
    return { success: true };
  }

  // Customers
  public upsertCustomer(
    input: Partial<Customer>,
    actorUsername: string,
    silentNotification = false,
    options?: { syncQuotationsMode?: CustomerQuotationSyncMode }
  ):
    | {
        success: true;
        customer: Customer;
        ownerChanged?: boolean;
        updatedQuotationsCount?: number;
        updatedBackordersCount?: number;
        syncedQuotationsCount?: number;
        quotations?: QuotationRecord[];
        backorders?: BackorderRecord[];
      }
    | { success: false; message: string; forbidden?: boolean } {
    const code = String(input.code || '').trim();
    const name = String(input.name || '').trim();
    if (!name && !code) {
      return { success: false, message: 'กรุณาระบุชื่อลูกค้าหรือรหัสลูกค้า' };
    }

    const actor = this.resolveActorIdentity(actorUsername);
    const existingIdx = this.state.customers.findIndex((c) => {
      if (input.id && c.id === input.id) return true;
      if (code && c.code.toLowerCase() === code.toLowerCase()) return true;
      if (name && c.name.toLowerCase() === name.toLowerCase()) return true;
      return false;
    });

    const isUpdate = existingIdx >= 0;
    const base = isUpdate ? this.state.customers[existingIdx] : null;
    if (isUpdate && base && isSaleRole(actor.role) && !canEditCustomer(actor, base)) {
      return {
        success: false,
        forbidden: true,
        message: 'ไม่มีสิทธิ์แก้ไขข้อมูลลูกค้าของพนักงานขายท่านอื่น หรือลูกค้าที่ยังไม่มีผู้รับผิดชอบ',
      };
    }

    let nextOwnerUsername: string | undefined;
    if (isUpdate && base) {
      if (isSaleRole(actor.role)) {
        nextOwnerUsername = base.ownerUsername;
      } else if (input.ownerUsername !== undefined) {
        const requestedOwner = String(input.ownerUsername ?? '').trim();
        if (!requestedOwner) {
          nextOwnerUsername = undefined;
        } else if (!silentNotification) {
          const matchedUser = this.state.users.find(
            (u) => u.username.trim().toLowerCase() === requestedOwner.toLowerCase()
          );
          if (!matchedUser) {
            return {
              success: false,
              message: `ไม่พบบัญชีผู้ใช้งาน "${requestedOwner}" ในระบบ`,
            };
          }
          nextOwnerUsername = matchedUser.username;
        } else {
          nextOwnerUsername = this.resolveCanonicalOwnerUsername(requestedOwner);
        }
      } else {
        nextOwnerUsername = base.ownerUsername;
      }
    } else {
      if (isSaleRole(actor.role)) {
        nextOwnerUsername = actor.username;
      } else if (input.ownerUsername !== undefined) {
        const requestedOwner = String(input.ownerUsername ?? '').trim();
        if (!requestedOwner) {
          nextOwnerUsername = undefined;
        } else if (!silentNotification) {
          const matchedUser = this.state.users.find(
            (u) => u.username.trim().toLowerCase() === requestedOwner.toLowerCase()
          );
          if (!matchedUser) {
            return {
              success: false,
              message: `ไม่พบบัญชีผู้ใช้งาน "${requestedOwner}" ในระบบ`,
            };
          }
          nextOwnerUsername = matchedUser.username;
        } else {
          nextOwnerUsername = this.resolveCanonicalOwnerUsername(requestedOwner);
        }
      } else {
        nextOwnerUsername = undefined;
      }
    }

    let generatedCode = '';
    if (!code && !base?.code) {
      const used = new Set(this.state.customers.map((c) => c.code.trim().toUpperCase()));
      let n = this.state.customers.length + 1;
      generatedCode = `CUST-${String(n).padStart(3, '0')}`;
      while (used.has(generatedCode.toUpperCase())) {
        n += 1;
        generatedCode = `CUST-${String(n).padStart(3, '0')}`;
      }
    }
    const nextCode = code || base?.code || generatedCode;

    const pickField = (incoming: unknown, existingVal: string | undefined): string => {
      if (silentNotification) {
        const cleaned = String(incoming ?? '').trim();
        return cleaned || String(existingVal ?? '').trim();
      }
      return String(incoming ?? existingVal ?? '').trim();
    };

    const nowIso = new Date().toISOString();
    const record: Customer = {
      id: base?.id || `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: nextCode,
      name: name || base?.name || nextCode,
      branch: pickField(input.branch, base?.branch),
      address: pickField(input.address, base?.address),
      taxId: pickField(input.taxId, base?.taxId),
      phone: pickField(input.phone, base?.phone),
      shipping: pickField(input.shipping, base?.shipping),
      paymentTerm: normalizePaymentTermValue(input.paymentTerm ?? base?.paymentTerm ?? '30'),
      ...(nextOwnerUsername ? { ownerUsername: nextOwnerUsername } : {}),
      updatedAt: nowIso,
    };

    if (isUpdate) {
      this.state.customers[existingIdx] = record;
    } else {
      this.state.customers.unshift(record);
    }

    const prevOwnerKey = String(base?.ownerUsername || '').trim().toLowerCase();
    const nextOwnerKey = String(record.ownerUsername || '').trim().toLowerCase();
    const ownerChanged =
      !silentNotification &&
      isUpdate &&
      Boolean(base) &&
      !isSaleRole(actor.role) &&
      prevOwnerKey !== nextOwnerKey;

    const rawSyncMode = options?.syncQuotationsMode;
    const syncQuotationsMode: CustomerQuotationSyncMode =
      silentNotification || !isUpdate || !base
        ? 'none'
        : rawSyncMode === 'none' || rawSyncMode === 'fill_and_changed' || rawSyncMode === 'overwrite'
          ? rawSyncMode
          : 'fill_and_changed';

    let updatedQuotationsCount = 0;
    let updatedBackordersCount = 0;
    let syncedQuotationsCount = 0;
    if ((ownerChanged || syncQuotationsMode !== 'none') && base) {
      const matchTargets = [base, record];
      this.state.quotations = this.state.quotations.map((q) => {
        const belongs = matchTargets.some((cust) => doesRecordBelongToCustomer(q, cust));
        if (!belongs) return q;

        let nextQ: QuotationRecord = q;
        let dirty = false;

        if (syncQuotationsMode !== 'none') {
          const synced = syncCustomerFieldsToQuotation(nextQ, base, record, syncQuotationsMode);
          if (synced.changed) {
            nextQ = synced.quotation;
            syncedQuotationsCount += 1;
            dirty = true;
          }
        }

        if (ownerChanged) {
          nextQ = { ...nextQ };
          if (record.ownerUsername) {
            nextQ.ownerUsername = record.ownerUsername;
          } else {
            delete nextQ.ownerUsername;
          }
          updatedQuotationsCount += 1;
          dirty = true;
        }

        if (dirty) {
          nextQ = { ...nextQ, updatedAt: nowIso };
        }
        return nextQ;
      });

      if (ownerChanged) {
        this.state.backorders = (this.state.backorders || []).map((b) => {
          const belongs = matchTargets.some((cust) => doesRecordBelongToCustomer(b, cust));
          if (!belongs) return b;
          const nextB: BackorderRecord = { ...b, updatedAt: nowIso };
          if (record.ownerUsername) {
            nextB.ownerUsername = record.ownerUsername;
          } else {
            delete nextB.ownerUsername;
          }
          updatedBackordersCount += 1;
          return nextB;
        });
      }
    }

    if (!silentNotification && base) {
      const termAudit = buildCustomerPaymentTermAuditEntry({
        beforeCustomer: base,
        afterCustomer: record,
        actor: this.resolveAuditActor(actorUsername),
      });
      if (termAudit) {
        this.addAuditLog(termAudit);
      }
    }

    this.persist();
    if (!silentNotification) {
      const parts: string[] = [];
      if (ownerChanged && (updatedQuotationsCount > 0 || updatedBackordersCount > 0)) {
        parts.push(
          `ย้ายใบเสนอราคา ${updatedQuotationsCount} ใบ, ค้างส่ง ${updatedBackordersCount} รายการ ไปยัง ${record.ownerUsername || 'ยังไม่ระบุ'}`
        );
      } else if (ownerChanged) {
        parts.push(`เปลี่ยนผู้รับผิดชอบเป็น ${record.ownerUsername || 'ยังไม่ระบุ'}`);
      }
      if (syncedQuotationsCount > 0) {
        parts.push(`อัปเดตข้อมูลลูกค้าในใบเสนอราคา ${syncedQuotationsCount} ใบ`);
      }
      const movedSuffix = parts.length > 0 ? ` (${parts.join(', ')})` : '';
      this.addNotification({
        category: 'customer',
        action: isUpdate ? 'updated' : 'created',
        title: isUpdate ? 'อัปเดตข้อมูลลูกค้า' : 'เพิ่มลูกค้าใหม่',
        message: `${actorUsername} ${isUpdate ? 'แก้ไข' : 'เพิ่ม'}ลูกค้า [${record.code}] ${record.name}${movedSuffix}`,
        actor: actorUsername,
        targetId: record.id,
        targetOwnerUsername: record.ownerUsername,
      });
    }
    const quotesTouched = ownerChanged || syncedQuotationsCount > 0;
    return {
      success: true,
      customer: record,
      ...(ownerChanged
        ? {
            ownerChanged: true,
            updatedQuotationsCount,
            updatedBackordersCount,
            backorders: [...(this.state.backorders || [])],
          }
        : {}),
      ...(syncedQuotationsCount > 0 ? { syncedQuotationsCount } : {}),
      ...(quotesTouched ? { quotations: [...this.state.quotations] } : {}),
    };
  }

  public bulkAssignCustomerOwners(params: {
    customerIds: string[];
    ownerUsername: string;
    actorUsername: string;
  }): BulkAssignCustomerOwnerResult & { forbidden?: boolean } {
    const actor = this.resolveActorIdentity(params.actorUsername);
    if (!canAssignCustomerOwners(actor.role)) {
      return {
        success: false,
        forbidden: true,
        assignedCount: 0,
        updatedQuotationsCount: 0,
        updatedBackordersCount: 0,
        ownerUsername: '',
        message: 'เฉพาะ Admin หรือ Super Admin เท่านั้นที่กำหนดผู้รับผิดชอบลูกค้าได้',
      };
    }

    const idSet = new Set(
      (Array.isArray(params.customerIds) ? params.customerIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    );
    if (idSet.size === 0) {
      return {
        success: false,
        assignedCount: 0,
        updatedQuotationsCount: 0,
        updatedBackordersCount: 0,
        ownerUsername: '',
        message: 'กรุณาเลือกลูกค้าอย่างน้อย 1 รายการ',
      };
    }

    const requestedOwner = String(params.ownerUsername || '').trim();
    let canonicalOwner: string | undefined;
    if (requestedOwner) {
      const matchedUser = this.state.users.find(
        (u) => u.username.trim().toLowerCase() === requestedOwner.toLowerCase()
      );
      if (!matchedUser) {
        return {
          success: false,
          assignedCount: 0,
          updatedQuotationsCount: 0,
          updatedBackordersCount: 0,
          ownerUsername: requestedOwner,
          message: `ไม่พบบัญชีผู้ใช้งาน "${requestedOwner}" ในระบบ`,
        };
      }
      canonicalOwner = matchedUser.username;
    }

    const now = new Date().toISOString();
    const matchedCustomers: Customer[] = [];

    this.state.customers = this.state.customers.map((c) => {
      if (!idSet.has(c.id)) return c;
      const updated: Customer = { ...c, updatedAt: now };
      if (canonicalOwner) {
        updated.ownerUsername = canonicalOwner;
      } else {
        delete updated.ownerUsername;
      }
      matchedCustomers.push(updated);
      return updated;
    });

    if (matchedCustomers.length === 0) {
      return {
        success: false,
        assignedCount: 0,
        updatedQuotationsCount: 0,
        updatedBackordersCount: 0,
        ownerUsername: canonicalOwner || '',
        message: 'ไม่พบลูกค้าที่เลือกในระบบ',
      };
    }

    let updatedQuotationsCount = 0;
    this.state.quotations = this.state.quotations.map((q) => {
      const belongs = matchedCustomers.some((cust) => doesRecordBelongToCustomer(q, cust));
      if (!belongs) return q;
      const nextQ: QuotationRecord = { ...q, updatedAt: now };
      if (canonicalOwner) {
        nextQ.ownerUsername = canonicalOwner;
      } else {
        delete nextQ.ownerUsername;
      }
      updatedQuotationsCount += 1;
      return nextQ;
    });

    let updatedBackordersCount = 0;
    this.state.backorders = (this.state.backorders || []).map((b) => {
      const belongs = matchedCustomers.some((cust) => doesRecordBelongToCustomer(b, cust));
      if (!belongs) return b;
      const nextB: BackorderRecord = { ...b, updatedAt: now };
      if (canonicalOwner) {
        nextB.ownerUsername = canonicalOwner;
      } else {
        delete nextB.ownerUsername;
      }
      updatedBackordersCount += 1;
      return nextB;
    });

    this.persist();
    const ownerLabel = canonicalOwner || 'ไม่ระบุเจ้าของ (เห็นเฉพาะ Admin)';
    this.addNotification({
      category: 'customer',
      action: 'updated',
      title: 'กำหนดผู้รับผิดชอบลูกค้า',
      message: `${actor.username} ย้ายลูกค้า ${matchedCustomers.length} ราย (พร้อมใบเสนอราคา ${updatedQuotationsCount} ใบ, ค้างส่ง ${updatedBackordersCount} รายการ) ไปยัง ${ownerLabel}`,
      actor: actor.username,
      targetId: matchedCustomers[0]?.id,
      targetOwnerUsername: canonicalOwner,
    });

    return {
      success: true,
      assignedCount: matchedCustomers.length,
      updatedQuotationsCount,
      updatedBackordersCount,
      ownerUsername: canonicalOwner || '',
      customers: [...this.state.customers],
      quotations: [...this.state.quotations],
      backorders: [...(this.state.backorders || [])],
    };
  }

  public deleteCustomer(
    id: string,
    actorUsername: string
  ): { success: true } | { success: false; message: string } {
    const target = this.state.customers.find((c) => c.id === id);
    if (!target) {
      return { success: false, message: 'ไม่พบข้อมูลลูกค้าที่ต้องการลบ' };
    }
    this.state.customers = this.state.customers.filter((c) => c.id !== id);
    this.persist();
    this.addNotification({
      category: 'customer',
      action: 'deleted',
      title: 'ลบข้อมูลลูกค้า',
      message: `${actorUsername} ลบลูกค้า [${target.code}] ${target.name}`,
      actor: actorUsername,
      targetId: id,
      targetOwnerUsername: target.ownerUsername,
    });
    return { success: true };
  }

  // Quotations
  public getNextQuoteNumber(): string {
    return getNextQuoteNumber(this.state.quotations.map((q) => q.quoteNumber));
  }

  public saveQuotation(
    input: Partial<QuotationRecord>,
    actorUsername: string,
    options: { expectNew?: boolean } = {}
  ):
    | { success: true; quotation: QuotationRecord }
    | {
        success: false;
        message: string;
        conflict?: boolean;
        forbidden?: boolean;
        nextQuoteNumber?: string;
      } {
    const quoteNumber = String(input.quoteNumber || '').trim();
    const customerName = String(input.customerName || '').trim();
    if (!quoteNumber || !customerName) {
      return {
        success: false,
        message: 'กรุณาระบุเลขที่ใบเสนอราคาและชื่อลูกค้าให้ครบถ้วน',
      };
    }

    const actor = this.resolveActorIdentity(actorUsername);
    const items = Array.isArray(input.items)
      ? input.items.map((it) => ({
          ...it,
          qty: parseQtyValue(it.qty),
          customPrice: Math.max(0, Number(it.customPrice) || 0),
          customDiscount: normalizeDiscountColumn(it.customDiscount),
          cashPercent: normalizeCashPercentColumn(it.cashPercent),
          itemDiscVal: Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0)),
        }))
      : [];

    const existingIdx = this.state.quotations.findIndex(
      (q) => q.quoteNumber === quoteNumber
    );
    const isUpdate = existingIdx >= 0;

    if (options.expectNew && isUpdate) {
      const nextQuoteNumber = this.getNextQuoteNumber();
      return {
        success: false,
        conflict: true,
        nextQuoteNumber,
        message: `เลขที่ใบเสนอราคา ${quoteNumber} ถูกใช้งานไปแล้ว ระบบได้อัปเดตเป็นเลขที่ ${nextQuoteNumber} ให้แล้ว กรุณากดบันทึกอีกครั้ง`,
      };
    }

    const actorUser = this.getSafeUserByUsername(actorUsername);
    const existingQuote = isUpdate ? this.state.quotations[existingIdx] : null;
    const existingCustomerBefore = resolveCustomerByReference(this.state.customers, {
      customerId: String(input.customerId || '').trim(),
      customerName,
    });

    if (isSaleRole(actor.role)) {
      if (existingQuote && !canEditQuotation(actor, existingQuote, this.state.customers)) {
        return {
          success: false,
          forbidden: true,
          message: 'ไม่มีสิทธิ์แก้ไขใบเสนอราคาของพนักงานขายท่านอื่น',
        };
      }
      if (existingCustomerBefore && !canViewCustomer(actor, existingCustomerBefore)) {
        return {
          success: false,
          forbidden: true,
          message: 'ไม่มีสิทธิ์ใช้ข้อมูลลูกค้าของพนักงานขายท่านอื่น หรือลูกค้าที่ยังไม่มีผู้รับผิดชอบ',
        };
      }
    }

    // createdBy is recorded once on creation and never overwritten on edit
    const resolvedCreatedBy = isUpdate
      ? existingQuote?.createdBy
        ? String(existingQuote.createdBy).trim()
        : undefined
      : actor.username;

    let resolvedOwnerUsername: string | undefined;
    if (isSaleRole(actor.role)) {
      resolvedOwnerUsername =
        existingCustomerBefore?.ownerUsername ||
        existingQuote?.ownerUsername ||
        actor.username;
    } else if (existingCustomerBefore?.ownerUsername) {
      resolvedOwnerUsername = existingCustomerBefore.ownerUsername;
    } else if (input.ownerUsername !== undefined) {
      resolvedOwnerUsername = this.resolveCanonicalOwnerUsername(input.ownerUsername);
    } else {
      resolvedOwnerUsername = existingQuote?.ownerUsername;
    }

    const actorDisplayName =
      actorUser && actorUser.role !== 'Super Admin'
        ? String(actorUser.name || actorUser.username || '').trim()
        : '';
    const actorPhone =
      actorUser && actorUser.role !== 'Super Admin'
        ? String(actorUser.phone || '').trim()
        : '';

    const resolvedSalesContact = existingQuote
      ? String(existingQuote.salesContact || '').trim()
      : actorDisplayName;
    const resolvedSalesPhone = existingQuote
      ? String(
          existingQuote.salesPhone ||
            (actorDisplayName && resolvedSalesContact === actorDisplayName ? actorPhone : '') ||
            input.salesPhone ||
            ''
        ).trim()
      : actorPhone;

    const rawPaymentTermInput =
      input.paymentTerm !== undefined ? String(input.paymentTerm).trim() : '30';

    const includeVat = Boolean(input.includeVat);
    const computedGrandTotal =
      items.length > 0
        ? calculateQuotationTotals(items, includeVat).grandTotal
        : 0;

    const record: QuotationRecord = {
      quoteNumber,
      date:
        String(input.date || '').trim() ||
        new Date().toLocaleDateString('th-TH', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }),
      customerId: String(input.customerId || '').trim(),
      customerName,
      customerBranch: String(input.customerBranch || '').trim(),
      customerAddress: String(input.customerAddress || '').trim(),
      customerTaxId: String(input.customerTaxId || '').trim(),
      customerContact: String(input.customerContact || '').trim(),
      customerShipping: String(input.customerShipping || '').trim(),
      validDays: normalizeValidDaysValue(String(input.validDays || '30').trim() || '30'),
      paymentTerm: normalizePaymentTermValue(rawPaymentTermInput !== '' ? rawPaymentTermInput : '30'),
      note: String(input.note || '').trim(),
      internalNote: String(input.internalNote || '').trim(),
      includeVat,
      grandTotal: Math.round(computedGrandTotal * 100) / 100,
      items,
      ...(resolvedSalesContact ? { salesContact: resolvedSalesContact } : {}),
      ...(resolvedSalesPhone ? { salesPhone: resolvedSalesPhone } : {}),
      ...(resolvedOwnerUsername ? { ownerUsername: resolvedOwnerUsername } : {}),
      ...(resolvedCreatedBy ? { createdBy: resolvedCreatedBy } : {}),
      updatedBy: actorUsername,
      updatedAt: new Date().toISOString(),
    };

    const auditActor = this.resolveAuditActor(actorUsername);
    const quoteTermAudit =
      isUpdate && existingQuote
        ? buildPaymentTermAuditEntry({
            targetType: 'quotation',
            targetId: record.quoteNumber,
            targetLabel: `${record.quoteNumber} · ${record.customerName}`,
            beforeTerm: existingQuote.paymentTerm,
            afterTerm: record.paymentTerm,
            customerName: record.customerName,
            actor: auditActor,
          })
        : null;
    if (quoteTermAudit) {
      this.addAuditLog(quoteTermAudit);
    } else if (existingCustomerBefore) {
      const custTermAudit = buildCustomerPaymentTermAuditEntry({
        beforeCustomer: existingCustomerBefore,
        afterCustomer: {
          ...existingCustomerBefore,
          paymentTerm: record.paymentTerm,
        },
        quoteNumber: record.quoteNumber,
        actor: auditActor,
      });
      if (custTermAudit) {
        this.addAuditLog(custTermAudit);
      }
    }

    if (isUpdate) {
      this.state.quotations[existingIdx] = record;
    } else {
      this.state.quotations.unshift(record);
    }

    // Auto-upsert customer silently (new customers created by Sale belong to that Sale; existing keep owner)
    this.upsertCustomer(
      {
        code: record.customerId,
        name: record.customerName,
        branch: record.customerBranch,
        address: record.customerAddress,
        taxId: record.customerTaxId,
        phone: record.customerContact,
        shipping: record.customerShipping,
        paymentTerm: record.paymentTerm,
        ...(existingCustomerBefore ? {} : resolvedOwnerUsername ? { ownerUsername: resolvedOwnerUsername } : {}),
      },
      actorUsername,
      true
    );

    this.persist();
    this.addNotification({
      category: 'quotation',
      action: isUpdate ? 'updated' : 'created',
      title: isUpdate ? 'แก้ไขใบเสนอราคา' : 'สร้างใบเสนอราคาใหม่',
      message: `${actorUsername} ${isUpdate ? 'บันทึกการแก้ไข' : 'บันทึก'} ${record.quoteNumber} สำหรับ ${record.customerName} (${record.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} ฿)`,
      actor: actorUsername,
      targetId: record.quoteNumber,
      targetOwnerUsername: record.ownerUsername,
      targetCreatedBy: record.createdBy,
    });

    return { success: true, quotation: record };
  }

  public deleteQuotation(
    quoteNumber: string,
    actorUsername: string
  ): { success: true } | { success: false; message: string; forbidden?: boolean } {
    const target = this.state.quotations.find((q) => q.quoteNumber === quoteNumber);
    if (!target) {
      return { success: false, message: `ไม่พบใบเสนอราคาเลขที่ ${quoteNumber}` };
    }
    const actor = this.resolveActorIdentity(actorUsername);
    if (!canDeleteQuotation(actor, target, this.state.customers)) {
      return {
        success: false,
        forbidden: true,
        message: 'ไม่มีสิทธิ์ลบใบเสนอราคาของพนักงานขายท่านอื่น',
      };
    }
    this.addAuditLog(
      buildQuotationDeleteAuditEntry({
        quotation: target,
        actor: this.resolveAuditActor(actorUsername),
      })
    );
    this.state.quotations = this.state.quotations.filter(
      (q) => q.quoteNumber !== quoteNumber
    );
    this.persist();
    this.addNotification({
      category: 'quotation',
      action: 'deleted',
      title: 'ลบใบเสนอราคา',
      message: `${actorUsername} ลบใบเสนอราคา ${target.quoteNumber} (${target.customerName})`,
      actor: actorUsername,
      targetId: quoteNumber,
      targetOwnerUsername: target.ownerUsername,
      targetCreatedBy: target.createdBy,
    });
    return { success: true };
  }

  // Backorders (Super Admin & Admin only)
  public saveBackorder(
    input: Partial<BackorderRecord>,
    actorUsername: string
  ): { success: true; backorder: BackorderRecord } | { success: false; message: string } {
    const customerName = String(input.customerName || '').trim();
    if (!customerName) {
      return {
        success: false,
        message: 'กรุณาระบุชื่อลูกค้าให้ครบถ้วน',
      };
    }

    const rawDate = String(input.date || '').trim();
    const normalizedDate = toIsoDateInputValue(rawDate) || rawDate || getTodayIsoDate();

    const items: BackorderItem[] = Array.isArray(input.items)
      ? input.items.map((it, idx) => {
          const itemDelivery = String(it.deliveryDate || '').trim();
          return {
            id: String(it.id || `bo-item-${Date.now()}-${idx + 1}`),
            productId: String(it.productId || it.id || `prod-${idx + 1}`),
            code: String(it.code || '-').trim() || '-',
            name: String(it.name || '-').trim() || '-',
            pkg: String(it.pkg || '-').trim() || '-',
            unit: String(it.unit || 'ชิ้น').trim() || 'ชิ้น',
            basePrice: Math.max(0, Number(it.basePrice ?? it.customPrice) || 0),
            customPrice: Math.max(0, Number(it.customPrice) || 0),
            qty: parseQtyValue(it.qty ?? 1),
            customDiscount: normalizeDiscountColumn(it.customDiscount),
            itemDiscVal: Math.min(100, Math.max(0, Number(it.itemDiscVal) || 0)),
            statusMode:
              it.statusMode === 'free' || it.statusMode === 'dash'
                ? it.statusMode
                : 'normal',
            includeCash: Boolean(it.includeCash),
            cashPercent: normalizeCashPercentColumn(it.cashPercent),
            note: String(it.note || '-').trim() || '-',
            deliveryDate:
              toIsoDateInputValue(itemDelivery) || itemDelivery || normalizedDate,
          };
        })
      : [];

    if (items.length === 0) {
      return {
        success: false,
        message: 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ',
      };
    }

    const list = this.state.backorders || [];
    const requestedId = String(input.id || '').trim();
    const existingIdx = requestedId ? list.findIndex((b) => b.id === requestedId) : -1;
    const isUpdate = existingIdx >= 0;
    const recordId = isUpdate ? list[existingIdx].id : requestedId || buildBackorderId();

    const existingImages = isUpdate ? list[existingIdx].images : undefined;
    const nextImages =
      input.images !== undefined
        ? sanitizeBackorderImages(input.images)
        : existingImages && existingImages.length > 0
          ? sanitizeBackorderImages(existingImages)
          : undefined;

    const matchedCustomer = resolveCustomerByReference(this.state.customers, {
      customerId: String(input.customerId || '').trim(),
      customerName,
    });
    const resolvedBackorderOwner =
      input.ownerUsername !== undefined
        ? this.resolveCanonicalOwnerUsername(input.ownerUsername)
        : matchedCustomer?.ownerUsername || (isUpdate ? list[existingIdx].ownerUsername : undefined);

    const record: BackorderRecord = {
      id: recordId,
      date: normalizedDate,
      poNumber: String(input.poNumber || '').trim(),
      customerId: String(input.customerId || '').trim(),
      customerName,
      ...(String(input.customerBranch || '').trim()
        ? { customerBranch: String(input.customerBranch || '').trim() }
        : {}),
      customerAddress: String(input.customerAddress || '').trim(),
      customerShipping: String(input.customerShipping || '').trim(),
      grandTotal: computeBackorderGrandTotal(items),
      items,
      note: String(input.note || '').trim(),
      ...(nextImages !== undefined ? { images: nextImages } : {}),
      status: String(input.status || '').trim() || 'ค้างส่ง',
      ...(resolvedBackorderOwner ? { ownerUsername: resolvedBackorderOwner } : {}),
      updatedBy: actorUsername,
      updatedAt: new Date().toISOString(),
    };

    if (isUpdate) {
      list[existingIdx] = record;
    } else {
      list.unshift(record);
    }
    this.state.backorders = list;
    this.persist();
    this.addNotification({
      category: 'backorder',
      action: isUpdate ? 'updated' : 'created',
      title: isUpdate ? 'แก้ไขรายการค้างส่ง' : 'บันทึกรายการค้างส่งใหม่',
      message: `${actorUsername} ${isUpdate ? 'แก้ไข' : 'บันทึก'}รายการค้างส่ง ${record.customerName}${record.poNumber ? ` (PO: ${record.poNumber})` : ''} จำนวน ${items.length} รายการ`,
      actor: actorUsername,
      targetId: record.id,
      targetOwnerUsername: record.ownerUsername,
    });

    return { success: true, backorder: record };
  }

  public deleteBackorder(
    id: string,
    actorUsername: string
  ): { success: true } | { success: false; message: string } {
    const list = this.state.backorders || [];
    const target = list.find((b) => b.id === id);
    if (!target) {
      return { success: false, message: `ไม่พบรายการค้างส่งรหัส ${id}` };
    }
    this.addAuditLog(
      buildBackorderDeleteAuditEntry({
        backorder: target,
        actor: this.resolveAuditActor(actorUsername),
      })
    );
    this.state.backorders = list.filter((b) => b.id !== id);
    this.persist();
    this.addNotification({
      category: 'backorder',
      action: 'deleted',
      title: 'ลบรายการค้างส่ง',
      message: `${actorUsername} ลบรายการค้างส่ง ${target.customerName}${target.poNumber ? ` (PO: ${target.poNumber})` : ''}`,
      actor: actorUsername,
      targetId: id,
      targetOwnerUsername: target.ownerUsername,
    });
    return { success: true };
  }

  // Users
  public saveUser(
    input: Partial<UserAccount>,
    actorUsername: string
  ): { success: true; user: UserAccount } | { success: false; message: string } {
    const username = String(input.username || '').trim();
    const password = String(input.password || '').trim();
    const name = String(input.name || '').trim();
    const role = normalizeRoleName(input.role);
    const status = input.status === 'Inactive' ? 'Inactive' : 'Active';

    const existingIdx = input.id
      ? this.state.users.findIndex((u) => u.id === input.id)
      : -1;

    if (!username || !name || (existingIdx < 0 && !password)) {
      return {
        success: false,
        message: 'กรุณากรอก Username, Password และชื่อ-นามสกุลให้ครบถ้วน',
      };
    }

    if (password && !isPasswordHash(password) && password.length < 8) {
      return {
        success: false,
        message: 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร',
      };
    }

    const dup = this.state.users.find(
      (u) =>
        u.username.toLowerCase() === username.toLowerCase() && u.id !== input.id
    );
    if (dup) {
      return {
        success: false,
        message: `Username "${username}" มีอยู่ในระบบแล้ว`,
      };
    }

    const isUpdate = existingIdx >= 0;
    const base = isUpdate ? this.state.users[existingIdx] : null;
    if (
      base &&
      base.role === 'Super Admin' &&
      base.status === 'Active' &&
      (role !== 'Super Admin' || status !== 'Active')
    ) {
      const hasOtherActiveSuperAdmin = this.state.users.some(
        (u) => u.id !== base.id && u.role === 'Super Admin' && u.status === 'Active'
      );
      if (!hasOtherActiveSuperAdmin) {
        return {
          success: false,
          message: 'ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี',
        };
      }
    }
    const nextPassword = password
      ? isPasswordHash(password)
        ? password
        : hashPassword(password)
      : base?.password || '';
    const prevVersion =
      base && typeof base.tokenVersion === 'number' && Number.isFinite(base.tokenVersion)
        ? Math.max(1, Math.floor(base.tokenVersion))
        : 1;
    const shouldInvalidateSessions =
      isUpdate &&
      (Boolean(password) ||
        role !== normalizeRoleName(base?.role) ||
        (status === 'Inactive' && base?.status !== 'Inactive'));
    const saved: UserAccount = {
      id: base?.id || `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username,
      password: nextPassword,
      role,
      name,
      phone: String(input.phone !== undefined ? input.phone : base?.phone || '').trim(),
      status,
      tokenVersion: shouldInvalidateSessions ? prevVersion + 1 : prevVersion,
      updatedAt: new Date().toISOString(),
    };

    if (isUpdate) {
      this.state.users[existingIdx] = saved;
    } else {
      this.state.users.push(saved);
    }

    this.persist();
    this.addNotification({
      category: 'user',
      action: isUpdate ? 'updated' : 'created',
      title: isUpdate ? 'อัปเดตบัญชีผู้ใช้งาน' : 'เพิ่มผู้ใช้งานใหม่',
      message: `${actorUsername} ${isUpdate ? 'แก้ไข' : 'เพิ่ม'}บัญชี ${saved.username} (${saved.role} · ${saved.status})`,
      actor: actorUsername,
      targetId: saved.id,
    });

    return { success: true, user: saved };
  }

  public deleteUser(
    id: string,
    actorUsername: string
  ): { success: true } | { success: false; message: string } {
    const target = this.state.users.find((u) => u.id === id);
    if (!target) {
      return { success: false, message: 'ไม่พบบัญชีผู้ใช้งานที่ต้องการลบ' };
    }
    if (target.username.toLowerCase() === actorUsername.toLowerCase()) {
      return { success: false, message: 'ไม่สามารถลบบัญชีที่กำลังเข้าสู่ระบบอยู่ได้' };
    }
    if (target.role === 'Super Admin' && target.status === 'Active') {
      const hasOtherActiveSuperAdmin = this.state.users.some(
        (u) => u.id !== target.id && u.role === 'Super Admin' && u.status === 'Active'
      );
      if (!hasOtherActiveSuperAdmin) {
        return {
          success: false,
          message: 'ต้องมี Super Admin ที่ใช้งานได้เหลืออย่างน้อย 1 บัญชี',
        };
      }
    }
    this.state.users = this.state.users.filter((u) => u.id !== id);
    this.persist();
    this.addNotification({
      category: 'user',
      action: 'deleted',
      title: 'ลบบัญชีผู้ใช้งาน',
      message: `${actorUsername} ลบบัญชี ${target.username}`,
      actor: actorUsername,
      targetId: id,
    });
    return { success: true };
  }

  public getSheetsConfig(): SheetsSyncConfig | null {
    return this.state.sheetsConfig ?? null;
  }

  public setSheetsConfig(config: SheetsSyncConfig | null): SheetsSyncConfig | null {
    this.state.sheetsConfig = config;
    this.persist();
    return this.state.sheetsConfig;
  }

  public applySheetsPull(params: {
    products?: Product[];
    customers?: Customer[];
    quotations?: QuotationRecord[];
    backorders?: BackorderRecord[];
    categoryRules?: CategoryRuleItem[];
    users?: UserAccount[];
    summary: string;
    actorUsername: string;
  }): {
    productsUpdated: boolean;
    customersUpdated: boolean;
    quotationsUpdated: boolean;
    backordersUpdated: boolean;
    categoryRulesUpdated: boolean;
    usersUpdated: boolean;
    auditLogsUpdated: boolean;
    notification: RealtimeNotification;
  } {
    let productsUpdated = false;
    let customersUpdated = false;
    let quotationsUpdated = false;
    let backordersUpdated = false;
    let categoryRulesUpdated = false;
    let usersUpdated = false;
    let auditLogsUpdated = false;

    if (params.products && params.products.length > 0) {
      const mergedProducts = params.products;
      const sheetPriceAudits = buildProductPriceAuditEntriesFromSheetDiff({
        beforeProducts: this.state.products,
        afterProducts: mergedProducts,
        actor: {
          username: 'google-sheets',
          name: 'Google Sheets',
          role: 'Admin',
        },
      });
      this.state.products = mergedProducts;
      productsUpdated = true;
      if (sheetPriceAudits.length > 0) {
        const existing = this.filterAuditLogsByTombstones(this.state.auditLogs || []);
        this.state.auditLogs = mergeAuditLogs(existing, sheetPriceAudits);
        auditLogsUpdated = true;
      }
    }
    if (params.customers) {
      this.state.customers = params.customers;
      customersUpdated = true;
    }
    if (params.quotations) {
      this.state.quotations = mergeQuotationsPreservingOmittedInternalNote(
        this.state.quotations,
        params.quotations
      );
      quotationsUpdated = true;
    }
    if (params.backorders) {
      this.state.backorders = mergeBackordersPreservingOmittedImages(
        this.state.backorders || [],
        params.backorders
      );
      backordersUpdated = true;
    }
    if (params.categoryRules) {
      this.state.categoryRules = params.categoryRules;
      categoryRulesUpdated = true;
    }
    if (params.users && params.users.length > 0) {
      this.state.users = params.users.map((u) => {
        const existing = this.state.users.find(
          (eu) => eu.username.trim().toLowerCase() === String(u.username || '').trim().toLowerCase()
        );
        const rawPwd = typeof u.password === 'string' ? u.password.trim() : '';
        let nextPwd = existing?.password || '';
        if (rawPwd) {
          if (isPasswordHash(rawPwd)) {
            nextPwd = rawPwd;
          } else if (existing?.password && verifyPassword(rawPwd, existing.password)) {
            nextPwd = existing.password;
          } else {
            nextPwd = hashPassword(rawPwd);
          }
        }
        const nextRole = normalizeRoleName(u.role);
        const nextStatus = u.status === 'Inactive' ? 'Inactive' : 'Active';
        const prevVer =
          existing && typeof existing.tokenVersion === 'number' && Number.isFinite(existing.tokenVersion)
            ? Math.max(1, Math.floor(existing.tokenVersion))
            : 1;
        const bumped =
          Boolean(existing) &&
          (nextPwd !== (existing?.password || '') ||
            nextRole !== normalizeRoleName(existing?.role) ||
            (nextStatus === 'Inactive' && existing?.status !== 'Inactive'));
        return {
          ...u,
          role: nextRole,
          status: nextStatus,
          password: nextPwd,
          tokenVersion: bumped ? prevVer + 1 : prevVer,
        };
      });
      usersUpdated = true;
    }

    this.persist();
    const notification = this.addNotification({
      category: 'system',
      action: 'updated',
      title: 'ซิงค์ข้อมูลจาก Google Sheets',
      message: `${params.actorUsername}: ${params.summary}`,
      actor: params.actorUsername,
    });

    return {
      productsUpdated,
      customersUpdated,
      quotationsUpdated,
      backordersUpdated,
      categoryRulesUpdated,
      usersUpdated,
      auditLogsUpdated,
      notification,
    };
  }

  public importProductsFromCsv(
    csvText: string,
    actorUsername: string
  ): { success: true; count: number; notification: RealtimeNotification } | { success: false; message: string } {
    const parsed = parsePriceListCsv(csvText, new Date().toISOString());
    if (parsed.length === 0) {
      return {
        success: false,
        message: 'ไม่พบข้อมูลสินค้าที่ถูกต้องในไฟล์ CSV กรุณาตรวจสอบหัวตาราง (รหัสสินค้า, ชื่อสินค้า, ราคา)',
      };
    }
    this.state.products = parsed;
    this.persist();
    const notification = this.addNotification({
      category: 'product',
      action: 'updated',
      title: 'นำเข้าข้อมูล Price List จาก CSV',
      message: `${actorUsername} นำเข้าสินค้า ${parsed.length.toLocaleString('en-US')} รายการเรียบร้อยแล้ว`,
      actor: actorUsername,
    });
    return { success: true, count: parsed.length, notification };
  }

  public importBundledCsvProducts(
    actorUsername: string
  ): { success: true; count: number; notification: RealtimeNotification } | { success: false; message: string } {
    if (!fs.existsSync(DEFAULT_CSV_PATH)) {
      return { success: false, message: 'ไม่พบไฟล์ Price List ตั้งต้นบนเซิร์ฟเวอร์' };
    }
    const raw = fs.readFileSync(DEFAULT_CSV_PATH, 'utf8');
    return this.importProductsFromCsv(raw, actorUsername);
  }
}

export const store = new DataStore();
