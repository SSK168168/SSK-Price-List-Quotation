export type UserRole = 'Super Admin' | 'Admin' | 'Sale';
export type UserStatus = 'Active' | 'Inactive';
export type CategoryCode = 'HARDWARE' | 'CONSTRUCTION' | 'TOOLS' | (string & {});
export type QuotationStatusMode = 'normal' | 'free' | 'dash';

export type PageId =
  | 'home'
  | 'products'
  | 'quotation'
  | 'history'
  | 'customers'
  | 'backorders'
  | 'backorder-records'
  | 'users'
  | 'audit-log'
  | 'guide';

export interface UserAccount {
  id: string;
  username: string;
  password?: string;
  role: UserRole;
  name: string;
  phone?: string;
  status: UserStatus;
  tokenVersion?: number;
  updatedAt?: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  pkg: string;
  unit: string;
  price: number;
  discount: string;
  cashPercent: string;
  note: string;
  category: CategoryCode;
  updatedAt: string;
}

export interface AssignableUserOption {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  status: UserStatus;
}

export interface BulkAssignCustomerOwnerResult {
  success: boolean;
  assignedCount: number;
  updatedQuotationsCount: number;
  updatedBackordersCount: number;
  ownerUsername: string;
  customers?: Customer[];
  quotations?: QuotationRecord[];
  backorders?: BackorderRecord[];
  message?: string;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  branch?: string;
  address: string;
  taxId: string;
  phone: string;
  shipping: string;
  paymentTerm: string;
  ownerUsername?: string;
  updatedAt: string;
}

export interface QuotationItem {
  id: string;
  productId: string;
  code: string;
  name: string;
  pkg: string;
  unit: string;
  basePrice: number;
  customPrice: number;
  qty: number;
  customDiscount: string;
  itemDiscVal: number;
  statusMode: QuotationStatusMode;
  includeCash: boolean;
  cashPercent: string;
  note: string;
}

export interface QuotationRecord {
  quoteNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  customerBranch?: string;
  customerAddress: string;
  customerTaxId: string;
  customerContact: string;
  customerShipping: string;
  validDays: string;
  paymentTerm: string;
  note: string;
  internalNote?: string;
  includeVat: boolean;
  grandTotal: number;
  items: QuotationItem[];
  salesContact?: string;
  salesPhone?: string;
  ownerUsername?: string;
  createdBy?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface QuotationDraft {
  quoteNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  customerBranch?: string;
  customerAddress: string;
  customerTaxId: string;
  customerContact: string;
  customerShipping: string;
  validDays: string;
  paymentTerm: string;
  salesContact?: string;
  salesPhone?: string;
  note: string;
  internalNote?: string;
  includeVat: boolean;
  items: QuotationItem[];
}

export interface BackorderItem extends QuotationItem {
  deliveryDate?: string;
}

export interface BackorderRecord {
  id: string;
  date: string;
  poNumber: string;
  customerId: string;
  customerName: string;
  customerBranch?: string;
  customerAddress: string;
  customerShipping: string;
  grandTotal: number;
  items: BackorderItem[];
  note: string;
  images?: string[];
  status?: string;
  ownerUsername?: string;
  updatedBy?: string;
  updatedAt: string;
}

export type NotificationCategory =
  | 'product'
  | 'quotation'
  | 'backorder'
  | 'customer'
  | 'user'
  | 'system';

export interface RealtimeNotification {
  id: string;
  category: NotificationCategory;
  action: 'created' | 'updated' | 'deleted' | 'status' | 'info';
  title: string;
  message: string;
  actor: string;
  targetId?: string;
  targetOwnerUsername?: string;
  targetCreatedBy?: string;
  createdAt: string;
  readBy: string[];
}

export interface ActiveUserPresence {
  username: string;
  name: string;
  role: UserRole;
  connectedAt: string;
}

export interface SheetsTabMapping {
  products: string;
  quotations: string;
  customers: string;
  users: string;
  backorders?: string;
  backorderImages?: string;
  categoryRules?: string;
}

export interface ServiceAccountPublicStatus {
  configured: boolean;
  clientEmail: string | null;
  mode?: 'service-account' | 'oauth' | 'gas';
  webAppUrl?: string | null;
}

export interface SheetsSyncConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  tabMapping: SheetsTabMapping;
  availableTabs: string[];
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
  lastSyncDirection: 'sheets-to-app' | 'app-to-sheets' | 'init' | null;
  lastSyncSummary: string | null;
  lastError: string | null;
}

export interface CategoryRuleItem {
  id: string;
  name: string;
  description?: string;
  prefix?: string;
  keywords?: string;
  code?: string;
  sortOrder?: number;
}

export type AuditLogCategory =
  | 'product_price'
  | 'payment_term'
  | 'quotation_delete'
  | 'backorder_delete';

export interface AuditLogItemSummary {
  code: string;
  name: string;
  qty: number;
  unit: string;
  price: number;
  discount?: string;
  statusMode?: QuotationStatusMode;
  lineTotal?: number;
}

export interface AuditLogEntry {
  id: string;
  category: AuditLogCategory;
  action: 'updated' | 'deleted';
  targetType: 'product' | 'customer' | 'quotation' | 'backorder';
  targetId: string;
  targetLabel: string;
  summary: string;
  actorUsername: string;
  actorName: string;
  actorRole: UserRole;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  itemsPreview?: AuditLogItemSummary[];
  createdAt: string;
}

export interface DatabaseState {
  schemaVersion?: number;
  products: Product[];
  customers: Customer[];
  quotations: QuotationRecord[];
  backorders?: BackorderRecord[];
  categoryRules?: CategoryRuleItem[];
  users: UserAccount[];
  notifications: RealtimeNotification[];
  auditLogs?: AuditLogEntry[];
  deletedAuditLogIds?: string[];
  auditLogsClearedAt?: string;
  sheetsConfig?: SheetsSyncConfig | null;
}

export type ServerWsMessage =
  | {
      type: 'snapshot';
      payload: {
        products: Product[];
        customers: Customer[];
        quotations: QuotationRecord[];
        backorders?: BackorderRecord[];
        categoryRules?: CategoryRuleItem[];
        notifications: RealtimeNotification[];
        auditLogs?: AuditLogEntry[];
        assignableUsers?: AssignableUserOption[];
        onlineUsers: ActiveUserPresence[];
        sheetsConfig: SheetsSyncConfig | null;
      };
    }
  | { type: 'products:updated'; payload: Product[] }
  | { type: 'customers:updated'; payload: Customer[] }
  | { type: 'quotations:updated'; payload: QuotationRecord[] }
  | { type: 'backorders:updated'; payload: BackorderRecord[] }
  | { type: 'categoryRules:updated'; payload: CategoryRuleItem[] }
  | { type: 'users:updated'; payload: UserAccount[] }
  | { type: 'assignableUsers:updated'; payload: AssignableUserOption[] }
  | { type: 'notification:new'; payload: RealtimeNotification }
  | { type: 'notifications:updated'; payload: RealtimeNotification[] }
  | { type: 'auditLogs:updated'; payload: AuditLogEntry[] }
  | { type: 'presence:updated'; payload: ActiveUserPresence[] }
  | { type: 'sheets:status'; payload: SheetsSyncConfig | null };

export interface SyncEntityHashes {
  products?: string;
  customers?: string;
  quotations?: string;
  backorders?: string;
  categoryRules?: string;
  users?: string;
  notifications?: string;
  auditLogs?: string;
}
