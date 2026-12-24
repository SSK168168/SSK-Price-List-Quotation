import type { Language } from './i18n.ts';
import type { UserRole } from './types.ts';

export interface LocalizedText {
  th: string;
  en: string;
}

export interface GuideStep {
  id: string;
  title: LocalizedText;
  description: LocalizedText;
  details: LocalizedText[];
  tip?: LocalizedText;
  allowedRoles?: readonly UserRole[];
}

export interface GuidePermissionRow {
  feature: LocalizedText;
  users: LocalizedText;
  admin: LocalizedText;
  superAdmin: LocalizedText;
  allowedRoles?: readonly UserRole[];
}

export interface GuideReferenceRow {
  syntax: LocalizedText;
  meaning: LocalizedText;
  example: LocalizedText;
}

export interface GuideReferenceTable {
  title: LocalizedText;
  columns: [LocalizedText, LocalizedText, LocalizedText];
  rows: GuideReferenceRow[];
}

export interface GuideChapter {
  id: string;
  title: LocalizedText;
  shortTitle: LocalizedText;
  summary: LocalizedText;
  allowedRoles: readonly UserRole[];
  kind: 'steps' | 'sample';
  permissionTable?: GuidePermissionRow[];
  referenceTables?: GuideReferenceTable[];
  steps: GuideStep[];
  notes?: Array<{
    text: LocalizedText;
    tone: 'info' | 'warning';
    allowedRoles?: readonly UserRole[];
  }>;
}

const ALL_ROLES: readonly UserRole[] = ['Super Admin', 'Admin', 'Sale'];
const ADMIN_ROLES: readonly UserRole[] = ['Super Admin', 'Admin'];
const SUPER_ADMIN_ONLY: readonly UserRole[] = ['Super Admin'];

export function pickText(text: LocalizedText, lang: Language): string {
  return lang === 'en' ? text.en : text.th;
}

