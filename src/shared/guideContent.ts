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

export interface GuideChapter {
  id: string;
  title: LocalizedText;
  shortTitle: LocalizedText;
  summary: LocalizedText;
  allowedRoles: readonly UserRole[];
  kind: 'steps' | 'sample';
  permissionTable?: GuidePermissionRow[];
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
  {
    id: 'overview',
    title: {
      th: 'เริ่มต้นใช้งานและสิทธิ์การใช้งาน',
      en: 'Getting Started & Role Permissions',
    },
    shortTitle: {
      th: 'เริ่มต้น & สิทธิ์',
      en: 'Start & Roles',
    },
    summary: {
      th: 'ภาพรวมหน้าหลัก โครงสร้างเมนู และขอบเขตสิทธิ์การใช้งานที่เปิดให้บัญชีของคุณเข้าถึง',
      en: 'Overview of the home dashboard, navigation menu, and permissions available to your account',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    permissionTable: [
      {
        feature: { th: 'หน้าหลัก', en: 'Home Dashboard' },
        users: { th: 'ดูภาพรวมและทางลัด', en: 'View summary & shortcuts' },
        admin: { th: 'ดูภาพรวมทั้งหมด', en: 'Full overview' },
        superAdmin: { th: 'ดูภาพรวมทั้งหมด', en: 'Full overview' },
      },
      {
        feature: { th: 'รายการสินค้า', en: 'Price List' },
        users: { th: 'ค้นหาและเลือกเข้าใบเสนอราคา', en: 'Search & select for quote' },
        admin: { th: 'เพิ่ม / แก้ไข / ลบสินค้า', en: 'Add / Edit / Delete' },
        superAdmin: { th: 'เพิ่ม / แก้ไข / ลบสินค้า', en: 'Add / Edit / Delete' },
      },
      {
        feature: { th: 'สร้างใบเสนอราคา', en: 'Quotation Builder' },
        users: { th: 'สร้าง / แก้ไข / ส่งออกเอกสาร', en: 'Build / Edit / Export' },
        admin: { th: 'สร้าง / แก้ไข / ส่งออกเอกสาร', en: 'Build / Edit / Export' },
        superAdmin: { th: 'สร้าง / แก้ไข / ส่งออกเอกสาร', en: 'Build / Edit / Export' },
      },
      {
        feature: {
          th: 'ค้นหาอัจฉริยะ (จำราคาล่าสุดลูกค้า)',
          en: 'Smart Search (Customer Last Price)',
        },
        users: { th: 'ไม่มีสิทธิ์เข้าถึง', en: 'No access' },
        admin: {
          th: 'จำราคาขายล่าสุดของลูกค้าแต่ละราย',
          en: 'Remembers each customer’s last quoted price',
        },
        superAdmin: {
          th: 'จำราคาขายล่าสุดของลูกค้าแต่ละราย',
          en: 'Remembers each customer’s last quoted price',
        },
        allowedRoles: ADMIN_ROLES,
      },
      {
        feature: { th: 'ประวัติใบเสนอราคา', en: 'Quotation History' },
        users: { th: 'ดู / แก้ไข / ทำซ้ำ', en: 'View / Edit / Duplicate' },
        admin: { th: '+ แปลงเป็นค้างส่ง / ลบ', en: '+ Convert to backorder / Delete' },
        superAdmin: { th: '+ แปลงเป็นค้างส่ง / ลบ', en: '+ Convert to backorder / Delete' },
      },
      {
        feature: { th: 'ฐานข้อมูลลูกค้า', en: 'Customers' },
        users: { th: 'เพิ่ม / แก้ไข / เริ่มเสนอราคา', en: 'Add / Edit / Start quote' },
        admin: { th: '+ ลบข้อมูลลูกค้า', en: '+ Delete customer' },
        superAdmin: { th: '+ ลบข้อมูลลูกค้า', en: '+ Delete customer' },
      },
      {
        feature: { th: 'รายการค้างส่ง (บันทึก)', en: 'Backorders (Entry)' },
        users: { th: 'ไม่มีสิทธิ์เข้าถึง', en: 'No access' },
        admin: { th: 'บันทึก / แก้ไขรายการค้างส่ง', en: 'Create / Edit backorders' },
        superAdmin: { th: 'บันทึก / แก้ไขรายการค้างส่ง', en: 'Create / Edit backorders' },
        allowedRoles: ADMIN_ROLES,
      },
      {
        feature: { th: 'ข้อมูลค้างส่งและรูปภาพ', en: 'Backorder Records & Images' },
        users: { th: 'ดูรายละเอียดและรูปภาพ (อ่านอย่างเดียว)', en: 'View details & images (read-only)' },
        admin: { th: 'ดู / เพิ่ม-ลบรูป / แก้ไข / ลบ', en: 'View / Images / Edit / Delete' },
        superAdmin: { th: 'ดู / เพิ่ม-ลบรูป / แก้ไข / ลบ', en: 'View / Images / Edit / Delete' },
      },
      {
        feature: { th: 'ซิงค์ Google Sheets', en: 'Google Sheets Sync' },
        users: { th: 'ดูสถานะการซิงค์ล่าสุด', en: 'View latest sync status' },
        admin: { th: 'เชื่อมต่อ / ดึง-ส่งข้อมูล (ยกเว้นผู้ใช้)', en: 'Connect / Pull-Push (no Users tab)' },
        superAdmin: { th: 'เชื่อมต่อ / ดึง-ส่งข้อมูลครบทุกแท็บ', en: 'Full sync including Users tab' },
      },
      {
        feature: { th: 'ประวัติการแก้ไข', en: 'Audit Log / Edit History' },
        users: { th: 'เข้าดูประวัติย้อนหลังได้ทั้งหมด (ไม่สามารถลบข้อมูล)', en: 'View full edit history (read-only)' },
        admin: { th: 'เข้าดูประวัติย้อนหลังได้ทั้งหมด (ไม่สามารถลบข้อมูล)', en: 'View full edit history (read-only)' },
        superAdmin: { th: 'ตรวจสอบย้อนหลังและลบ / ล้างประวัติได้', en: 'View history & delete/clear audit logs' },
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
          th: 'เข้าสู่ระบบและตรวจสอบหน้าหลัก',
          en: 'Sign In & Check the Home Dashboard',
        },
        description: {
          th: 'เมื่อเข้าสู่ระบบสำเร็จ หน้าแรกจะแสดงข้อมูลสรุปตามสิทธิ์บัญชีของคุณทันที',
          en: 'After signing in, the Home Dashboard displays live summaries matched to your account role.',
        },
        details: [
          {
            th: 'การ์ดด้านบนแสดงกิจกรรมล่าสุดตามลำดับแรก ถัดมาเป็นรายการค้างส่งและทางลัดด่วน',
            en: 'Recent activity appears first, followed by backorder summaries and quick shortcuts.',
          },
          {
            th: 'ส่วนสัดส่วนจำนวนสินค้าแยกตามประเภทอยู่ท้ายสุด สามารถคลิกเพื่อกรองหน้าสินค้าได้ทันที',
            en: 'The product category breakdown appears at the bottom and can be clicked to filter the Price List.',
          },
          {
            th: 'ชื่อผู้ใช้งานที่กำลังใช้งานจะแสดงอยู่ที่มุมเมนูด้านข้าง (คอมพิวเตอร์/แท็บเล็ต) หรือเมนูเพิ่มเติม (มือถือ)',
            en: 'Your active account name is shown at the bottom of the sidebar (desktop/tablet) or in the More menu (mobile).',
          },
        ],
      },
      {
        id: 'overview-nav',
        title: {
          th: 'การสลับหน้าและกลับหน้าหลักอย่างรวดเร็ว',
          en: 'Navigating Pages & Returning Home',
        },
        description: {
          th: 'สามารถสลับหน้าทำงานได้จากแถบเมนูด้านซ้าย (คอมพิวเตอร์/แท็บเล็ต) หรือแถบเมนูด้านล่าง (มือถือ)',
          en: 'Switch between workspaces using the left sidebar (desktop/tablet) or bottom tab bar (mobile).',
        },
        details: [
          {
            th: 'คลิกที่โลโก้ ห.จ.ก.ศรีสองสกุลโลหะกิจ มุมซ้ายบนได้ทุกหน้าเพื่อกลับไปหน้าหลักเสมอ (รองรับทั้งคอมพิวเตอร์ มือถือ และแท็บเล็ต)',
            en: 'Tap the SSK logo in the top-left corner from any screen to jump straight back to Home on desktop, tablet, or mobile.',
          },
          {
            th: 'บนมือถือและแท็บเล็ต สามารถกดปุ่มย้อนกลับของเครื่องหรือปัดขอบจอเพื่อย้อนกลับทีละหน้าจนถึงหน้าหลักได้',
            en: 'On phones and tablets, use the system Back button or swipe gesture to step back page by page until Home.',
          },
        ],
      },
    ],
  },
  {
    id: 'products',
    title: {
      th: 'รายการสินค้า (Price List)',
      en: 'Price List & Product Selection',
    },
    shortTitle: {
      th: 'รายการสินค้า',
      en: 'Price List',
    },
    summary: {
      th: 'วิธีค้นหาสินค้า กรองหมวดหมู่ เลือกสินค้าเข้าใบเสนอราคา และจัดการข้อมูลสินค้าตามสิทธิ์',
      en: 'How to search products, filter categories, send items to a quotation, and manage inventory records',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'products-search',
        title: {
          th: 'ค้นหาและกรองหมวดหมู่สินค้า',
          en: 'Search & Filter Products',
        },
        description: {
          th: 'ใช้ช่องค้นหาด้านบนเพื่อหารหัสสินค้าหรือชื่อสินค้า และใช้ตัวกรองหมวดหมู่เพื่อจำกัดรายการ',
          en: 'Use the search bar for product codes or names, and filter by category to narrow results.',
        },
        details: [
          {
            th: 'พิมพ์คำค้นหาในช่องค้นหา ระบบจะกรองรายการแบบทันที',
            en: 'Type in the search field to filter products instantly.',
          },
          {
            th: 'เมื่อพิมพ์คำค้นหา จะมีปุ่มกากบาท (X) ด้านขวาในช่องค้นหา กดครั้งเดียวเพื่อล้างคำค้นและแสดงสินค้าทั้งหมด',
            en: 'Click the clear (X) button inside the search box to reset the query in one tap.',
          },
          {
            th: 'บนคอมพิวเตอร์ สามารถใช้ปุ่มลูกศรขึ้น/ลงเพื่อเลื่อนแถว และกด Enter เพื่อเลือกสินค้าได้',
            en: 'On desktop, use Arrow Up/Down keys to move rows and Enter to select an item.',
          },
        ],
      },
      {
        id: 'products-select',
        title: {
          th: 'ติ๊กเลือกสินค้าเข้าใบเสนอราคา',
          en: 'Select Items for a Quotation',
        },
        description: {
          th: 'ติ๊กเครื่องหมายถูกหน้ารายการสินค้าที่ต้องการ แล้วกดปุ่มเปิดหน้าใบเสนอราคา',
          en: 'Check the boxes beside desired products, then open the Quotation page.',
        },
        details: [
          {
            th: 'ตัวเลขจำนวนสินค้าที่เลือกจะแสดงเป็นป้ายกำกับอยู่ที่เมนู "ใบเสนอราคา"',
            en: 'The count of selected items appears as a badge on the Quotation menu item.',
          },
          {
            th: 'หากอยู่ในโหมดแก้ไขใบเสนอราคาเดิม ระบบจะเตือนเพื่อป้องกันการทับรายการหลักที่กำลังเลือกค้างไว้',
            en: 'While editing a saved quotation, edits stay locked to that document and do not overwrite your main selection.',
          },
        ],
      },
      {
        id: 'products-manage',
        title: {
          th: 'เพิ่ม แก้ไข หรือลบสินค้า (สำหรับ Admin / Super Admin)',
          en: 'Add, Edit, or Delete Products (Admin / Super Admin)',
        },
        description: {
          th: 'ผู้ดูแลสามารถเพิ่มสินค้าใหม่ แก้ไขราคา/หน่วย หรือลบสินค้าออกจากระบบได้ทันที',
          en: 'Admins can add new SKUs, adjust prices/units, or delete products directly.',
        },
        details: [
          {
            th: 'กดปุ่ม "เพิ่มสินค้า" กรอกรหัส ชื่อ บรรจุภัณฑ์ หน่วยนับ ราคา และส่วนลดหลัก แล้วกดบันทึก',
            en: 'Click Add Product, complete code, name, packaging, unit, price, and main discount, then save.',
          },
          {
            th: 'กดแก้ไขหรือลบได้ที่แถวรายการ (บนมือถือ/แท็บเล็ตสามารถปัดแถวไปทางซ้ายเพื่อเลือกคำสั่ง)',
            en: 'Edit or delete from each row (on mobile/tablet, swipe left on a row to reveal actions).',
          },
          {
            th: 'หากลบผิดสามารถกด "เลิกทำ" บนแถบแจ้งเตือนเพื่อกู้ข้อมูลสินค้ากลับมาได้ทันที',
            en: 'If you delete by mistake, tap Undo on the toast notification to restore the product immediately.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },
  {
    id: 'quotation',
    title: {
      th: 'การสร้างใบเสนอราคา',
      en: 'Building a Quotation',
    },
    shortTitle: {
      th: 'ใบเสนอราคา',
      en: 'Quotation',
    },
    summary: {
      th: 'ครบทุกขั้นตอนตั้งแต่เลือกข้อมูลลูกค้า เพิ่มรายการสินค้า คำนวณส่วนลด/VAT ดูตัวอย่าง ไปจนถึงพิมพ์ PDF หรือรูปภาพ',
      en: 'Complete steps from selecting a customer and adding items to discount/VAT math, preview, and PDF/JPG export',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'quote-customer',
        title: {
          th: 'กรอกข้อมูลลูกค้าและเงื่อนไขเอกสาร',
          en: 'Fill Customer Info & Document Terms',
        },
        description: {
          th: 'พิมพ์รหัสหรือชื่อลูกค้าเพื่อดึงข้อมูลจากฐานข้อมูลลูกค้าอัตโนมัติ หรือกรอกเองได้ทันที',
          en: 'Search by customer code or name to autofill from the customer directory, or type details manually.',
        },
        details: [
          {
            th: 'กำหนด "เงื่อนไขชำระ" ได้ 4 ตัวเลือกเท่านั้น: เงินสด, 30 วัน, 60 วัน, 90 วัน',
            en: 'Payment Terms support 4 options: Cash, 30 Days, 60 Days, and 90 Days.',
          },
          {
            th: 'เมื่อเลือก "เงินสด" หรือ "30 วัน" ระบบจะเปิดใช้ส่วนลดเงินสดให้อัตโนมัติสำหรับรายการสถานะปกติ',
            en: 'Selecting Cash or 30 Days automatically enables eligible cash discounts on Normal items.',
          },
          {
            th: 'เปิดตัวเลือก VAT 7% เมื่อต้องการคำนวณภาษีเพิ่มและแสดงช่องเลขผู้เสียภาษีบนเอกสาร',
            en: 'Toggle 7% VAT to compute tax on the post-discount subtotal and display the customer Tax ID.',
          },
        ],
      },
      {
        id: 'quote-items',
        title: {
          th: 'เพิ่มสินค้าและตั้งค่าส่วนลดรายรายการ',
          en: 'Add Items & Configure Line Discounts',
        },
        description: {
          th: 'ค้นหาสินค้าจากแถบเพิ่มสินค้า (มีปุ่มกากบาทล้างคำค้น) หรือกดเพิ่มสินค้ากำหนดเองนอกตาราง',
          en: 'Use the quick product search bar (with clear X button), or add a custom off-catalog item.',
        },
        details: [
          {
            th: 'ลำดับการคำนวณ: หักส่วนลดหลักของรายการ → หักส่วนลดพิเศษ (%) → หักส่วนลดเงินสด',
            en: 'Calculation order: Main line discount → Extra discount (%) → Cash discount.',
          },
          {
            th: 'สถานะรายการเลือกได้ 3 แบบ: ปกติ (คิดเงินตามเงื่อนไข) / แถม (ยอด 0.00 และกำกับ (แถม)) / - (แสดงขีดไม่คิดราคา)',
            en: 'Line status options: Normal (billed) / Free (0.00 marked Free) / - (dash without charge).',
          },
          {
            th: 'สามารถสลับลำดับรายการ ขึ้น/ลง หรือลบรายการแล้วกด "เลิกทำ" เพื่อดึงคืนได้ทันที',
            en: 'Reorder rows up/down, or delete a row and tap Undo to bring it right back.',
          },
        ],
      },
      {
        id: 'quote-smart-price',
        title: {
          th: 'ค้นหาอัจฉริยะและจำราคาขายล่าสุดลูกค้า (Admin / Super Admin)',
          en: 'Smart Search & Customer Last Price Memory (Admin / Super Admin)',
        },
        description: {
          th: 'ระบบจะจำราคาขายล่าสุดของลูกค้าแต่ละรายที่เลือก มาเรียงอันดับและแสดงป้ายราคาเดิมให้อัตโนมัติ',
          en: 'Automatically remembers each customer’s last quoted price, prioritizes past items, and enables one-click price reuse.',
        },
        details: [
          {
            th: 'เมื่อเลือกชื่อหรือรหัสลูกค้า ช่องค้นหาสินค้าจะจัดอันดับสินค้าที่ลูกค้ารายนั้นเคยซื้อขึ้นก่อน พร้อมป้าย "เดิม ... ฿"',
            en: 'Once a customer is selected, product search ranks previously quoted items first and displays a "Last ... THB" badge.',
          },
          {
            th: 'ในตารางสินค้า สามารถกด "ใช้ราคานี้" เพื่อดึงราคาและส่วนลดล่าสุดมาใช้ทันที หรือกด "ดูประวัติย้อนหลัง" เพื่อตรวจสอบเทียบหลายใบ',
            en: 'Click "Use this price" on any item row to apply the customer’s last price, or click "View history" to compare past quotes.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
      {
        id: 'quote-save-export',
        title: {
          th: 'บันทึก ดูตัวอย่าง และส่งออกเอกสาร',
          en: 'Save, Preview & Export Documents',
        },
        description: {
          th: 'ตรวจสอบยอดสุทธิแล้วกดบันทึก ระบบจะออกเลขที่ใบเสนอราคา (QT...) และอัปเดตทุกเครื่องอัตโนมัติ',
          en: 'Review totals and save to generate a quotation number (QT...) synced live across devices.',
        },
        details: [
          {
            th: 'กดปุ่ม "ดูตัวอย่าง" เพื่อเปิดหน้า "ตัวอย่างใบเสนอราคา" ที่ปรับขนาดเอกสารพอดีกับหน้าจอมือถือ แท็บเล็ต และคอมพิวเตอร์อัตโนมัติ',
            en: 'Click Preview to open the Quotation Preview, automatically scaled to fit phones, tablets, and desktops.',
          },
          {
            th: 'สั่งพิมพ์/บันทึกเป็นไฟล์ PDF หรือดาวน์โหลดเป็นรูปภาพ (.jpg) สำหรับส่งต่อให้ลูกค้าได้ทันที',
            en: 'Print or save as PDF, or export a crisp JPEG image (.jpg) ready to share with customers.',
          },
        ],
      },
    ],
  },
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
      th: 'ค้นหาใบเสนอราคาย้อนหลัง เปิดแก้ไข ทำซ้ำ และ (สำหรับผู้ดูแล) แปลงเป็นรายการค้างส่งหรือลบข้อมูล',
      en: 'Search archived quotations, edit or duplicate records, and (for admins) convert to backorders or delete',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'history-search',
        title: {
          th: 'ค้นหาและดูใบเสนอราคาที่บันทึกไว้',
          en: 'Search & Review Saved Quotations',
        },
        description: {
          th: 'ใบเสนอราคาที่สร้างล่าสุดจะแสดงด้านบนสุดเสมอ รองรับค้นหาเลขที่ ชื่อลูกค้า หรือชื่อสินค้า',
          en: 'Newest quotations appear at the top. Search by quote number, customer name, or item.',
        },
        details: [
          {
            th: 'กดปุ่มกากบาท (X) ในช่องค้นหาเพื่อล้างคำค้นได้ทันที',
            en: 'Use the clear (X) button inside the search field to reset filters quickly.',
          },
          {
            th: 'กดเลือกดูเอกสารเพื่อตรวจสอบราคา เงื่อนไขชำระ หรือสั่งพิมพ์/ส่งออกรูปภาพย้อนหลังได้',
            en: 'Open any saved quote to review terms, print again, or export an updated image.',
          },
        ],
      },
      {
        id: 'history-edit-dup',
        title: {
          th: 'แก้ไขและทำซ้ำใบเสนอราคา',
          en: 'Edit & Duplicate Quotations',
        },
        description: {
          th: 'เข้าโหมดแก้ไขเพื่อปรับปรุงเอกสารเดิม หรือทำซ้ำเพื่อสร้างใบใหม่ให้ลูกค้าได้อย่างรวดเร็ว',
          en: 'Enter Edit Mode to update an existing quote, or duplicate it as a new draft.',
        },
        details: [
          {
            th: 'เมื่อเข้าแก้ไข ระบบจะล็อกอยู่ที่เลขที่ใบเสนอราคานั้นๆ และสามารถกดย้อนกลับหรือออกจากโหมดแก้ไขได้ทุกเมื่อ',
            en: 'Edit Mode locks updates to that quote number; exit Edit Mode or press Back anytime.',
          },
          {
            th: 'การทำซ้ำจะคัดลอกรายการสินค้าและลูกค้ามาสร้างเป็นใบเสนอราคาใหม่โดยไม่กระทบใบเดิม',
            en: 'Duplicating copies items and customer details into a fresh draft without altering the original.',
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
          th: 'ผู้ดูแลสามารถส่งรายการจากใบเสนอราคาไปสร้างรายการค้างส่งต่อได้ทันที หรือลบรายการที่ไม่ใช้งาน',
          en: 'Admins can convert a saved quotation straight into a backorder record or remove obsolete quotes.',
        },
        details: [
          {
            th: 'กด "แปลงเป็นรายการค้างส่ง" เพื่อคัดลอกลูกค้าและสินค้าที่เลือกไปหน้าบันทึกค้างส่งโดยไม่ต้องกรอกใหม่',
            en: 'Choose Convert to Backorder to carry customer and selected items into the backorder entry form.',
          },
          {
            th: 'หากกดลบ สามารถกด "เลิกทำ" เพื่อกู้ใบเสนอราคากลับคืนได้ทันที',
            en: 'After deleting, tap Undo on the notification banner to restore the quotation immediately.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },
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
      th: 'จัดเก็บและแก้ไขข้อมูลลูกค้าเพื่อให้ใบเสนอราคาและรายการค้างส่งดึงข้อมูลได้ถูกต้อง',
      en: 'Maintain customer records for fast, accurate autofill in quotations and backorders',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'customers-add-edit',
        title: {
          th: 'ค้นหา เพิ่ม และแก้ไขข้อมูลลูกค้า',
          en: 'Search, Add & Edit Customers',
        },
        description: {
          th: 'กรอกรหัสลูกค้า ชื่อ ที่อยู่ เลขผู้เสียภาษี เบอร์โทร การขนส่ง และเงื่อนไขชำระให้ครบถ้วน',
          en: 'Store customer code, name, address, Tax ID, phone, shipping method, and default payment term.',
        },
        details: [
          {
            th: 'คลิกปุ่ม "เริ่มใบเสนอราคา" ที่รายชื่อลูกค้าเพื่อเปิดหน้าสร้างใบเสนอราคาพร้อมดึงข้อมูลลูกค้ารายนั้นอัตโนมัติ',
            en: 'Click Start Quotation on a customer row to open a new draft pre-filled with that customer.',
          },
          {
            th: 'เงื่อนไขชำระมาตรฐานเลือกได้ 4 ตัวเลือก: เงินสด, 30 วัน, 60 วัน, 90 วัน',
            en: 'Default payment terms follow the 4 options: Cash, 30 Days, 60 Days, and 90 Days.',
          },
        ],
      },
      {
        id: 'customers-delete',
        title: {
          th: 'ลบข้อมูลลูกค้า (สำหรับ Admin / Super Admin)',
          en: 'Delete Customers (Admin / Super Admin)',
        },
        description: {
          th: 'สามารถลบข้อมูลลูกค้าที่ซ้ำหรือเลิกใช้งานแล้ว พร้อมรองรับการเลิกทำหากกดผิด',
          en: 'Remove duplicate or inactive customer entries with Undo protection.',
        },
        details: [
          {
            th: 'บนมือถือและแท็บเล็ตสามารถปัดแถวไปทางซ้ายเพื่อเลือกปุ่มลบได้',
            en: 'On phones and tablets, swipe a customer card left to reveal Delete.',
          },
          {
            th: 'กด "เลิกทำ" บนแถบแจ้งเตือนทันทีหากต้องการกู้คืนรายชื่อลูกค้า',
            en: 'Tap Undo on the confirmation toast to recover a deleted customer immediately.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },
  {
    id: 'backorder-entry',
    title: {
      th: 'บันทึกรายการค้างส่ง',
      en: 'Recording Backorders',
    },
    shortTitle: {
      th: 'รายการค้างส่ง',
      en: 'Backorder Entry',
    },
    summary: {
      th: 'ขั้นตอนบันทึกรายการค้างส่ง การเลือกวันที่รูปแบบ วัน/เดือน/ปี และการกำหนดวันส่งแยกรายสินค้า',
      en: 'Steps for recording backorders, using the DD/MM/YYYY date picker, and setting per-item delivery dates',
    },
    allowedRoles: ADMIN_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'bo-entry-details',
        title: {
          th: 'กรอกรายละเอียดค้างส่งและข้อมูลลูกค้า',
          en: 'Enter Backorder Details & Customer Info',
        },
        description: {
          th: 'ระบุวันที่ เลขที่ PO ข้อมูลลูกค้า การขนส่ง และหมายเหตุให้ครบถ้วน',
          en: 'Fill in the order date, PO number, customer details, shipping method, and remarks.',
        },
        details: [
          {
            th: 'ช่อง "วันที่ *" แสดงเรียงแบบ วัน/เดือน/ปี และปฏิทินจะปรับรูปแบบตามภาษาที่เลือก (TH / EN) อัตโนมัติ',
            en: 'The Date field uses DD/MM/YYYY order with a calendar adapted automatically to TH/EN mode.',
          },
          {
            th: 'พิมพ์รหัสหรือชื่อลูกค้าเพื่อเลือกจากฐานข้อมูลลูกค้า หรือกรอกข้อมูลเองได้ทันที',
            en: 'Type a customer code or name to pick from the directory, or enter details manually.',
          },
        ],
      },
      {
        id: 'bo-entry-items',
        title: {
          th: 'เพิ่มรายการสินค้าและกำหนดวันส่งแต่ละรายการ',
          en: 'Add Items & Set Per-Item Delivery Dates',
        },
        description: {
          th: 'ค้นหาสินค้าจากแถบด้านบน (มีปุ่มกากบาทล้างคำค้น) หรือกดเพิ่มสินค้ากำหนดเอง',
          en: 'Search products from the top bar (with clear X button) or add custom items.',
        },
        details: [
          {
            th: 'ร้านค้าเดียวกันสามารถมีหลายวันส่งได้ โดยปรับช่อง "วันส่ง" แยกในแต่ละรายการสินค้า',
            en: 'Assign different delivery dates per item row when shipments for the same store are staggered.',
          },
          {
            th: 'กดบันทึกเมื่อข้อมูลครบ รายการจะถูกอัปเดตไปยังทุกเครื่องและส่งขึ้นแท็บ "รายการค้างส่ง" ใน Google Sheets ทันที',
            en: 'Click Save to push the record live to all devices and to the Backorders tab in Google Sheets.',
          },
        ],
        tip: {
          th: 'หากต้องการแนบรูปภาพประกอบ ให้ไปคลิกที่รายการนั้นในหน้า "ข้อมูลค้างส่ง" เพื่อเพิ่มและดูรูปภาพ',
          en: 'To attach images, open the saved item in the Backorder Records page and click Add Image.',
        },
      },
    ],
  },
  {
    id: 'backorder-records',
    title: {
      th: 'ข้อมูลค้างส่งและรูปภาพ',
      en: 'Backorder Records & Images',
    },
    shortTitle: {
      th: 'ข้อมูลค้างส่ง',
      en: 'Backorder Info',
    },
    summary: {
      th: 'การค้นหา ดูรายละเอียดและรูปภาพอัตโนมัติ พร้อมการเพิ่ม/ลบรูปภาพที่เก็บใน Google Sheets',
      en: 'Searching records, auto-viewing detail images, and managing photos synced to Google Sheets',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'bo-rec-browse',
        title: {
          th: 'ค้นหาและดูข้อมูลค้างส่ง',
          en: 'Search & Browse Backorder Records',
        },
        description: {
          th: 'เลือกสลับมุมมองแบบแยกตามร้านค้าหรือตาราง และพิมพ์ค้นหาด้วยรหัส ชื่อร้าน หรือเลข PO',
          en: 'Switch between store-grouped cards and table view, and search by code, store, or PO.',
        },
        details: [
          {
            th: 'กดปุ่มกากบาท (X) ในช่องค้นหาเพื่อล้างคำค้นได้ในคลิกเดียว',
            en: 'Click the clear (X) button in the search bar to reset your filter immediately.',
          },
          {
            th: 'คลิกที่รายการค้างส่งใดก็ได้ เพื่อเปิดหน้าต่างรายละเอียดและแสดงรูปภาพที่แนบไว้โดยอัตโนมัติ',
            en: 'Click any backorder entry to open its detail modal and view attached images automatically.',
          },
          {
            th: 'คลิกที่รูปภาพหรือปุ่ม "ขยาย" เพื่อดูรูปขนาดเต็มจอได้ทั้งบนมือถือ แท็บเล็ต และคอมพิวเตอร์',
            en: 'Tap an image or click Zoom to inspect it fullscreen on mobile, tablet, or desktop.',
          },
        ],
      },
      {
        id: 'bo-rec-images',
        title: {
          th: 'เพิ่มและลบรูปภาพประกอบรายการ (Admin / Super Admin)',
          en: 'Add & Delete Backorder Images (Admin / Super Admin)',
        },
        description: {
          th: 'แนบรูปภาพได้สูงสุด 6 รูปต่อรายการ ระบบจะบีบอัดและเก็บลงชีทให้อัตโนมัติ',
          en: 'Attach up to 6 photos per backorder; images are automatically compressed and stored in Google Sheets.',
        },
        details: [
          {
            th: 'คลิกรายการค้างส่งเพื่อเปิดหน้าต่างรายละเอียด แล้วกดปุ่ม "เพิ่มรูปภาพ" เพื่อเลือกรูปจากเครื่องหรือถ่ายภาพ',
            en: 'Open a record’s detail window and click Add Image to pick photos from your device or camera.',
          },
          {
            th: 'ระบบจะบีบอัดรูปภาพให้โหลดเร็ว (ไม่เกิน 1 วินาที) และแบ่งจัดเก็บในแท็บ "รูปภาพค้างส่ง" บน Google Sheets อัตโนมัติเพื่อไม่ให้เกินขีดจำกัดเซลล์',
            en: 'Images are optimized to load in under 1 second and stored across chunks in the Google Sheets image tab safely under cell limits.',
          },
          {
            th: 'บนมือถือและแท็บเล็ตสามารถปัดการ์ดไปทางซ้ายเพื่อเลือก "แก้ไข" หรือ "ลบ" รายการได้ (จึงซ่อนปุ่มซ้ำบนการ์ดเพื่อความสะอาดตา)',
            en: 'On phones and tablets, swipe a card left to access Edit or Delete actions.',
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
  {
    id: 'audit-log',
    title: {
      th: 'ประวัติการแก้ไข',
      en: 'Audit Log & Change History',
    },
    shortTitle: {
      th: 'ประวัติการแก้ไข',
      en: 'Audit Log',
    },
    summary: {
      th: 'ตรวจสอบย้อนหลังว่าใครเป็นผู้แก้ไขราคาสินค้า เปลี่ยนเงื่อนไขชำระ หรือลบใบเสนอราคา/ค้างส่ง เมื่อไร พร้อมเทียบค่าเดิมและค่าใหม่',
      en: 'Track who changed product prices, altered payment terms, or deleted quotations/backorders, when it happened, and inspect previous values',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'audit-overview',
        title: {
          th: 'รายการที่ระบบบันทึกย้อนหลังอัตโนมัติ',
          en: 'Automatically Tracked Events',
        },
        description: {
          th: 'ทุกการเปลี่ยนแปลงสำคัญจากผู้ใช้งานทุกระดับสิทธิ์จะถูกบันทึกชื่อผู้ใช้ บทบาท วัน-เวลา และค่าเดิมไว้ตรวจสอบทันที',
          en: 'Key changes across all roles are recorded automatically with actor name, role, timestamp, and previous values.',
        },
        details: [
          {
            th: 'แก้ไขราคาสินค้า: แสดงราคาต่อหน่วย ส่วนลดหลัก และส่วนลดเงินสด ค่าเดิมเทียบค่าใหม่ชัดเจน',
            en: 'Product price edits: compares previous vs. new unit price, main discount, and cash discount.',
          },
          {
            th: 'เปลี่ยนเงื่อนไขชำระ: บันทึกทั้งการเปลี่ยนในใบเสนอราคาและฐานข้อมูลลูกค้า (เงินสด / 30 / 60 / 90 วัน)',
            en: 'Payment term changes: captures updates made on quotations and customer defaults (Cash / 30 / 60 / 90 Days).',
          },
          {
            th: 'ลบใบเสนอราคา / ค้างส่ง: เก็บข้อมูลหัวเอกสาร ยอดรวม และรายการสินค้าเดิมไว้ให้เปิดดูย้อนหลังได้แม้ลบออกแล้ว',
            en: 'Deleted quotations & backorders: retains document metadata, totals, and item previews for retrospective inspection.',
          },
        ],
      },
      {
        id: 'audit-filter-search',
        title: {
          th: 'การกรองหมวดหมู่และค้นหาประวัติย้อนหลัง',
          en: 'Filtering & Searching Change Logs',
        },
        description: {
          th: 'เลือกแท็บหมวดหมู่ด้านบนหรือกด F / ด บนคีย์บอร์ดเพื่อค้นหาชื่อผู้ทำรายการ เลขเอกสาร รหัสสินค้า หรือชื่อร้านค้าได้ทันที',
          en: 'Switch category tabs or press F (or Thai ด) on desktop to search by actor, document number, SKU, or customer name.',
        },
        details: [
          {
            th: 'คลิกปุ่มแสดงรายการสินค้าในบันทึกการลบ เพื่อดูรายละเอียดรายการที่ถูกลบออกทั้งหมด',
            en: 'Expand the item preview button on deleted records to inspect the items that belonged to that document.',
          },
          {
            th: 'ผู้ใช้งานทุกสิทธิ์สามารถเข้าดูและค้นหาประวัติย้อนหลังได้ แต่เฉพาะ Super Admin เท่านั้นที่สามารถลบหรือล้างรายการประวัติการแก้ไขได้',
            en: 'Every role can view and search edit history, while only Super Admin can delete individual records or clear audit history.',
          },
        ],
      },
    ],
  },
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
      th: 'ขั้นตอนสร้างบัญชีผู้ใช้งาน กำหนดระดับสิทธิ์ และเปิด–ปิดการใช้งานบัญชี',
      en: 'How to create accounts, assign permission roles, and enable or disable user access',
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
          th: 'กำหนด Username, Password, ชื่อที่แสดง, เบอร์โทร และสิทธิ์การใช้งานให้ชัดเจน',
          en: 'Configure Username, Password, display name, phone number, and access role for each account.',
        },
        details: [
          {
            th: 'ระดับสิทธิ์มี 3 ระดับ: Super Admin (จัดการได้ทั้งหมดรวมผู้ใช้) · Admin (จัดการสินค้า ลูกค้า ประวัติ ค้างส่ง) · Sale (งานขายและใบเสนอราคา + ดูข้อมูลค้างส่ง)',
            en: 'Three roles: Super Admin (full control incl. users) · Admin (products, customers, history, backorders) · Sale (sales quotes + view backorders).',
          },
          {
            th: 'ข้อมูลเบอร์โทรและชื่อที่แสดงของ Admin / Sale จะถูกนำไปแสดงเป็นผู้ติดต่อบนใบเสนอราคาโดยอัตโนมัติ',
            en: 'Admin/Sale display names and phone numbers populate the quotation contact block automatically.',
          },
        ],
      },
      {
        id: 'users-status-delete',
        title: {
          th: 'เปิด-ปิดสถานะและลบบัญชีผู้ใช้งาน',
          en: 'Toggle Status & Delete Accounts',
        },
        description: {
          th: 'สามารถระงับบัญชีชั่วคราวหรือลบบัญชีที่ไม่ใช้งานแล้วได้โดยไม่กระทบประวัติเอกสารเดิม',
          en: 'Temporarily suspend accounts or remove unused users without losing historical documents.',
        },
        details: [
          {
            th: 'บนมือถือและแท็บเล็ต สามารถปัดการ์ดรายชื่อผู้ใช้ไปทางซ้ายเพื่อเลือก "แก้ไข" หรือ "ลบ" ได้ทันที',
            en: 'On mobile and tablet, swipe a user card left to reveal Edit and Delete actions.',
          },
          {
            th: 'หากลบผิดพลาด สามารถกด "เลิกทำ" เพื่อกู้บัญชีกลับมาได้ทันที',
            en: 'If deleted accidentally, tap Undo on the banner to restore the account immediately.',
          },
        ],
      },
    ],
  },
  {
    id: 'sync-notifications',
    title: {
      th: 'การซิงค์ข้อมูลและการแจ้งเตือนเรียลไทม์',
      en: 'Data Sync & Real-Time Alerts',
    },
    shortTitle: {
      th: 'ซิงค์ & แจ้งเตือน',
      en: 'Sync & Alerts',
    },
    summary: {
      th: 'วิธีติดตามสถานะการซิงค์ข้อมูล เปิดรับแจ้งเตือนพื้นหลังเมื่อติดตั้งแอป และการเชื่อมต่อ Google Sheets',
      en: 'Monitoring live sync status, enabling background app notifications, and managing Google Sheets',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'sync-realtime-notif',
        title: {
          th: 'การแจ้งเตือนแบบเรียลไทม์และป้ายกำกับไอคอนแอป',
          en: 'Real-Time Notifications & App Icon Badges',
        },
        description: {
          th: 'ระบบส่งข้อมูลและการแจ้งเตือนระหว่างทุกเครื่องภายในไม่เกิน 1 วินาที',
          en: 'Updates and alerts are delivered across all connected devices in under 1 second.',
        },
        details: [
          {
            th: 'กดไอคอนกระดิ่งเพื่อดูรายการแจ้งเตือนล่าสุด กดอ่าน หรือล้างรายการที่อ่านแล้ว',
            en: 'Tap the bell icon to review live alerts, open related records, or clear read items.',
          },
          {
            th: 'เมื่อติดตั้งเว็บแอปลงบนมือถือหรือคอมพิวเตอร์ (PWA) ระบบจะแสดงป้ายกำกับจำนวนแจ้งเตือนที่ไอคอนแอป และรองรับการแจ้งเตือนพื้นหลังแม้ปิดหน้าแอปอยู่',
            en: 'When installed as a web app (PWA), icon badges show unread counts and background notifications can alert you even while closed.',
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
          th: 'คลิกที่สถานะการซิงค์ในเมนูเพื่อตรวจสอบ ดึงข้อมูลล่าสุด หรือส่งข้อมูลขึ้น Google Sheets',
          en: 'Open the sync status panel to inspect connection health, pull latest updates, or push app changes to Sheets.',
        },
        details: [
          {
            th: 'แท็บมาตรฐานที่ระบบจัดการให้ ได้แก่ Price list, QuotationHistory, ลูกค้า, รายการค้างส่ง, รูปภาพค้างส่ง และ Users (เฉพาะ Super Admin)',
            en: 'Managed tabs include Price list, QuotationHistory, Customers, Backorders, Backorder Images, and Users (Super Admin only).',
          },
          {
            th: 'เมื่อมีการแก้ไขหรือบันทึกข้อมูลในระบบ ระบบจะซิงค์ขึ้น Google Sheets ให้อัตโนมัติพร้อมแสดงเวลาอัปเดตล่าสุด',
            en: 'Changes saved inside the app automatically sync back to Google Sheets and update the timestamp.',
          },
        ],
        allowedRoles: ADMIN_ROLES,
      },
    ],
  },
  {
    id: 'mobile-tips',
    title: {
      th: 'การใช้งานมือถือ/แท็บเล็ต, Undo และปุ่มลัด',
      en: 'Mobile Gestures, Undo & Shortcuts',
    },
    shortTitle: {
      th: 'มือถือ & ปุ่มลัด',
      en: 'Tips & Shortcuts',
    },
    summary: {
      th: 'รวมฟังก์ชันช่วยให้ทำงานเร็วขึ้น เช่น ปัดย้อนกลับ เลิกทำ (Undo) สลับภาษา ธีมมืด และคีย์ลัดคีย์บอร์ด',
      en: 'Productivity tips including swipe-back navigation, Undo toasts, TH/EN mode, dark theme, and keyboard shortcuts',
    },
    allowedRoles: ALL_ROLES,
    kind: 'steps',
    steps: [
      {
        id: 'tips-back-nav',
        title: {
          th: 'ปุ่มย้อนกลับและปัดเพื่อย้อนกลับบนมือถือ / แท็บเล็ต',
          en: 'Back Button & Swipe-Back on Mobile / Tablet',
        },
        description: {
          th: 'ทำงานได้เหมือนแอปเนทีฟ ย้อนกลับจากหน้าต่างรายละเอียด → หน้าก่อนหน้า → หน้าหลัก ตามลำดับ',
          en: 'Works like a native app: step back from modals/edit views → previous page → Home.',
        },
        details: [
          {
            th: 'เมื่อคลิกเปิดดู/แก้ไขรายการ แล้วกดย้อนกลับหรือปัดขอบจอ ระบบจะพากลับไปยังหน้าก่อนหน้าโดยไม่ปิดเว็บ',
            en: 'After clicking into a detail or edit screen, pressing Back returns to the previous page without exiting the app.',
          },
          {
            th: 'เมื่อย้อนกลับจนถึงหน้าหลักแล้ว การกดย้อนกลับอีกครั้งจะเป็นการออกจากเว็บหรือแอปตามปกติ',
            en: 'Once you are on the Home screen, pressing Back exits the web app normally.',
          },
          {
            th: 'เมื่ออยู่บนสุดของหน้าใดก็ได้ สามารถดึงหน้าจอลงแล้วปล่อยเพื่อรีเฟรชและซิงค์ข้อมูลล่าสุดได้ทันที',
            en: 'From the top of any page, pull down and release to refresh and sync the latest data immediately.',
          },
        ],
      },
      {
        id: 'tips-undo',
        title: {
          th: 'ฟังก์ชันเลิกทำ (Undo) ทุกฟีเจอร์',
          en: 'Undo Across Every Feature',
        },
        description: {
          th: 'เมื่อลบข้อมูลในรายการสำคัญ ระบบจะแสดงป๊อบอัพแจ้งเตือนให้กด "เลิกทำ" ได้ทันที',
          en: 'Whenever you delete a supported record, an Undo banner appears so you can restore it immediately.',
        },
        details: [
          {
            th: 'ข้อความในป๊อบอัพเลิกทำจะเปลี่ยนภาษาตามโหมด TH / EN แบบทันทีแม้กำลังแสดงอยู่',
            en: 'Undo toast messages switch immediately when you change the TH / EN language setting.',
          },
          {
            th: 'หากกดปุ่มกากบาท (X) บนป๊อบอัพ ระบบจะปิดแจ้งเตือนและดำเนินการตามคำสั่งลบล่าสุดทันทีโดยไม่กู้คืน',
            en: 'Clicking the close (X) button dismisses the toast and confirms the latest deletion immediately.',
          },
        ],
      },
      {
        id: 'tips-shortcuts',
        title: {
          th: 'ปุ่มลัดคีย์บอร์ดและการสลับภาษา/ธีม',
          en: 'Keyboard Shortcuts, Language & Theme',
        },
        description: {
          th: 'ใช้งานได้รวดเร็วทั้งโหมดภาษาไทย–อังกฤษ และธีมสว่าง–มืด',
          en: 'Work comfortably in Thai or English, and toggle between light and dark themes anytime.',
        },
        details: [
          {
            th: 'ปุ่มลูกศร (↑ ↓ ← →): เลื่อนรายการสินค้า ตาราง และช่องกรอกในใบเสนอราคา / ค้างส่ง',
            en: 'Arrow keys (↑ ↓ ← →): Navigate product lists, tables, and quotation/backorder grid cells.',
          },
          {
            th: 'Enter: ยืนยันหรือเลือกสินค้า / Esc: ปิดหน้าต่างหรือล้างคำค้นหา',
            en: 'Enter: Confirm or select an item · Esc: Close an open modal or clear search text.',
          },
          {
            th: 'สลับภาษา TH/EN และธีมสว่าง/มืด ได้จากปุ่มมุมขวาบนหรือในเมนูเพิ่มเติมบนมือถือ',
            en: 'Switch TH/EN language and Light/Dark theme from the header or the More menu on mobile.',
          },
        ],
      },
    ],
  },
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
      th: 'ทดลองปรับเงื่อนไขชำระเงิน สินค้าแถม และ VAT 7% เพื่อดูการคำนวณจริงบนใบเสนอราคา',
      en: 'Test payment terms, free items, and 7% VAT to preview live quotation calculations',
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