export const GUIDE_CHAPTERS: readonly GuideChapter[] = [
  // 1. Overview & Role Permissions
  {
    id: 'overview',
    title: {
      th: 'เริ่มต้นใช้งาน เมนู และสิทธิ์เข้าถึง',
      en: 'Getting Started, Navigation & Role Permissions',
    },
    shortTitle: {
      th: 'เริ่มต้น & สิทธิ์',
      en: 'Start & Roles',
    },
    summary: {
      th: 'ภาพรวมหน้าหลัก โครงสร้างเมนูทั้งคอมพิวเตอร์และมือถือ ปุ่มลัดค้นหาคำสั่ง และตารางสิทธิ์ครบทุกฟีเจอร์ตามระดับบัญชีของคุณ',
      en: 'Complete overview of the Home dashboard, desktop/mobile navigation, Command Palette, and permission matrix for your account role',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    permissionTable: [
      {
        feature: { th: 'หน้าหลัก (Home)', en: 'Home Dashboard' },
        users: { th: 'ดูภาพรวม กิจกรรมล่าสุด และทางลัด', en: 'Summary, recent activity & shortcuts' },
        admin: { th: 'ดูภาพรวมทั้งหมด', en: 'Full overview' },
        superAdmin: { th: 'ดูภาพรวมทั้งหมด', en: 'Full overview' },
      },
      {
        feature: { th: 'รายการสินค้า (Price List)', en: 'Price List' },
        users: { th: 'ค้นหา ดูรายละเอียด และเลือกเข้าใบเสนอราคา', en: 'Search, inspect & select for quote' },
        admin: { th: 'เพิ่ม / แก้ไข / ลบสินค้า (พร้อม Undo)', en: 'Add / Edit / Delete (with Undo)' },
        superAdmin: { th: 'เพิ่ม / แก้ไข / ลบสินค้า (พร้อม Undo)', en: 'Add / Edit / Delete (with Undo)' },
      },
      {
        feature: { th: 'สร้างใบเสนอราคา & บันทึกร่างอัตโนมัติ', en: 'Quotation Builder & Auto-save Draft' },
        users: { th: 'สร้าง / แก้ไข / บันทึกร่าง / แชร์ / ส่งออก', en: 'Build / Edit / Draft / Share / Export' },
        admin: { th: 'สร้าง / แก้ไข / บันทึกร่าง / แชร์ / ส่งออก', en: 'Build / Edit / Draft / Share / Export' },
        superAdmin: { th: 'สร้าง / แก้ไข / บันทึกร่าง / แชร์ / ส่งออก', en: 'Build / Edit / Draft / Share / Export' },
      },
      {
        feature: { th: 'โปรโมชั่น บังคับแพ็ก และหมายเหตุสีส้ม', en: 'Promos, Mandatory Packs & Stock Alerts' },
        users: { th: 'คำนวณอัตโนมัติ & แจ้งเตือนครบ', en: 'Automatic rules & alerts' },
        admin: { th: 'คำนวณอัตโนมัติ & แจ้งเตือนครบ', en: 'Automatic rules & alerts' },
        superAdmin: { th: 'คำนวณอัตโนมัติ & แจ้งเตือนครบ', en: 'Automatic rules & alerts' },
      },
      {
        feature: { th: 'หมายเหตุภายใน (ไม่แสดงใน A4)', en: 'Internal Notes (Excluded from A4)' },
        users: { th: 'บันทึก / ค้นหา / ดูในหน้าประวัติ', en: 'Write / Search / View in History' },
        admin: { th: 'บันทึก / ค้นหา / ดูในหน้าประวัติ', en: 'Write / Search / View in History' },
        superAdmin: { th: 'บันทึก / ค้นหา / ดูในหน้าประวัติ', en: 'Write / Search / View in History' },
      },
      {
        feature: { th: 'ค้นหาอัจฉริยะ (จำราคาล่าสุดลูกค้า)', en: 'Smart Search (Customer Last Price)' },
        users: { th: 'ไม่มีสิทธิ์เข้าถึง', en: 'No access' },
        admin: { th: 'จำราคาขายล่าสุดและเปิดดูประวัติเทียบได้', en: 'Remembers last price & history modal' },
        superAdmin: { th: 'จำราคาขายล่าสุดและเปิดดูประวัติเทียบได้', en: 'Remembers last price & history modal' },
        allowedRoles: ADMIN_ROLES,
      },
      {
        feature: { th: 'ประวัติใบเสนอราคา', en: 'Quotation History' },
        users: { th: 'ค้นหา / ดู / แก้ไข / ทำซ้ำ / แชร์ซ้ำ', en: 'Search / View / Edit / Duplicate' },
        admin: { th: '+ แปลงเป็นรายการค้างส่ง / ลบ (Undo)', en: '+ Convert to backorder / Delete' },
        superAdmin: { th: '+ แปลงเป็นรายการค้างส่ง / ลบ (Undo)', en: '+ Convert to backorder / Delete' },
      },
      {
        feature: { th: 'ฐานข้อมูลลูกค้า', en: 'Customer Directory' },
        users: { th: 'เพิ่ม / แก้ไข / เริ่มใบเสนอราคา', en: 'Add / Edit / Start quote' },
        admin: { th: '+ ลบข้อมูลลูกค้า (Undo)', en: '+ Delete customer (Undo)' },
        superAdmin: { th: '+ ลบข้อมูลลูกค้า (Undo)', en: '+ Delete customer (Undo)' },
      },
      {
        feature: { th: 'บันทึกรายการค้างส่ง', en: 'Backorder Entry' },
        users: { th: 'ไม่มีสิทธิ์เข้าถึง', en: 'No access' },
        admin: { th: 'บันทึกและแก้ไขรายการค้างส่ง', en: 'Create & edit backorders' },
        superAdmin: { th: 'บันทึกและแก้ไขรายการค้างส่ง', en: 'Create & edit backorders' },
        allowedRoles: ADMIN_ROLES,
      },
      {
        feature: { th: 'ข้อมูลค้างส่งและรูปภาพ', en: 'Backorder Records & Images' },
        users: { th: 'ดูรายละเอียดและขยายรูปภาพ (อ่านอย่างเดียว)', en: 'Browse & zoom photos (read-only)' },
        admin: { th: 'ดู / เพิ่ม-ลบรูป (สูงสุด 6 รูป) / แก้ไข / ลบ', en: 'View / Photos (max 6) / Edit / Delete' },
        superAdmin: { th: 'ดู / เพิ่ม-ลบรูป (สูงสุด 6 รูป) / แก้ไข / ลบ', en: 'View / Photos (max 6) / Edit / Delete' },
      },
      {
        feature: { th: 'ซิงค์ Google Sheets', en: 'Google Sheets Sync' },
        users: { th: 'ดูสถานะและเวลาอัปเดตล่าสุด', en: 'View status & last updated time' },
        admin: { th: 'เชื่อมต่อ / ดึง-ส่งข้อมูล (ยกเว้นแท็บผู้ใช้)', en: 'Connect / Pull-Push (no Users tab)' },
        superAdmin: { th: 'เชื่อมต่อ / ดึง-ส่งข้อมูลครบทุกแท็บรวม Users', en: 'Full sync including Users tab' },
      },
      {
        feature: { th: 'ประวัติการแก้ไขย้อนหลัง (Audit Log)', en: 'Audit Log History' },
        users: { th: 'เข้าดูและค้นหาได้ทั้งหมด (อ่านอย่างเดียว)', en: 'View & search all logs (read-only)' },
        admin: { th: 'เข้าดูและค้นหาได้ทั้งหมด (อ่านอย่างเดียว)', en: 'View & search all logs (read-only)' },
        superAdmin: { th: 'ดู ค้นหา และลบรายรายการ / ล้างประวัติได้', en: 'View, search & delete/clear logs' },
      },
      {
        feature: { th: 'จัดการผู้ใช้งานระบบ', en: 'User Management' },
        users: { th: 'ไม่มีสิทธิ์เข้าถึง', en: 'No access' },
        admin: { th: 'ไม่มีสิทธิ์เข้าถึง', en: 'No access' },
        superAdmin: { th: 'เพิ่ม / แก้ไข / เปิด-ปิด / ลบบัญชี', en: 'Add / Edit / Toggle / Delete users' },
        allowedRoles: SUPER_ADMIN_ONLY,
      },
    ],
    steps: [
      {
        id: 'overview-login',
        title: {
          th: 'เข้าสู่ระบบและทำความรู้จักหน้าหลัก (Home)',
          en: 'Sign In & Read the Home Dashboard',
        },
        description: {
          th: 'เมื่อเข้าสู่ระบบด้วย Username และ Password สำเร็จ ระบบจะแสดงข้อมูลสรุปสดตามสิทธิ์บัญชีของคุณทันที',
          en: 'Once signed in with your Username and Password, the Home Dashboard loads live data tailored to your role.',
        },
        details: [
          {
            th: 'การ์ดส่วนบนแสดงกิจกรรมล่าสุดตามลำดับเวลาจริง ถัดลงมาเป็นสรุปรายการค้างส่งและทางลัดไปยังหน้าที่ใช้งานบ่อย',
            en: 'Top cards highlight recent activity, followed by backorder summaries and quick action shortcuts.',
          },
          {
            th: 'แผนภูมิสัดส่วนจำนวนสินค้าแยกตามหมวดหมู่ด้านล่าง สามารถคลิกหมวดใดก็ได้เพื่อกระโดดไปกรองรายการสินค้าในหมวดนั้นทันที',
            en: 'Click any category in the product breakdown chart at the bottom to jump directly to a filtered Price List.',
          },
          {
            th: 'ชื่อบัญชีผู้ใช้งานที่เข้าสู่ระบบอยู่จะแสดงด้านล่างเมนูข้าง (คอมพิวเตอร์/แท็บเล็ต) หรือในเมนู "เพิ่มเติม" (มือถือ)',
            en: 'Your active username and role appear at the bottom of the sidebar (desktop/tablet) or inside the More menu (mobile).',
          },
          {
            th: 'กรณีมีการเปลี่ยนแปลงข้อมูลจากทีมงานคนอื่น หน้าจอจะอัปเดตอัตโนมัติแบบเรียลไทม์โดยไม่ต้องกดรีเฟรช',
            en: 'Updates made by teammates synchronize to your screen in real time without manually reloading.',
          },
        ],
      },
      {
        id: 'overview-nav',
        title: {
          th: 'การสลับหน้าทำงานและกลับหน้าหลักอย่างรวดเร็ว',
          en: 'Switching Workspaces & Returning Home',
        },
        description: {
          th: 'เลือกเมนูได้จากแถบด้านซ้ายบนคอมพิวเตอร์/แท็บเล็ต หรือแถบเมนูล่างบนมือถือ',
          en: 'Navigate via the left sidebar on desktop/tablet or the bottom tab bar on mobile phones.',
        },
        details: [
          {
            th: 'คลิกที่โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ มุมซ้ายบนได้จากทุกหน้าเพื่อกลับสู่หน้าหลักทันที',
            en: 'Tap the SSK logo in the top-left corner from any screen to return straight to Home.',
          },
          {
            th: 'กด Ctrl+K (Windows) หรือ Cmd+K (Mac) เพื่อเปิดเมนูค้นหาคำสั่งด่วน (Command Palette) สลับหน้า สั่งซิงค์ หรือเปิดคู่มือได้ทันทีโดยไม่ต้องจับเมาส์',
            en: 'Press Ctrl+K (Windows) or Cmd+K (Mac) to open the Command Palette for instant navigation, syncing, or opening this guide.',
          },
          {
            th: 'ปุ่มสลับภาษา TH / EN และโหมดสว่าง / มืด อยู่บริเวณมุมขวาบน (หรือเมนูเพิ่มเติมบนมือถือ) และระบบจะจำค่าที่คุณเลือกไว้',
            en: 'Switch TH / EN language and Light / Dark mode from the top-right header (or More menu on mobile); preferences are remembered.',
          },
        ],
        tip: {
          th: 'หากติดตั้งเป็นเว็บแอป (PWA) สามารถกดปุ่ม "ติดตั้งแอป" ที่แถบบนเพื่อใช้งานเต็มจอเหมือนแอปแท้และรับแจ้งเตือนพื้นหลังได้',
          en: 'Click "Install App" in the header to install the PWA for full-screen access and background notifications.',
        },
      },
      {
        id: 'overview-sync-badge',
        title: {
          th: 'การอ่านสถานะอัปเดตล่าสุดและไอคอนกระดิ่งแจ้งเตือน',
          en: 'Reading Sync Status & Notification Bell',
        },
        description: {
          th: 'มุมขวาบนแสดงเวลาที่ข้อมูลซิงค์สำเร็จล่าสุด พร้อมปุ่มซิงค์ด้วยตนเองและกระดิ่งแจ้งเตือนเรียลไทม์',
          en: 'The top bar shows your last sync timestamp, a manual Sync button, and the real-time notification bell.',
        },
        details: [
          {
            th: 'ปุ่ม "ซิงค์" ใช้กดดึง/ตรวจสอบข้อมูลล่าสุดทันทีเมื่อจำเป็น (หรือดึงหน้าจอลงแล้วปล่อยบนมือถือ)',
            en: 'Click "Sync" to force a fresh check anytime (or pull down to refresh on mobile).',
          },
          {
            th: 'ตัวเลขสีแดงบนกระดิ่งบอกจำนวนแจ้งเตือนที่ยังไม่ได้อ่าน คลิกเพื่อเปิดดูรายละเอียดและกดล้างรายการได้',
            en: 'The badge on the bell icon counts unread alerts; click to review or clear notifications.',
          },
        ],
      },
    ],
  },

  // 2. Price List
  {
    id: 'products',
    title: {
      th: 'รายการสินค้า (Price List) และการเลือกสินค้า',
      en: 'Price List & Product Selection',
    },
    shortTitle: {
      th: 'รายการสินค้า',
      en: 'Price List',
    },
    summary: {
      th: 'วิธีค้นหาสินค้าหลายหมื่นรายการอย่างรวดเร็ว ดูหมายเหตุและเงื่อนไขแพ็ก เลือกสินค้าส่งเข้าใบเสนอราคา และจัดการข้อมูลสินค้าสำหรับผู้ดูแล',
      en: 'Fast searching across the catalog, inspecting pack rules and notes, sending items to quotations, and admin CRUD management',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'products-search',
        title: {
          th: 'ค้นหา กรองหมวดหมู่ และเปิดดูรายละเอียดสินค้า',
          en: 'Search, Filter Categories & Inspect Details',
        },
        description: {
          th: 'ใช้ช่องค้นหาด้านบนร่วมกับตัวกรองหมวดหมู่เพื่อเจาะจงรหัสสินค้า ชื่อ หรือสเปกที่ต้องการ',
          en: 'Combine the search field with category filters to locate exact SKUs, names, or specifications.',
        },
        details: [
          {
            th: 'พิมพ์รหัสสินค้าหรือคำสำคัญในชื่อสินค้า ระบบจะกรองรายการให้แบบทันที',
            en: 'Type a product code or keyword to filter results instantly.',
          },
          {
            th: 'กดปุ่มกากบาท (X) ด้านขวาในช่องค้นหา หรือกดปุ่ม Esc เพื่อล้างคำค้นกลับไปดูรายการทั้งหมดในคลิกเดียว',
            en: 'Click the clear (X) button inside the search box or press Esc to reset the filter immediately.',
          },
          {
            th: 'บนคอมพิวเตอร์ ใช้ปุ่มลูกศรขึ้น/ลง (↑ ↓) เลื่อนเลือกแถว และกด Enter เพื่อเลือกสินค้าได้',
            en: 'On desktop, use Arrow Up/Down keys to highlight rows and press Enter to select.',
          },
          {
            th: 'คลิกที่ชื่อหรือรหัสสินค้าเพื่อเปิดหน้าต่างรายละเอียดดูขนาดบรรจุ (pkg) ส่วนลดหลัก เงินสด และหมายเหตุเต็มก่อนเสนอราคา',
            en: 'Click any product row to open its full detail modal showing packaging, main discount, cash %, and complete notes.',
          },
        ],
      },
      {
        id: 'products-select',
        title: {
          th: 'ติ๊กเลือกสินค้าส่งเข้าหน้าใบเสนอราคา',
          en: 'Select Products & Send to Quotation',
        },
        description: {
          th: 'ติ๊กถูกหน้ารายการสินค้าที่ต้องการทีละหลายรายการ แล้วสลับไปหน้า "ใบเสนอราคา"',
          en: 'Check multiple items in the list, then open the Quotation page to price them together.',
        },
        details: [
          {
            th: 'จำนวนสินค้าที่เลือกไว้จะขึ้นเป็นตัวเลขป้ายกำกับอยู่ข้างเมนู "ใบเสนอราคา"',
            en: 'The count of selected items displays as a badge next to the Quotation menu item.',
          },
          {
            th: 'เมื่อสินค้าถูกเพิ่มลงใบเสนอราคา หากมีกฎบังคับขายยกแพ็ก/ไม่แบ่ง ระบบจะใส่จำนวนเริ่มต้น = 1 แพ็กให้อัตโนมัติ',
            en: 'Items with mandatory pack selling rules automatically initialize at 1 full pack when added.',
          },
          {
            th: 'หากสินค้ามีหมายเหตุสำคัญ เช่น "ของหมด" หรือ "ไม่รับเปลี่ยน/คืน" ระบบจะเตือนแถบสีส้มทันทีในหน้าใบเสนอราคา (โดยยังคีย์ต่อได้)',
            en: 'Products flagged with stock or handling warnings trigger a non-blocking orange alert in the quotation.',
          },
          {
            th: 'ขณะอยู่ในโหมดแก้ไขใบเสนอราคาเดิม ระบบจะป้องกันไม่ให้รายการที่ติ๊กค้างไว้มาเขียนทับเอกสารที่กำลังแก้ไขอยู่',
            en: 'While editing a saved quotation, your main catalog selection stays protected from overwriting that document.',
          },
        ],
      },
      {
        id: 'products-manage',
        title: {
          th: 'เพิ่ม แก้ไข และลบสินค้า (Admin / Super Admin)',
          en: 'Add, Edit & Delete Products (Admin / Super Admin)',
        },
        description: {
          th: 'ผู้ดูแลระบบสามารถปรับปรุงแค็ตตาล็อกได้โดยตรง พร้อมตรวจสอบความถูกต้องของราคาและบันทึกประวัติอัตโนมัติ',
          en: 'Admins can maintain the catalog with strict price validation and automatic audit logging.',
        },
        details: [
          {
            th: 'กดปุ่ม "เพิ่มสินค้า" กรอกรหัสสินค้าและชื่อสินค้า (จำเป็น), บรรจุภัณฑ์ (เช่น 1 : 24 หรือ 6 : 24), หน่วยนับ, ราคา, ส่วนลดหลัก, เงินสด และหมายเหตุ',
            en: 'Click Add Product and complete required code/name plus packaging (e.g. 1 : 24), unit, price, main discount, cash %, and note.',
          },
          {
            th: 'การตรวจสอบราคา: ระบบรับเฉพาะตัวเลขที่ไม่ติดลบ (ราคา 0 อนุญาตได้สำหรับสินค้าเช็คราคา/ของแถม) หากกรอกตัวอักษร ปนตัวอักษร หรือค่าติดลบ ระบบจะปฏิเสธและแจ้งเตือน',
            en: 'Price validation: only non-negative numbers are accepted (0 is allowed); text, malformed suffixes, or negative prices are rejected.',
          },
          {
            th: 'ทุกครั้งที่แก้ไขราคา ส่วนลดหลัก หรือ % เงินสด ระบบจะบันทึกค่าเดิมเทียบค่าใหม่ลงหน้า "ประวัติ (Audit Log)" โดยอัตโนมัติ',
            en: 'Every edit to unit price, main discount, or cash % is logged automatically in the Audit Log with before/after values.',
          },
          {
            th: 'บนมือถือและแท็บเล็ตสามารถปัดแถวสินค้าไปทางซ้ายเพื่อเลือก "แก้ไข" หรือ "ลบ" และหากลบผิดสามารถกด "เลิกทำ (Undo)" บนแถบแจ้งเตือนได้ทันที',
            en: 'On mobile/tablet, swipe a row left for Edit/Delete; tap Undo on the toast banner if you delete a product by mistake.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },

  // 3. Quotation Builder
  {
    id: 'quotation',
    title: {
      th: 'การสร้างใบเสนอราคา (ฉบับละเอียด)',
      en: 'Building a Quotation (Step-by-Step)',
    },
    shortTitle: {
      th: 'ใบเสนอราคา',
      en: 'Quotation',
    },
    summary: {
      th: 'ครอบคลุมตั้งแต่กรอกลูกค้า เพิ่มสินค้า คิดส่วนลด/VAT ค้นหาอัจฉริยะ บันทึกร่างอัตโนมัติ หมายเหตุภายใน ไปจนถึงดูตัวอย่าง พิมพ์ PDF บันทึกรูป และแชร์',
      en: 'Complete workflow covering customer setup, item entry, discounts/VAT, smart price memory, auto-save drafts, internal notes, preview, export, and direct sharing',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'quote-customer',
        title: {
          th: 'กรอกข้อมูลลูกค้าและตั้งค่าเงื่อนไขเอกสาร',
          en: 'Enter Customer Details & Document Terms',
        },
        description: {
          th: 'พิมพ์รหัสหรือชื่อลูกค้าเพื่อดึงข้อมูลจากฐานข้อมูลอัตโนมัติ หรือพิมพ์ข้อมูลลูกค้าใหม่ได้เลย',
          en: 'Search by customer code or name to autofill saved details, or type a brand-new customer directly.',
        },
        details: [
          {
            th: 'เมื่อพิมพ์ในช่อง "รหัสลูกค้า" หรือ "ชื่อลูกค้า *" ระบบจะแสดงรายชื่อที่ตรงกันให้เลือก คลิกเลือกเพื่อดึงสาขา ที่อยู่ เลขผู้เสียภาษี เบอร์โทร การขนส่ง และเครดิตมาตรฐานทันที',
            en: 'Type in Customer Code or Name to select from saved matches and autofill branch, address, Tax ID, phone, shipping, and default payment term.',
          },
          {
            th: 'ช่อง "ยืนราคา (วัน)" คำนวณวันหมดอายุให้เห็นอัตโนมัติจากวันที่เอกสาร (เช่น ยืนราคา 30 วัน)',
            en: 'The Valid Days selector automatically calculates and displays the expiration date relative to the quote date.',
          },
          {
            th: 'ช่อง "เงื่อนไขชำระ" มี 4 ตัวเลือก: เงินสด, 30 วัน, 60 วัน, 90 วัน — เมื่อเลือก "เงินสด" หรือ "30 วัน" ระบบจะติ๊กใช้ส่วนลดเงินสดให้รายการสถานะปกติอัตโนมัติ',
            en: 'Payment Terms offer 4 options: Cash, 30 Days, 60 Days, and 90 Days. Cash and 30 Days auto-enable eligible cash discounts on Normal lines.',
          },
          {
            th: 'เปิดสวิตช์ "คิดVAT (ภาษีมูลค่าเพิ่ม 7%)" เพื่อคิดภาษี 7% จากยอดหลังหักส่วนลด และแสดงเลขผู้เสียภาษีบนใบ A4',
            en: 'Toggle 7% VAT to compute tax on the post-discount subtotal and display the customer Tax ID on the A4 sheet.',
          },
          {
            th: 'การบันทึกใบเสนอราคาจะไม่เอาช่องที่ปล่อยว่างไปล้างข้อมูลเดิมของลูกค้าในทะเบียนลูกค้า (เช่น หากเว้นเบอร์โทรว่างในใบนี้ เบอร์เดิมในทะเบียนจะยังอยู่ครบ)',
            en: 'Saving a quotation with blank optional customer fields never erases existing saved details in the Customer Directory.',
          },
        ],
      },
      {
        id: 'quote-items',
        title: {
          th: 'เพิ่มรายการสินค้า ปรับราคา/ส่วนลด และลำดับการคำนวณ',
          en: 'Add Items, Configure Discounts & Calculation Order',
        },
        description: {
          th: 'เพิ่มสินค้าได้ 3 ทาง: ช่องค้นหาด่วน "พิมพ์รหัสหรือชื่อสินค้า...", ปุ่ม "ค้นหาสินค้าทั้งหมด" และปุ่ม "เพิ่มสินค้าเอง"',
          en: 'Add lines via the quick search input, "Browse Catalog", or "Custom Item" for off-catalog entries.',
        },
        details: [
          {
            th: 'ลำดับการคำนวณยอดต่อบรรทัด: ราคา × จำนวน → หักส่วนลดหลัก → หักลดพิเศษ (%) → หักส่วนลดเงินสด (เมื่อติ๊ก "เงินสด")',
            en: 'Per-line calculation order: Price × Qty → Main Discount → Extra Discount (%) → Cash Discount (when checked).',
          },
          {
            th: 'สถานะรายการเลือกได้ 3 แบบ: "ปกติ" (คิดเงิน) / "แถม" (ยอด 0.00 และกำกับแถม) / "-" (ไม่คิดราคา แสดงขีดบน A4)',
            en: 'Three line modes: Normal (billed) / Free (0.00 labeled Free) / "-" (dash, no charge).',
          },
          {
            th: 'การคลิกหรือกด Tab ผ่านช่องตัวเลข (ราคา, จำนวน, ลดพิเศษ %) โดยไม่ได้พิมพ์แก้ค่า จะไม่ทำให้โปรโมชั่นที่เปิดอยู่หลุด',
            en: 'Focusing or tabbing through Price, Qty, or Extra % cells without modifying values will never dismiss an active promotion.',
          },
          {
            th: 'สลับลำดับรายการด้วยลูกศร ขึ้น/ลง (↑ ↓), กดถังขยะเพื่อลบ (พร้อมปุ่มเลิกทำ Undo) หรือกด "ล้างรายการ" เพื่อเคลียร์ทั้งตาราง',
            en: 'Reorder lines with up/down arrows, delete with Undo recovery, or click "Clear Items" to reset the table.',
          },
        ],
        tip: {
          th: 'อ่านกฎโปรโมชั่นอัตโนมัติ (A แถม B, ยกลังลด, หลายขั้นราคา) และการบังคับขายยกแพ็กอย่างละเอียดได้ในบท "โปรโมชั่น & บังคับแพ็ก"',
          en: 'See the dedicated "Promos & Mandatory Packs" chapter for exact formulas, examples, and pack-rounding rules.',
        },
      },
      {
        id: 'quote-smart-price',
        title: {
          th: 'ค้นหาอัจฉริยะและจำราคาขายล่าสุดลูกค้า (Admin / Super Admin)',
          en: 'Smart Search & Customer Last Price Memory (Admin / Super Admin)',
        },
        description: {
          th: 'เมื่อเลือกชื่อหรือรหัสลูกค้าแล้ว ระบบจะจำราคาที่เคยเสนอขายให้ลูกค้ารายนั้นมาเรียงขึ้นก่อนและกดดึงใช้ได้ในคลิกเดียว',
          en: 'After picking a customer, search prioritizes their previously quoted SKUs and enables one-click reuse of prior pricing.',
        },
        details: [
          {
            th: 'ในช่องค้นหาสินค้าจะจัดอันดับรายการที่ลูกค้ารายนั้นเคยซื้อขึ้นก่อน พร้อมแสดงป้าย "เดิม ... ฿"',
            en: 'Previously quoted products rise to the top of search results with a "Last ... THB" badge.',
          },
          {
            th: 'ในแถวรายการสินค้า สามารถกด "ใช้ราคานี้" เพื่อดึงราคาและส่วนลดล่าสุดมาแทนทันที หรือกด "ดูประวัติย้อนหลัง" เพื่อเทียบราคาจากใบเสนอราคาเก่าหลายใบ',
            en: 'Click "Use this price" inside a row to apply the prior price and discount instantly, or click "View history" to compare multiple past quotes.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
      {
        id: 'quote-draft-internal',
        title: {
          th: 'บันทึกร่างอัตโนมัติ (Auto-save Draft) และหมายเหตุภายใน (ไม่แสดงใน A4)',
          en: 'Auto-save Drafts & Internal Notes (Not Printed on A4)',
        },
        description: {
          th: 'ป้องกันข้อมูลสูญหายกรณีรีเฟรชหรือปิดแท็บ และแยกโน้ตสำหรับทีมขายออกจากเอกสารที่ส่งให้ลูกค้าอย่างชัดเจน',
          en: 'Protect long quotes against accidental reloads and separate internal team notes from customer-facing A4 documents.',
        },
        details: [
          {
            th: 'บันทึกร่างอัตโนมัติ: ระบบจะบันทึกร่างลงในเครื่องแยกตามบัญชีผู้ใช้ตลอดเวลาที่กรอก พร้อมแสดงข้อความสีเขียว "บันทึกร่างอัตโนมัติ HH:mm" ที่หัวหน้า',
            en: 'Auto-save Draft saves your working quote locally per username and shows a green "Auto-saved HH:mm" indicator at the top.',
          },
          {
            th: 'หากเผลอรีเฟรชหรือปิดเบราว์เซอร์แล้วเปิดใหม่ จะมีแถบแจ้งเตือนให้กดกู้คืนร่างล่าสุดกลับมาได้ทันที (หรือเลือกทิ้งร่างเพื่อเริ่มใหม่) และร่างจะถูกล้างอัตโนมัติเมื่อกดบันทึกใบเสนอราคาสำเร็จ',
            en: 'If you reload or reopen the tab, a restore banner lets you recover or discard the draft; saving the quote clears the draft automatically.',
          },
          {
            th: 'หมายเหตุภายใน (ไม่แสดงใน A4): กรอบสีส้มด้านล่างใช้จดบันทึกสำหรับทีมขาย/แอดมิน เช่น เหตุผลที่ลดราคาพิเศษ วันนัดส่ง หรือเงื่อนไขเช็กสต็อก',
            en: 'Internal Note (Not shown on A4): use the amber box below for team notes such as special discount reasons or delivery promises.',
          },
          {
            th: 'หมายเหตุภายในจะถูกบันทึกลงฐานข้อมูลและ Google Sheets ค้นหาเจอได้ในหน้า "ประวัติใบเสนอราคา" แต่จะไม่ถูกพิมพ์หรือส่งออกลงใบ A4/PDF/รูปภาพของลูกค้าเด็ดขาด',
            en: 'Internal notes are saved to the database/Sheets and searchable in History, but are strictly excluded from customer A4, PDF, and image exports.',
          },
        ],
      },
      {
        id: 'quote-save-export',
        title: {
          th: 'บันทึก ดูตัวอย่าง พิมพ์ PDF บันทึกรูปภาพ และแชร์',
          en: 'Save, Preview, Print/PDF, Export Image & Share',
        },
        description: {
          th: 'ปุ่มการทำงานหลักทั้งหมดรวมอยู่ที่แถบด้านบนขวาของหน้าใบเสนอราคา',
          en: 'All primary document actions live together in the top-right toolbar of the Quotation page.',
        },
        details: [
          {
            th: 'บันทึกใบเสนอราคา: เซิร์ฟเวอร์จะคำนวณยอดสุทธิ (`grandTotal`) ตรวจสอบความถูกต้อง ออกเลขที่รัน `QTYYMMNNN` และป้องกันเลขที่ซ้ำเมื่อหลายคนบันทึกพร้อมกัน',
            en: 'Save Quote: server recalculates grand totals, issues running QTYYMMNNN numbers, and protects against concurrent duplicate numbers.',
          },
          {
            th: 'ดูตัวอย่าง: เปิดหน้าตัวอย่างกระดาษ A4 ที่ย่อ-ขยายพอดีกับจอมือถือ แท็บเล็ต และคอมพิวเตอร์อัตโนมัติ',
            en: 'Preview: opens the A4 preview scaled cleanly to fit phone, tablet, or desktop screens.',
          },
          {
            th: 'พิมพ์ / PDF: สั่งพิมพ์เอกสารหรือบันทึกเป็นไฟล์ PDF ผ่านหน้าต่างพิมพ์ของระบบ',
            en: 'Print / PDF: open the system print dialog to print or save as a PDF file.',
          },
          {
            th: 'บันทึกรูปภาพ: เลือกชนิดไฟล์ (JPEG หรือ PNG) และตั้งชื่อไฟล์เองก่อนดาวน์โหลดเก็บลงเครื่อง',
            en: 'Export Image: choose JPEG or PNG format and customize the filename before downloading.',
          },
          {
            th: 'แชร์: ปุ่ม "แชร์" อยู่บนแถบเครื่องมือหน้าใบเสนอราคาโดยตรง กดครั้งเดียวเพื่อสร้างไฟล์รูปภาพและส่งต่อเข้าแอปแชท/ไลน์/อีเมลได้ทันที (ต้องกรอกชื่อลูกค้าและมีสินค้าอย่างน้อย 1 รายการ)',
            en: 'Share: located directly on the Quotation toolbar; generates the quote image and opens native sharing (requires customer name and at least 1 item).',
          },
        ],
      },
    ],
  },

  // 4. Promotions, Mandatory Packs & Stock Alerts (NEW Detailed Chapter!)
  {
    id: 'promo-rules',
    title: {
      th: 'โปรโมชั่นอัตโนมัติ บังคับจำนวนขายยกแพ็ก และแจ้งเตือนสีส้ม',
      en: 'Auto Promotions, Mandatory Packs & Stock Alerts',
    },
    shortTitle: {
      th: 'โปรโมชั่น & แพ็ก',
      en: 'Promos & Packs',
    },
    summary: {
      th: 'คู่มือเจาะลึกกติกาการอ่านหมายเหตุสินค้า: การบังคับขายยกแพ็ก/ไม่แบ่ง, โปร A แถม B, ยกลังลดนับรวมของแถม, หลายขั้นราคา และแถบแจ้งเตือนของหมดสีส้ม',
      en: 'Deep-dive reference for note parsing: mandatory pack selling, Buy A Get B freebies, carton targets including freebies, multi-tier pricing, and orange stock alerts',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    referenceTables: [
      {
        title: {
          th: 'ตารางสรุปรูปแบบหมายเหตุที่ระบบตรวจจับได้อัตโนมัติ',
          en: 'Cheat Sheet: Recognized Note Patterns',
        },
        columns: [
          { th: 'รูปแบบข้อความในหมายเหตุ', en: 'Note Pattern' },
          { th: 'การทำงานของระบบ', en: 'System Behavior' },
          { th: 'ตัวอย่าง', en: 'Example' },
        ],
        rows: [
          {
            syntax: { th: 'ขายยกลัง / กล่อง / มัด / ห่อ / ถุง / ไม่แบ่ง', en: 'ขายยกลัง / กล่อง / มัด / ห่อ / ถุง / ไม่แบ่ง' },
            meaning: {
              th: 'บังคับจำนวนต้องเต็มแพ็ก (ใส่ 1 แพ็กตอนเพิ่ม, ปัดขึ้นเมื่อออกจากช่อง/กด Enter, +/− ทีละแพ็ก)',
              en: 'Enforces full-pack quantities (starts at 1 pack, rounds up on blur/Enter, +/− steps by pack)',
            },
            example: { th: '"ขายยกกล่อง 50 อัน" → ทีละ 50', en: '"ขายยกกล่อง 50 อัน" → multiples of 50' },
          },
          {
            syntax: { th: 'ยกกล่องลด N% (ไม่มีคำว่า "ขาย")', en: 'ยกกล่องลด N% (no "ขาย")' },
            meaning: {
              th: 'เป็นโปรส่วนลดทางเลือก ไม่บังคับจำนวนซื้อ',
              en: 'Optional discount promo — quantity is NOT locked',
            },
            example: { th: 'ซื้อไม่ถึงกล่องยังออกบิลได้ตามปกติ', en: 'Can still sell below box target' },
          },
          {
            syntax: { th: 'A แถม B', en: 'A แถม B' },
            meaning: {
              th: 'เพิ่มบรรทัดแถมอัตโนมัติ = floor(จำนวนคิดเงิน / A) × B',
              en: 'Adds auto free row = floor(billed qty / A) × B',
            },
            example: { th: '"11 แถม 1" สั่ง 33 → แถม 3', en: '"11 แถม 1" qty 33 → 3 free' },
          },
          {
            syntax: { th: 'ยกลังลด N% (รองรับ "ยดลัง") / A ลัง / A <หน่วย> ลด', en: 'ยกลังลด N% / A ลัง / A <unit> ลด' },
            meaning: {
              th: 'นับเป้า = จำนวนคิดเงิน + ของแถมของรายการเดียวกัน ถึงเป้าใส่ลดทันทีในช่อง "ลดพิเศษ %"',
              en: 'Target counts billed + same-item freebies; auto-applies to Extra %',
            },
            example: { th: '"11 แถม 1 ยกลังลด 5%" (ลัง 36)', en: '"11 แถม 1 ยกลังลด 5%" (ctn 36)' },
          },
          {
            syntax: { th: 'ลดเพิ่ม/อีก N% · ลดเหลือ/เป็น N%', en: 'ลดเพิ่ม/อีก N% · ลดเหลือ/เป็น N%' },
            meaning: {
              th: 'เพิ่ม/อีก = ลดเพิ่มต่อท้าย · เหลือ/เป็น = แทนส่วนลดเดิม · ไม่ระบุ = เทียบกับส่วนลดเดิม',
              en: 'เพิ่ม/อีก = stack extra · เหลือ/เป็น = replace · none = compare with base',
            },
            example: { th: 'เดิม net → ลดเพิ่มอัตโนมัติ', en: 'Base net → stacks extra automatically' },
          },
          {
            syntax: { th: 'ยกลังลด X.- ต่อ<หน่วย>', en: 'ยกลังลด X.- per unit' },
            meaning: {
              th: 'ลดราคาต่อหน่วยเป็นจำนวนเงินบาทเมื่อถึงเป้า',
              en: 'Subtracts X THB per unit when target is met',
            },
            example: { th: '"ยกลังลด 0.5.- ต่อม้วน"', en: '"ยกลังลด 0.5.- ต่อม้วน"' },
          },
          {
            syntax: { th: 'หลายขั้นราคา (เช่น ตาม N% / ลด M%)', en: 'Multi-tier (ตาม N% / ลด M%)' },
            meaning: {
              th: 'สลับขั้นส่วนลดอัตโนมัติตามจำนวนที่กรอก ("ตาม N%" = ลดเพิ่มซ้อนต่อจากขั้นก่อน)',
              en: 'Auto-switches discount tier by qty ("ตาม N%" stacks on prior tier)',
            },
            example: { th: '"6ชุดลด25%ยกลังตาม5%"', en: '"6ชุดลด25%ยกลังตาม5%"' },
          },
          {
            syntax: { th: 'ของหมด / รอของเข้า / ไม่รับเปลี่ยน-คืน / เช็คราคา', en: 'Out-of-stock / Important note' },
            meaning: {
              th: 'ขึ้นแถบแจ้งเตือนสีส้มทันทีเมื่อเลือกสินค้า (ยังคีย์ต่อได้ และไม่พิมพ์ลง A4)',
              en: 'Non-blocking orange warning upon selection (excluded from A4)',
            },
            example: { th: '"ของหมด", "ไม่รับเปลี่ยน/คืน"', en: '"ของหมด", "ไม่รับเปลี่ยน/คืน"' },
          },
        ],
      },
    ],
    steps: [
      {
        id: 'promo-mandatory-pack',
        title: {
          th: 'การบังคับจำนวนขายยกแพ็ก / ไม่แบ่ง (ลำดับหาขนาดแพ็ก 1–6)',
          en: 'Mandatory Pack Selling (Size Resolution Order 1–6)',
        },
        description: {
          th: 'ระบบตรวจจับคำว่า ขายยกลัง, ขายยกกล่อง, ขายยกมัด, ขายยกห่อ, ขายยกถุง และ ไม่แบ่ง (มีหรือไม่มีเว้นวรรคก็ได้) และหาขนาดแพ็กตามลำดับนี้เท่านั้น โดยไม่เดาตัวเลขเอง',
          en: 'Detects ขายยกลัง/กล่อง/มัด/ห่อ/ถุง and ไม่แบ่ง (with or without spaces) and resolves pack size strictly in this order without guessing.',
        },
        details: [
          {
            th: '1) มีตัวเลขระบุในหมายเหตุ เช่น "ขายยกกล่อง 50 อัน" หรือ "25 ใบ ไม่แบ่ง" → ใช้เลขนั้น (ถ้ามีหน่วยระบุ ต้องตรงกับหน่วยสินค้า มิฉะนั้นจะไม่บังคับและเตือนสีส้ม)',
            en: '1) Explicit number in note (e.g. "ขายยกกล่อง 50 อัน") — if a unit is written, it must match the item unit or it shows an orange warning without enforcing.',
          },
          {
            th: '2) ถ้าหน่วยขาย (unit) ของสินค้าตรงกับ ลัง/กล่อง/มัด/ห่อ/ถุง ในหมายเหตุ → แพ็ก = 1',
            en: '2) If the item unit itself matches ลัง/กล่อง/มัด/ห่อ/ถุง in the note → pack size = 1.',
          },
          {
            th: '3) "ขายยกลัง" → ใช้เลขตัวหลังของช่องบรรจุ (pkg) ที่มากกว่า 1',
            en: '3) "ขายยกลัง" → uses the trailing number of pkg (when > 1).',
          },
          {
            th: '4) "ขายยกกล่อง" → ใช้เลขตัวหลังของช่องบรรจุ (pkg) เช่น "6 : 24" คือ 24',
            en: '4) "ขายยกกล่อง" → uses the trailing number of pkg (e.g. "6 : 24" → 24).',
          },
          {
            th: '5) "มัด / ห่อ / ถุง / ไม่แบ่ง" → ใช้ค่า X เฉพาะเมื่อช่องบรรจุ (pkg) เป็นรูปแบบ "1 : X" เท่านั้น',
            en: '5) "มัด / ห่อ / ถุง / ไม่แบ่ง" → uses X ONLY when pkg strictly matches "1 : X".',
          },
          {
            th: '6) หากหาไม่ได้ บรรจุไม่ใช่รูปแบบที่รองรับ หรือหน่วยในหมายเหตุไม่ตรง → ไม่บังคับจำนวน และแสดงคำเตือนสีส้มแทน',
            en: '6) If unknown, invalid ratio, or unit mismatch → does NOT enforce quantity and displays an orange warning.',
          },
          {
            th: 'พฤติกรรมการกรอก: เพิ่มสินค้าจะเริ่มที่ 1 แพ็ก · พิมพ์ไม่เต็มแพ็กแล้วออกจากช่องหรือกด Enter จะปัดขึ้นเป็นแพ็กถัดไปพร้อมแจ้ง เช่น "ปรับจาก 60 เป็น 100" · ปุ่ม + / − เพิ่มลดทีละแพ็ก',
            en: 'Behavior: starts at 1 pack · non-multiples round UP on blur/Enter with a notice · + / − buttons step by one full pack.',
          },
        ],
      },
      {
        id: 'promo-discount-free',
        title: {
          th: 'กฎโปรโมชั่น A แถม B, ลด N%, ลดเป็นบาท และคำขยาย',
          en: 'Buy A Get B Freebies, % Discounts & Baht Reductions',
        },
        description: {
          th: 'เมื่อหมายเหตุมีหลายโปรโมชั่น ระบบสามารถทำงานร่วมกันได้พร้อมกัน และคำนวณใหม่ทุกครั้งที่จำนวนเปลี่ยน',
          en: 'Multiple promo rules in the same note work together and recalculate automatically whenever quantities change.',
        },
        details: [
          {
            th: 'ขนาดเป้ายกลัง/ยกกล่อง: "ยกลัง" (รวมคำพิมพ์ตก "ยดลัง") ใช้เลขตัวหลังของ pkg เมื่อเป็น a : b · "ยกกล่อง/ยกล่อง/ยกมัด/ยกถุง/ยกห่อ" ใช้ X เฉพาะเมื่อ pkg เป็น "1 : X" · "A <หน่วย> ลด" ใช้ A เมื่อหน่วยตรง · "A ลัง" = A × เลขตัวหลังของ pkg',
            en: 'Targets: ยกลัง (incl. typo ยดลัง) uses trailing pkg number · ยกกล่อง/ยกล่อง/มัด/ถุง/ห่อ use X only when pkg is "1 : X" · "A <unit> ลด" when unit matches · "A ลัง" = A × trailing pkg.',
          },
          {
            th: 'โปร "ลด N%": ถ้ามีคำว่า "เพิ่ม / อีก" = ลดเพิ่มต่อท้ายส่วนลดเดิม · "เหลือ / เป็น" = แทนที่ส่วนลดเดิม · ไม่มีคำระบุ = เทียบกับส่วนลดเดิม (N น้อยกว่าเดิมหรือเดิมเป็น net → ลดเพิ่ม, N มากกว่าเดิม → แทนที่, เท่ากัน → ไม่เปลี่ยน)',
            en: '% rules: "เพิ่ม/อีก" stacks extra · "เหลือ/เป็น" replaces base · no keyword compares with base (smaller or net → extra, larger → replace, equal → unchanged).',
          },
          {
            th: 'โปรลดเป็นบาท เช่น "ยกลังลด 0.5.- ต่อม้วน": ระบบจะหักลดจากราคาต่อหน่วยเมื่อครบเป้า',
            en: 'Baht discount (e.g. "ยกลังลด 0.5.- ต่อม้วน"): reduces unit price when target quantity is reached.',
          },
          {
            th: 'โปร "A แถม B": คิดจำนวนแถมจาก "จำนวนคิดเงินเท่านั้น" ด้วยสูตร floor(จำนวนคิดเงิน / A) × B และสร้าง/อัปเดตบรรทัดแถมให้อัตโนมัติ',
            en: 'Freebie rule "A แถม B": computed ONLY from billed qty as floor(billed / A) × B, automatically managing the freebie row.',
          },
        ],
      },
      {
        id: 'promo-include-freebies',
        title: {
          th: 'การนับยกลังรวมของแถม (พร้อมตัวอย่างคำนวณจริง)',
          en: 'Carton Target Counting Including Freebies (Worked Example)',
        },
        description: {
          th: 'ลำดับคำนวณ: (1) คิดของแถมจากจำนวนคิดเงินก่อน → (2) รวมจำนวนคิดเงิน + ของแถมที่ยังเหลือจริง → (3) ตรวจเป้ายกลังและใส่ "ลดพิเศษ %" ทันทีโดยไม่ต้องกดปุ่มเพิ่ม',
          en: 'Order: (1) compute freebies from billed qty → (2) add billed + remaining freebies → (3) check carton target and immediately populate Extra %.',
        },
        details: [
          {
            th: 'ตัวอย่างจริง — ราคา 18 ฿ · ส่วนลด 30% · เงินสด 3% · ลัง 36 · หมายเหตุ "11 แถม 1 ยกลังลด 5%":',
            en: 'Example — Price 18 · Disc 30% · Cash 3% · Carton 36 · Note "11 แถม 1 ยกลังลด 5%":',
          },
          {
            th: '• สั่ง 33 ตัว → ได้แถม 3 ตัว รวมเป็น 36 (ครบลัง!) → ระบบใส่ "ลดพิเศษ %" = 5 อัตโนมัติ · แสดง "แถม 3 ตัว · ครบยกลัง (33 + 3 = 36) ลดเพิ่ม 5%" · ยอดสุทธิ = 383.16 ฿',
            en: '• Qty 33 → 3 free, total 36 (full carton!) → auto Extra % = 5 · message confirms 33 + 3 = 36 · total = 383.16 THB.',
          },
          {
            th: '• สั่ง 32 ตัว → ได้แถม 2 ตัว รวมเป็น 34 (ยังไม่ครบ) → ไม่ใส่ลดพิเศษ · แสดง "ขาดอีก 1 ตัว" (เพราะเพิ่มคิดเงินอีก 1 เป็น 33 จะได้แถมเพิ่มเป็น 3 รวม 36 ครบลังพอดี)',
            en: '• Qty 32 → 2 free, total 34 → no Extra % · shows "1 more needed" (adding 1 billed unit reaches 33 + 3 = 36).',
          },
          {
            th: 'หากผู้ใช้กดลบบรรทัดของแถมออก ระบบจะนับเฉพาะจำนวนที่เหลือจริงในใบเสนอราคาเท่านั้น และสามารถกดปุ่ม "ยกเลิกโปร" หากไม่ต้องการใช้โปรในรายการนั้น',
            en: 'If you delete the auto-generated freebie row, only the remaining quantity counts toward the carton target. Click "Cancel promo" to opt out anytime.',
          },
        ],
      },
      {
        id: 'promo-multitier-alerts',
        title: {
          th: 'หลายขั้นราคา (Multi-tier) และแจ้งเตือนสินค้าของหมด / หมายเหตุสำคัญสีส้ม',
          en: 'Multi-Tier Discounts & Orange Stock/Note Alerts',
        },
        description: {
          th: 'รองรับโปรหลายระดับและแยกแจ้งเตือนข้อควรระวังให้พนักงานขายเห็นทันทีโดยไม่บล็อกการทำงาน',
          en: 'Supports progressive multi-tier pricing and highlights stock/policy cautions without blocking entry.',
        },
        details: [
          {
            th: 'หลายขั้นราคา เช่น "6ชุดลด25%ยกลังตาม5%" หรือ "6ชุดลด40%ยกลังลด45%": เมื่อจำนวนขยับถึงขั้นที่สูงขึ้น ระบบจะปรับส่วนลดอัตโนมัติทันที (คำว่า "ตาม N%" คือลดเพิ่มต่อท้ายจากขั้นก่อนหน้า)',
            en: 'Multi-tier notes (e.g. "6ชุดลด25%ยกลังตาม5%" or "6ชุดลด40%ยกลังลด45%") auto-switch tiers as qty grows; "ตาม N%" stacks on top of the previous tier.',
          },
          {
            th: 'แจ้งเตือนสินค้า "ของหมด" และหมายเหตุสำคัญสีส้ม: ตรวจจับคำ เช่น ของหมด, สินค้าหมด, หมดชั่วคราว, ของขาด, รอของเข้า, เลิกขาย, ไม่รับเปลี่ยน/คืน, งดคืน, ไชต์พิเศษ/ไซส์พิเศษ, เช็คราคา, สั่งทำ, ขั้นต่ำ, มัดจำ',
            en: 'Orange alerts catch out-of-stock & key handling notes (out of stock, discontinued, no returns/exchanges, check price, custom order, minimum, deposit).',
          },
          {
            th: 'แถบแจ้งเตือนสีส้มมีไว้ให้เซลส์เห็นเพื่อเช็กสต็อก/เงื่อนไขก่อนยืนยันเท่านั้น สามารถคีย์และบันทึกต่อได้ตามปกติ และจะไม่ถูกพิมพ์ลงเอกสาร A4 ของลูกค้า',
            en: 'Orange alerts are purely advisory for sales reps — you can continue editing and saving, and they never print on customer A4 sheets.',
          },
        ],
      },
    ],
  },

  // 5. Quotation History
  {
    id: 'history',
    title: {
      th: 'ประวัติใบเสนอราคา',
      en: 'Quotation History',
    },
    shortTitle: {
      th: 'ประวัติเสนอราคา',
      en: 'Quote History',
    },
    summary: {
      th: 'ค้นหาย้อนหลังได้ถึงหมายเหตุภายใน เปิดดูตัวอย่าง A4 แชร์หรือพิมพ์ซ้ำ แก้ไข ทำซ้ำ และ (สำหรับผู้ดูแล) แปลงเป็นรายการค้างส่งหรือลบข้อมูล',
      en: 'Search archived quotes including internal notes, preview/re-export, edit or duplicate, and (for admins) convert to backorders or delete',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'history-search',
        title: {
          th: 'ค้นหา เปิดดูเอกสาร และอ่านหมายเหตุภายใน',
          en: 'Search Quotes, Review A4 & Check Internal Notes',
        },
        description: {
          th: 'ใบเสนอราคาที่สร้างล่าสุดจะแสดงด้านบนสุดเสมอ ค้นหาได้ครอบคลุมทุกช่องสำคัญในคลิกเดียว',
          en: 'Newest quotations appear first with full-text search across key document fields.',
        },
        details: [
          {
            th: 'พิมพ์ค้นหาได้ทั้งเลขที่ใบเสนอราคา (QT...), รหัสลูกค้า, ชื่อร้าน, สาขา, รายการสินค้า และ "หมายเหตุภายใน"',
            en: 'Search by quote number (QT...), customer code, store name, branch, items, or Internal Notes.',
          },
          {
            th: 'เมื่อเปิดดูใบเสนอราคาที่มีหมายเหตุภายใน ระบบจะแสดงกล่องสีส้ม "หมายเหตุภายใน (ไม่แสดงใน A4)" อยู่เหนือตัวอย่างกระดาษ A4 เพื่อให้ทีมงานเห็นชัดเจนโดยไม่ปะปนกับเอกสารลูกค้า',
            en: 'Saved internal notes appear in an amber banner above the A4 preview so your team sees them without polluting the customer document.',
          },
          {
            th: 'กดปุ่มกากบาท (X) ในช่องค้นหาเพื่อล้างคำค้นได้ทันที และสามารถกดดู/พิมพ์/บันทึกรูปภาพย้อนหลังได้ตลอดเวลา',
            en: 'Click (X) inside the search field to reset filters, and reprint or re-export any saved quote anytime.',
          },
        ],
      },
      {
        id: 'history-edit-dup',
        title: {
          th: 'แก้ไขใบเดิมและทำซ้ำเป็นใบใหม่',
          en: 'Edit Existing & Duplicate as New Quote',
        },
        description: {
          th: 'เลือกเปิดแก้ไขเมื่อต้องการปรับข้อมูลใบเดิม หรือทำซ้ำเมื่อต้องการส่งรายการคล้ายกันให้ลูกค้า',
          en: 'Enter Edit Mode to update a saved quote, or Duplicate to clone it into a brand-new draft.',
        },
        details: [
          {
            th: 'โหมดแก้ไขจะล็อกอยู่ที่เลขที่ใบเสนอราคานั้นๆ เพื่ออัปเดตทับเอกสารเดิม และสามารถกดย้อนกลับหรือออกจากโหมดแก้ไขได้ทุกเมื่อ',
            en: 'Edit Mode locks updates to that quote number; exit Edit Mode or press Back anytime.',
          },
          {
            th: 'การทำซ้ำจะคัดลอกลูกค้าและรายการสินค้าไปสร้างเป็นใบเสนอราคาเลขใหม่โดยไม่กระทบเอกสารต้นฉบับ',
            en: 'Duplicating clones customer and line items into a fresh draft without changing the original quote.',
          },
        ],
      },
      {
        id: 'history-admin-actions',
        title: {
          th: 'แปลงเป็นรายการค้างส่งและลบใบเสนอราคา (Admin / Super Admin)',
          en: 'Convert to Backorder & Delete (Admin / Super Admin)',
        },
        description: {
          th: 'ส่งรายการสินค้าจากใบเสนอราคาไปสร้างรายการค้างส่งต่อได้โดยไม่ต้องพิมพ์ซ้ำ หรือลบรายการที่ยกเลิกแล้ว',
          en: 'Carry quoted items directly into a backorder record without retyping, or remove obsolete quotes.',
        },
        details: [
          {
            th: 'กด "แปลงเป็นรายการค้างส่ง" เพื่อคัดลอกข้อมูลลูกค้าและรายการสินค้าที่เลือกไปหน้าบันทึกค้างส่งทันที',
            en: 'Click Convert to Backorder to copy customer details and selected items straight into Backorder Entry.',
          },
          {
            th: 'หากลบใบเสนอราคาผิด ระบบจะเก็บสำเนาไว้ใน Audit Log และมีปุ่ม "เลิกทำ (Undo)" บนแถบแจ้งเตือนให้กู้กลับคืนได้ทันที',
            en: 'Deleted quotes are archived in the Audit Log and can be restored immediately using the Undo toast.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },

  // 6. Customers
  {
    id: 'customers',
    title: {
      th: 'ฐานข้อมูลลูกค้า',
      en: 'Customer Directory',
    },
    shortTitle: {
      th: 'ลูกค้า',
      en: 'Customers',
    },
    summary: {
      th: 'จัดเก็บข้อมูลลูกค้าให้ครบถ้วนเพื่อให้หน้าใบเสนอราคาและรายการค้างส่งดึงข้อมูลอัตโนมัติได้รวดเร็วและแม่นยำ',
      en: 'Maintain complete customer profiles for fast, accurate autofill in quotations and backorders',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'customers-add-edit',
        title: {
          th: 'ค้นหา เพิ่ม แก้ไข และเริ่มใบเสนอราคาจากรายชื่อลูกค้า',
          en: 'Search, Add, Edit & Start a Quotation',
        },
        description: {
          th: 'บันทึกข้อมูลสำคัญของร้านค้าไว้ครั้งเดียว ใช้ซ้ำได้ทุกใบเสนอราคาและรายการค้างส่ง',
          en: 'Save each customer profile once and reuse it across every quotation and backorder.',
        },
        details: [
          {
            th: 'ข้อมูลที่จัดเก็บ: รหัสลูกค้า (สร้าง CUST-NNN ให้อัตโนมัติหากเว้นว่างโดยไม่ชนรหัสเดิม), ชื่อ, สาขา, ที่อยู่, เลขผู้เสียภาษี, เบอร์โทร, การขนส่ง และเงื่อนไขชำระมาตรฐาน',
            en: 'Fields include code (auto-generates unique CUST-NNN when blank), name, branch, address, Tax ID, phone, shipping method, and default payment term.',
          },
          {
            th: 'เงื่อนไขชำระมาตรฐานเลือกได้ 4 ตัวเลือก: เงินสด, 30 วัน, 60 วัน, 90 วัน',
            en: 'Default payment terms support Cash, 30 Days, 60 Days, and 90 Days.',
          },
          {
            th: 'คลิกปุ่ม "เริ่มใบเสนอราคา" ที่แถวลูกค้าเพื่อเปิดหน้าสร้างใบเสนอราคาพร้อมดึงข้อมูลลูกค้ารายนั้นให้ทันที',
            en: 'Click Start Quotation on any customer row to pre-fill a new quotation instantly.',
          },
          {
            th: 'หากต้องการล้างช่องใดให้ว่างจริงๆ (เช่น ลบวิธีขนส่งเดิมออก) ให้แก้ไขที่หน้า "ลูกค้า" นี้โดยตรง',
            en: 'To intentionally clear an existing saved field (e.g. shipping method), edit the customer directly here.',
          },
        ],
      },
      {
        id: 'customers-delete',
        title: {
          th: 'ลบข้อมูลลูกค้า (Admin / Super Admin)',
          en: 'Delete Customers (Admin / Super Admin)',
        },
        description: {
          th: 'ลบรายชื่อลูกค้าที่ซ้ำหรือเลิกติดต่อแล้ว พร้อมระบบเลิกทำ (Undo) หากกดผิด',
          en: 'Remove duplicate or inactive customer profiles with instant Undo protection.',
        },
        details: [
          {
            th: 'บนมือถือและแท็บเล็ตสามารถปัดการ์ดลูกค้าไปทางซ้ายเพื่อเลือกปุ่มลบได้',
            en: 'On phones and tablets, swipe a customer card left to reveal Delete.',
          },
          {
            th: 'กด "เลิกทำ" บนแถบแจ้งเตือนทันทีหากต้องการกู้คืนข้อมูลลูกค้า',
            en: 'Tap Undo on the confirmation banner immediately to restore a deleted customer.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },

  // 7. Backorder Entry (Admin / Super Admin)
  {
    id: 'backorder-entry',
    title: {
      th: 'บันทึกรายการค้างส่ง (Admin / Super Admin)',
      en: 'Recording Backorders (Admin / Super Admin)',
    },
    shortTitle: {
      th: 'รายการค้างส่ง',
      en: 'Backorder Entry',
    },
    summary: {
      th: 'ขั้นตอนบันทึกรายการค้างส่ง การเลือกวันที่รูปแบบ วัน/เดือน/ปี และการกำหนดวันส่งแยกรายสินค้า',
      en: 'Recording customer backorders using the DD/MM/YYYY date picker and per-item staggered delivery dates',
    },
    allowedRoles: ADMIN_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'bo-entry-details',
        title: {
          th: 'กรอกรายละเอียดหัวเอกสารและข้อมูลลูกค้า',
          en: 'Enter Order Header & Customer Info',
        },
        description: {
          th: 'ระบุวันที่ เลขที่ PO ข้อมูลลูกค้า การขนส่ง และหมายเหตุให้ครบถ้วน',
          en: 'Complete the order date, PO number, customer details, shipping method, and remarks.',
        },
        details: [
          {
            th: 'ช่อง "วันที่ *" แสดงรูปแบบ วัน/เดือน/ปี และปฏิทินจะปรับภาษาตามโหมด TH / EN อัตโนมัติ',
            en: 'The Date picker displays DD/MM/YYYY order and adapts automatically to TH / EN language mode.',
          },
          {
            th: 'พิมพ์รหัสหรือชื่อลูกค้าเพื่อเลือกจากฐานข้อมูลลูกค้า หรือกรอกข้อมูลเองได้ทันที',
            en: 'Search by customer code or name to autofill, or type details manually.',
          },
        ],
      },
      {
        id: 'bo-entry-items',
        title: {
          th: 'เพิ่มรายการสินค้าและตั้งวันส่งแยกแต่ละรายการ',
          en: 'Add Items & Assign Per-Item Delivery Dates',
        },
        description: {
          th: 'ค้นหาสินค้าจากแถบด้านบน (มีปุ่มกากบาทล้างคำค้น) หรือกดเพิ่มสินค้ากำหนดเอง',
          en: 'Add products via the search bar (with clear X button) or create custom line items.',
        },
        details: [
          {
            th: 'ร้านเดียวกันสามารถแบ่งส่งหลายวันได้ โดยปรับช่อง "วันส่ง" แยกในแต่ละรายการสินค้า',
            en: 'Set different delivery dates per item row when shipments for one store are staggered.',
          },
          {
            th: 'คลิกผ่านช่องตัวเลขโดยไม่แก้ค่า จะไม่บันทึกซ้ำโดยไม่จำเป็น',
            en: 'Focusing/blurring numeric cells without editing will not trigger redundant commits.',
          },
          {
            th: 'กดบันทึกเมื่อครบถ้วน รายการจะส่งเรียลไทม์ไปทุกเครื่องและซิงค์ขึ้นแท็บ "รายการค้างส่ง" ใน Google Sheets ทันที',
            en: 'Saving broadcasts live to all devices and pushes immediately to the Backorders tab in Google Sheets.',
          },
        ],
        tip: {
          th: 'หากต้องการแนบรูปภาพประกอบ ให้เปิดรายการที่บันทึกแล้วในหน้า "ข้อมูลค้างส่ง" เพื่อกดเพิ่มรูปภาพ',
          en: 'After saving, open the record in Backorder Info to attach photos.',
        },
      },
    ],
  },

  // 8. Backorder Records & Images
  {
    id: 'backorder-records',
    title: {
      th: 'ข้อมูลค้างส่งและรูปภาพประกอบ',
      en: 'Backorder Records & Photos',
    },
    shortTitle: {
      th: 'ข้อมูลค้างส่ง',
      en: 'Backorder Info',
    },
    summary: {
      th: 'ค้นหา ดูรายละเอียดพร้อมรูปภาพอัตโนมัติ ขยายรูปเต็มจอ และการเพิ่ม/ลบรูปภาพที่บีบอัดเก็บลง Google Sheets',
      en: 'Browse records by store or table, zoom attached photos fullscreen, and manage compressed images synced to Google Sheets',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'bo-rec-browse',
        title: {
          th: 'ค้นหา สลับมุมมอง และดูรายละเอียดพร้อมรูปภาพ',
          en: 'Search, Switch Views & Inspect Attached Photos',
        },
        description: {
          th: 'เลือกสลับมุมมองแบบแยกตามร้านค้าหรือตาราง และค้นหาได้จากรหัส ชื่อร้าน หรือเลข PO',
          en: 'Toggle between store-grouped cards and table view, and search by code, store name, or PO number.',
        },
        details: [
          {
            th: 'กดปุ่มกากบาท (X) ในช่องค้นหาเพื่อล้างคำค้นได้ในคลิกเดียว',
            en: 'Click the clear (X) button in the search bar to reset filters immediately.',
          },
          {
            th: 'คลิกที่รายการค้างส่งใดก็ได้ เพื่อเปิดหน้าต่างรายละเอียดพร้อมแสดงรูปภาพที่แนบไว้โดยอัตโนมัติ',
            en: 'Click any record to open its detail modal and view attached images automatically.',
          },
          {
            th: 'คลิกที่รูปภาพหรือปุ่ม "ขยาย" เพื่อดูรูปขนาดเต็มจอได้ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์',
            en: 'Click an image or press Zoom to inspect it fullscreen across phones, tablets, and desktops.',
          },
        ],
      },
      {
        id: 'bo-rec-images',
        title: {
          th: 'เพิ่มและลบรูปภาพประกอบรายการ (Admin / Super Admin)',
          en: 'Add & Delete Backorder Photos (Admin / Super Admin)',
        },
        description: {
          th: 'แนบรูปภาพได้สูงสุด 6 รูปต่อรายการ ระบบจะบีบอัดและแบ่งเก็บใน Google Sheets ให้อัตโนมัติ',
          en: 'Attach up to 6 photos per backorder; images are automatically compressed and chunked safely into Google Sheets.',
        },
        details: [
          {
            th: 'เปิดหน้าต่างรายละเอียดรายการค้างส่ง แล้วกด "เพิ่มรูปภาพ" เพื่อเลือกรูปจากเครื่องหรือถ่ายภาพจากกล้อง',
            en: 'Open a record’s detail window and click Add Image to upload from your device or camera.',
          },
          {
            th: 'ระบบจะบีบอัดรูปให้โหลดเร็วและจัดเก็บในแท็บ "รูปภาพค้างส่ง" แบบแบ่งส่วนเพื่อไม่ให้เกินขีดจำกัดความยาวเซลล์ของ Google Sheets',
            en: 'Photos are optimized for fast loading and chunked across the Google Sheets image tab to stay under cell-size limits.',
          },
          {
            th: 'บนมือถือและแท็บเล็ตสามารถปัดการ์ดไปทางซ้ายเพื่อเลือก "แก้ไข" หรือ "ลบ" รายการได้ทันที',
            en: 'On mobile and tablet, swipe a card left to reveal Edit and Delete actions.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
    notes: [
      {
        text: {
          th: 'บัญชีสิทธิ์ Sale สามารถค้นหา คลิกดูรายละเอียด และขยายดูรูปภาพค้างส่งได้แบบอ่านอย่างเดียว (ไม่สามารถเพิ่ม/ลบรูปภาพ หรือแก้ไข/ลบรายการ)',
          en: 'Sale accounts have read-only access to browse records, inspect details, and zoom images (cannot upload, edit, or delete).',
        },
        tone: 'info',
        allowedRoles: ['Sale'],
      },
    ],
  },

  // 9. Audit Log
  {
    id: 'audit-log',
    title: {
      th: 'ประวัติการแก้ไขย้อนหลัง (Audit Log)',
      en: 'Audit Log & Change History',
    },
    shortTitle: {
      th: 'ประวัติแก้ไข',
      en: 'Audit Log',
    },
    summary: {
      th: 'ตรวจสอบย้อนหลังว่าใครแก้ราคาสินค้า เปลี่ยนเงื่อนไขชำระ หรือลบใบเสนอราคา/ค้างส่ง เมื่อไร พร้อมเทียบค่าเดิมและค่าใหม่',
      en: 'Track who changed product prices, altered payment terms, or deleted quotes/backorders, when it occurred, and inspect before/after values',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'audit-overview',
        title: {
          th: 'เหตุการณ์ที่ระบบบันทึกย้อนหลังโดยอัตโนมัติ',
          en: 'Events Recorded Automatically',
        },
        description: {
          th: 'การเปลี่ยนแปลงสำคัญทุกรายการจะถูกเก็บชื่อผู้ทำ บทบาท วัน-เวลา และค่าเดิมไว้ให้ตรวจสอบย้อนหลังได้เสมอ',
          en: 'Every major edit records the actor name, role, timestamp, and previous vs. new values.',
        },
        details: [
          {
            th: 'แก้ไขราคาสินค้า: บันทึกทั้งการแก้ไขผ่านหน้าเว็บและการดึงข้อมูลจาก Google Sheets แสดงราคา ส่วนลดหลัก และ % เงินสด ค่าเดิมเทียบค่าใหม่',
            en: 'Product price edits: tracks changes made in-app and via Google Sheets pulls, comparing unit price, main discount, and cash %.',
          },
          {
            th: 'เปลี่ยนเงื่อนไขชำระ: บันทึกทั้งในใบเสนอราคาและฐานข้อมูลลูกค้า (เงินสด / 30 / 60 / 90 วัน)',
            en: 'Payment term changes: captures updates in both quotations and customer defaults.',
          },
          {
            th: 'ลบใบเสนอราคา / ลบรายการค้างส่ง: เก็บหัวเอกสาร ยอดรวม และตัวอย่างรายการสินค้าเดิมไว้เปิดดูได้แม้ลบเอกสารออกแล้ว (ไม่เก็บรูปภาพ base64 ใหญ่ในประวัติ)',
            en: 'Deleted quotes/backorders: retains metadata, totals, and item previews safely (excluding bulky raw image strings).',
          },
        ],
      },
      {
        id: 'audit-filter-search',
        title: {
          th: 'การกรองหมวดหมู่ ค้นหาด่วน และสิทธิ์การลบประวัติ',
          en: 'Filtering, Quick Search & Deletion Rights',
        },
        description: {
          th: 'เลือกแท็บหมวดหมู่ด้านบนหรือกด F / ด บนคีย์บอร์ดเพื่อค้นหาข้อมูลย้อนหลังได้ทันที',
          en: 'Switch category tabs or press F (Thai ด) on desktop to search audit entries quickly.',
        },
        details: [
          {
            th: 'ค้นหาได้จากชื่อผู้ทำรายการ เลขที่เอกสาร รหัสสินค้า หรือชื่อร้านค้า',
            en: 'Search by actor username, document number, product SKU, or customer name.',
          },
          {
            th: 'คลิกปุ่มแสดงรายการสินค้าในบันทึกการลบ เพื่อตรวจดูรายละเอียดสินค้าที่อยู่ในเอกสารเดิม',
            en: 'Expand deleted-document entries to inspect the original line items.',
          },
          {
            th: 'ผู้ใช้ทุกระดับสิทธิ์ดูและค้นหาประวัติได้ แต่เฉพาะ Super Admin เท่านั้นที่สามารถลบรายรายการหรือล้างประวัติทั้งหมดได้',
            en: 'All roles can view and search; only Super Admin can delete individual entries or clear audit history.',
          },
        ],
      },
    ],
  },

  // 10. Users (Super Admin only)
  {
    id: 'users',
    title: {
      th: 'จัดการผู้ใช้งานระบบ (Super Admin)',
      en: 'User Management (Super Admin)',
    },
    shortTitle: {
      th: 'จัดการผู้ใช้',
      en: 'Users',
    },
    summary: {
      th: 'ขั้นตอนสร้างบัญชีผู้ใช้งาน กำหนดระดับสิทธิ์ ข้อมูลผู้ติดต่อบนใบเสนอราคา และเปิด–ปิดหรือลบบัญชีอย่างปลอดภัย',
      en: 'Create accounts, assign permission roles, populate quotation contact info, and safely toggle or remove users',
    },
    allowedRoles: SUPER_ADMIN_ONLY,
    kind: 'steps',
    steps: [
      {
        id: 'users-create-edit',
        title: {
          th: 'เพิ่มและแก้ไขบัญชีผู้ใช้งาน',
          en: 'Add & Edit User Accounts',
        },
        description: {
          th: 'กำหนด Username, Password, ชื่อที่แสดง, เบอร์โทร และระดับสิทธิ์ให้ชัดเจน',
          en: 'Set Username, Password, display name, phone number, and access role for each team member.',
        },
        details: [
          {
            th: 'ระดับสิทธิ์มี 3 ระดับ: Super Admin (จัดการทั้งหมดรวมผู้ใช้และล้างประวัติ) · Admin (จัดการสินค้า ลูกค้า ค้างส่ง รูปภาพ และซิงค์) · Sale (งานขาย ใบเสนอราคา และดูข้อมูลค้างส่งแบบอ่านอย่างเดียว)',
            en: 'Three roles: Super Admin (full control incl. users & audit cleanup) · Admin (catalog, customers, backorders, photos & sync) · Sale (sales quotes & read-only backorders).',
          },
          {
            th: 'ชื่อที่แสดงและเบอร์โทรของบัญชี Admin และ Sale จะถูกดึงไปใส่ในช่องผู้ติดต่อบนใบเสนอราคาโดยอัตโนมัติ',
            en: 'Admin and Sale display names and phone numbers automatically populate the contact block on quotations.',
          },
        ],
      },
      {
        id: 'users-status-delete',
        title: {
          th: 'เปิด–ปิดสถานะ และป้องกันการลบ Super Admin คนสุดท้าย',
          en: 'Toggle Status & Last Super Admin Protection',
        },
        description: {
          th: 'ระงับสิทธิ์ชั่วคราวหรือลบบัญชีที่ไม่ได้ใช้แล้วโดยไม่กระทบประวัติเอกสารเดิม',
          en: 'Suspend or delete unused accounts without affecting past documents.',
        },
        details: [
          {
            th: 'ระบบป้องกันไม่ให้ลบบัญชีที่กำลังเข้าสู่ระบบอยู่ และป้องกันไม่ให้ลบหรือปิดใช้งาน Super Admin ที่ใช้งานได้คนสุดท้ายของระบบ',
            en: 'Prevents deleting your own active session and prevents removing or disabling the last active Super Admin.',
          },
          {
            th: 'บนมือถือและแท็บเล็ตสามารถปัดการ์ดรายชื่อผู้ใช้ไปทางซ้ายเพื่อเลือก "แก้ไข" หรือ "ลบ" และรองรับปุ่ม "เลิกทำ (Undo)" หากกดลบผิด',
            en: 'On mobile/tablet, swipe a user card left for Edit/Delete; Undo recovers accidental deletions immediately.',
          },
        ],
      },
    ],
  },

  // 11. Sync & Notifications
  {
    id: 'sync-notifications',
    title: {
      th: 'การซิงค์ข้อมูล Google Sheets และแจ้งเตือนเรียลไทม์',
      en: 'Google Sheets Sync & Real-Time Alerts',
    },
    shortTitle: {
      th: 'ซิงค์ & แจ้งเตือน',
      en: 'Sync & Alerts',
    },
    summary: {
      th: 'การทำงานของการอัปเดตสดข้ามเครื่อง การเปิดรับแจ้งเตือนพื้นหลัง (Push) และการเชื่อมต่อ Google Sheets',
      en: 'How real-time cross-device updates, background push notifications, and Google Sheets synchronization work',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'sync-realtime-notif',
        title: {
          th: 'การแจ้งเตือนเรียลไทม์และป้ายตัวเลขบนไอคอนแอป',
          en: 'Real-Time Alerts & App Icon Badges',
        },
        description: {
          th: 'ทุกครั้งที่มีการเพิ่ม/แก้ไขข้อมูลสำคัญ ระบบจะส่งการแจ้งเตือนไปทุกเครื่องที่เชื่อมต่อทันที',
          en: 'Major updates trigger instant alerts across all connected devices.',
        },
        details: [
          {
            th: 'กดไอคอนกระดิ่งมุมขวาบนเพื่อดูรายการแจ้งเตือนล่าสุด กดเปิดดูรายการที่เกี่ยวข้อง หรือกดล้างรายการที่อ่านแล้ว',
            en: 'Tap the bell icon to inspect recent alerts, jump to related records, or clear read items.',
          },
          {
            th: 'เมื่อติดตั้งเว็บแอปลงเครื่อง (PWA) และอนุญาตการแจ้งเตือน ระบบจะแสดงป้ายตัวเลขบนไอคอนแอปและส่งแจ้งเตือนพื้นหลังได้แม้ปิดหน้าเว็บอยู่',
            en: 'After installing the PWA and granting notification permission, icon badges display unread counts and push alerts arrive even when closed.',
          },
        ],
      },
      {
        id: 'sync-google-sheets',
        title: {
          th: 'การเชื่อมต่อและดึง–ส่งข้อมูล Google Sheets (Admin / Super Admin)',
          en: 'Google Sheets Connection & Sync (Admin / Super Admin)',
        },
        description: {
          th: 'คลิกที่สถานะการซิงค์เพื่อตรวจสอบการเชื่อมต่อ ดึงข้อมูลล่าสุด หรือส่งข้อมูลขึ้น Google Sheets',
          en: 'Click the sync status indicator to check connection health, pull latest updates, or push changes to Google Sheets.',
        },
        details: [
          {
            th: 'แท็บมาตรฐานที่ระบบจัดการ ได้แก่ Price list, QuotationHistory, ลูกค้า, รายการค้างส่ง, รูปภาพค้างส่ง และ Users (เฉพาะ Super Admin)',
            en: 'Standard tabs include Price list, QuotationHistory, Customers, Backorders, Backorder Images, and Users (Super Admin only).',
          },
          {
            th: 'เมื่อบันทึกหรือแก้ไขข้อมูลในระบบ ระบบจะอัปเดตขึ้น Google Sheets ให้อัตโนมัติพร้อมแสดงเวลาอัปเดตล่าสุด',
            en: 'Changes saved inside the app automatically sync back to Google Sheets and update the last-synced timestamp.',
          },
          {
            th: 'เมื่อดึงข้อมูลราคาใหม่จากแท็บ Price list ระบบจะตรวจจับความเปลี่ยนแปลงและบันทึกลงหน้า "ประวัติแก้ไข (Audit Log)" ให้โดยอัตโนมัติ',
            en: 'Price changes pulled from the Price list tab are automatically recorded in the Audit Log.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },

  // 12. Mobile, PWA, Undo & Keyboard Shortcuts
  {
    id: 'mobile-tips',
    title: {
      th: 'มือถือ/แท็บเล็ต, การติดตั้งแอป, Undo และคีย์ลัด',
      en: 'Mobile Gestures, PWA Install, Undo & Shortcuts',
    },
    shortTitle: {
      th: 'มือถือ & ปุ่มลัด',
      en: 'Tips & Shortcuts',
    },
    summary: {
      th: 'รวมเคล็ดลับทำงานไวทั้งบนมือถือ แท็บเล็ต และคอมพิวเตอร์ พร้อมตารางคีย์ลัดคีย์บอร์ดครบทุกปุ่ม',
      en: 'Productivity tips across mobile, tablet, and desktop including a complete keyboard shortcut reference table',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    referenceTables: [
      {
        title: {
          th: 'ตารางคีย์ลัดคีย์บอร์ด (คอมพิวเตอร์)',
          en: 'Keyboard Shortcuts Reference (Desktop)',
        },
        columns: [
          { th: 'ปุ่มลัด', en: 'Shortcut' },
          { th: 'หน้าที่', en: 'Action' },
          { th: 'หน้าที่ใช้งานได้', en: 'Where' },
        ],
        rows: [
          {
            syntax: { th: 'Ctrl + K / Cmd + K', en: 'Ctrl + K / Cmd + K' },
            meaning: { th: 'เปิดเมนูค้นหาคำสั่งด่วน (Command Palette)', en: 'Open Command Palette' },
            example: { th: 'ทุกหน้า (รองรับคีย์บอร์ดไทย)', en: 'Every page (Thai layout safe)' },
          },
          {
            syntax: { th: 'F (หรือแป้นไทย ด)', en: 'F (or Thai ด)' },
            meaning: { th: 'โฟกัสช่องค้นหาอย่างรวดเร็ว', en: 'Quick-focus search box' },
            example: { th: 'หน้าประวัติแก้ไข & หน้ารายการ', en: 'Audit Log & searchable views' },
          },
          {
            syntax: { th: '↑ ↓ ← →', en: '↑ ↓ ← →' },
            meaning: { th: 'เลื่อนแถวรายการสินค้า ตาราง และช่องกรอก', en: 'Move across rows and grid cells' },
            example: { th: 'สินค้า, ใบเสนอราคา, ค้างส่ง', en: 'Products, Quotation, Backorders' },
          },
          {
            syntax: { th: 'Enter', en: 'Enter' },
            meaning: { th: 'เลือกสินค้า ยืนยันจำนวน (และปัดแพ็กอัตโนมัติ)', en: 'Select item or commit qty (auto pack snap)' },
            example: { th: 'ช่องค้นหาและตารางกรอกข้อมูล', en: 'Search & entry grids' },
          },
          {
            syntax: { th: 'Esc', en: 'Esc' },
            meaning: { th: 'ปิดหน้าต่างที่เปิดอยู่ หรือล้างคำค้นหา', en: 'Close modal or clear active search' },
            example: { th: 'ทุกหน้าที่มีช่องค้นหา / โมดัล', en: 'Search bars & modals' },
          },
        ],
      },
    ],
    steps: [
      {
        id: 'tips-back-nav',
        title: {
          th: 'ท่าทางมือถือ/แท็บเล็ต: ย้อนกลับ ปัดซ้าย และดึงลงรีเฟรช',
          en: 'Mobile & Tablet Gestures: Back, Swipe & Pull-to-Refresh',
        },
        description: {
          th: 'ออกแบบให้ใช้งานมือเดียวบนมือถือและแท็บเล็ตได้ลื่นไหลเหมือนแอปเนทีฟ',
          en: 'Built for smooth one-handed mobile and tablet navigation.',
        },
        details: [
          {
            th: 'ปุ่มย้อนกลับ / ปัดขอบจอ: จะย้อนตามลำดับจากหน้าต่างรายละเอียด → หน้าก่อนหน้า → หน้าหลัก และกดย้อนกลับที่หน้าหลักอีกครั้งจึงออกจากแอป',
            en: 'Back button / edge swipe steps back cleanly from modals → previous page → Home without accidentally closing the app.',
          },
          {
            th: 'ปัดการ์ดไปทางซ้าย (Swipe Left): แสดงปุ่ม "แก้ไข" และ "ลบ" ในหน้าสินค้า ลูกค้า ข้อมูลค้างส่ง และผู้ใช้',
            en: 'Swipe Left on cards in Products, Customers, Backorders, and Users to reveal Edit/Delete buttons.',
          },
          {
            th: 'ดึงลงเพื่อรีเฟรช (Pull to Refresh): เมื่ออยู่ด้านบนสุดของหน้าใดก็ได้ ให้ดึงหน้าจอลงแล้วปล่อยเพื่อซิงค์ข้อมูลล่าสุด',
            en: 'Pull down from the top of any screen and release to trigger a fresh sync.',
          },
        ],
      },
      {
        id: 'tips-pwa-install',
        title: {
          th: 'การติดตั้งเป็นแอปลงเครื่อง (PWA)',
          en: 'Installing as a Home Screen App (PWA)',
        },
        description: {
          th: 'ติดตั้งไว้บนหน้าจอโฮมเพื่อเปิดเร็วขึ้น ใช้งานเต็มจอ และรองรับป้ายตัวเลขแจ้งเตือน',
          en: 'Install on your home screen or desktop for full-screen launch and notification badges.',
        },
        details: [
          {
            th: 'Android / Chrome / Edge: กดปุ่ม "ติดตั้งแอป" ที่แถบด้านบนแล้วกดยืนยันติดตั้ง',
            en: 'Android / Chrome / Edge: tap "Install App" in the header and confirm installation.',
          },
          {
            th: 'iPhone / iPad (Safari): กดปุ่ม "ติดตั้งแอป" เพื่อดูคำแนะนำ หรือกดปุ่มแชร์ (Share) → "เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)"',
            en: 'iPhone / iPad (Safari): tap "Install App" for guided steps, or use Share → "Add to Home Screen".',
          },
        ],
      },
      {
        id: 'tips-undo',
        title: {
          th: 'ระบบเลิกทำ (Undo Toast) ป้องกันการลบผิดพลาด',
          en: 'Undo Toast Protection',
        },
        description: {
          th: 'ทุกครั้งที่ลบสินค้า ลูกค้า ใบเสนอราคา ค้างส่ง หรือผู้ใช้ จะมีปุ่ม "เลิกทำ" แสดงให้กู้กลับได้ทันที',
          en: 'Deleting supported records displays an Undo toast banner for instant recovery.',
        },
        details: [
          {
            th: 'ข้อความในป๊อบอัพเลิกทำจะเปลี่ยนภาษาตามโหมด TH / EN ทันทีแม้กำลังแสดงอยู่',
            en: 'Toast text updates immediately when switching between TH and EN.',
          },
          {
            th: 'กดปุ่มกากบาท (X) บนป๊อบอัพเมื่อต้องการปิดแจ้งเตือนและยืนยันการลบล่าสุดทันที',
            en: 'Tap the close (X) button to dismiss the toast and confirm the deletion right away.',
          },
        ],
      },
    ],
  },

  // 13. Interactive Sample
  {
    id: 'sample',
    title: {
      th: 'ตัวอย่างใบเสนอราคาแบบโต้ตอบได้',
      en: 'Interactive Quotation Sample',
    },
    shortTitle: {
      th: 'ตัวอย่างเอกสาร',
      en: 'Live Sample',
    },
    summary: {
      th: 'ทดลองปรับเงื่อนไขชำระเงิน สินค้าแถม VAT 7% และหมายเหตุภายใน เพื่อดูผลลัพธ์จริงบนกระดาษ A4 ได้ทันที',
      en: 'Try changing payment terms, free items, 7% VAT, and internal notes to preview the real A4 output live',
    },
    allowedRoles: ALL_ROLES,
    kind: 'sample',
    steps: [],
  },
];

export function getVisibleGuideChapters(role: UserRole): GuideChapter[] {
  return GUIDE_CHAPTERS.filter((chapter) => chapter.allowedRoles.includes(role)).map(
    (chapter) => ({
      ...chapter,
      steps: chapter.steps.filter(
        (step) => !step.allowedRoles || step.allowedRoles.includes(role)
      ),
      permissionTable: chapter.permissionTable?.filter(
        (row) => !row.allowedRoles || row.allowedRoles.includes(role)
      ),
      notes: chapter.notes?.filter(
        (note) => !note.allowedRoles || note.allowedRoles.includes(role)
      ),
    })
  );
}

export function filterGuideChaptersByQuery(
  chapters: readonly GuideChapter[],
  rawQuery: string,
  lang: Language
): GuideChapter[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...chapters];

  return chapters.filter((chapter) => {
    const haystackParts: string[] = [
      pickText(chapter.title, lang),
      pickText(chapter.shortTitle, lang),
      pickText(chapter.summary, lang),
    ];
    for (const step of chapter.steps) {
      haystackParts.push(pickText(step.title, lang), pickText(step.description, lang));
      for (const detail of step.details) {
        haystackParts.push(pickText(detail, lang));
      }
      if (step.tip) haystackParts.push(pickText(step.tip, lang));
    }
    if (chapter.permissionTable) {
      for (const row of chapter.permissionTable) {
        haystackParts.push(
          pickText(row.feature, lang),
          pickText(row.users, lang),
          pickText(row.admin, lang),
          pickText(row.superAdmin, lang)
        );
      }
    }
    if (chapter.referenceTables) {
      for (const table of chapter.referenceTables) {
        haystackParts.push(pickText(table.title, lang));
        for (const row of table.rows) {
          haystackParts.push(
            pickText(row.syntax, lang),
            pickText(row.meaning, lang),
            pickText(row.example, lang)
          );
        }
      }
    }
    if (chapter.notes) {
      for (const note of chapter.notes) {
        haystackParts.push(pickText(note.text, lang));
      }
    }
    return haystackParts.join(' ').toLowerCase().includes(q);
  });
}

export function clampGuidePageIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(total - 1, Math.floor(index)));
}
