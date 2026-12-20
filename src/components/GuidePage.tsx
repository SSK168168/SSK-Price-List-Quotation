import React, { useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocale } from '../shared/i18n';
import { isCashEligibleTerm } from '../shared/quotationMath';
import type { QuotationItem } from '../shared/types';
import { QuotationA4Sheet } from './QuotationA4Sheet';
import { ResponsiveA4Preview } from './ResponsiveA4Preview';

export const GuidePage: React.FC = () => {
  const { lang, t } = useLanguage();
  const [samplePaymentTerm, setSamplePaymentTerm] = useState('30');
  const [sampleIncludeFree, setSampleIncludeFree] = useState(true);
  const [sampleIncludeVat, setSampleIncludeVat] = useState(true);

  const cashEligible = isCashEligibleTerm(samplePaymentTerm);
  const sampleItems: QuotationItem[] = [
    {
      id: 'sample-1',
      productId: 'prod-1',
      code: '01-01-1001',
      name: t('กลอนเหล็ก ชุบโครเมียม CR 4"', '4" Chrome-Plated Iron Slide Bolt'),
      pkg: '1 : 20',
      unit: t('โหล', 'Dozen'),
      basePrice: 65,
      customPrice: 65,
      qty: 10,
      customDiscount: '-',
      itemDiscVal: 5,
      statusMode: 'normal',
      includeCash: cashEligible,
      cashPercent: '3%',
      note: '-',
    },
    ...(sampleIncludeFree
      ? [
          {
            id: 'sample-2',
            productId: 'prod-3',
            code: '01-01-1231',
            name: t(
              'กลอนสับ SUS ห้องน้ำ CEGO หมุดทองเหลือง',
              'CEGO SUS Bathroom Slide Bolt (Brass Pin)'
            ),
            pkg: '1 : 24',
            unit: t('ตัว', 'Pcs'),
            basePrice: 55,
            customPrice: 55,
            qty: 1,
            customDiscount: '100%',
            itemDiscVal: 0,
            statusMode: 'free' as const,
            includeCash: false,
            cashPercent: '3%',
            note: '-',
          },
        ]
      : []),
  ];

  const todayStr = new Date().toLocaleDateString(getLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const stepCards = [
    {
      step: t('01. เลือกสินค้า', '01. Select Products'),
      title: t('ค้นหาและติ๊กเลือก', 'Search & Check Items'),
      desc: t(
        'กรองตามหมวดหมู่หรือพิมพ์รหัส/ชื่อสินค้า แล้วติ๊กเลือกเพื่อส่งเข้าใบเสนอราคา',
        'Filter by category or search by code/name, then select items to add into the quotation.'
      ),
    },
    {
      step: t('02. ตั้งเงื่อนไข', '02. Configure Terms'),
      title: t('ส่วนลด สถานะ และ VAT', 'Discounts, Status & VAT'),
      desc: t(
        'ปรับจำนวน ราคา ส่วนลดพิเศษ สถานะ (ปกติ / แถม / -) ส่วนลดเงินสด และ VAT 7%',
        'Adjust quantity, price, extra discount, line status (Normal / Free / -), cash discount, and 7% VAT.'
      ),
    },
    {
      step: t('03. บันทึกและซิงค์', '03. Save & Sync'),
      title: t('เก็บประวัติและแจ้งเตือนสด', 'Archive History & Alerts'),
      desc: t(
        'สร้างเลขที่ใบเสนอราคาอัตโนมัติ (QT...) และซิงค์ข้อมูลพร้อมแจ้งเตือนทุกเครื่องทันที',
        'Automatically generate quotation numbers (QT...) and sync records with live alerts across devices.'
      ),
    },
    {
      step: t('04. ส่งออกเอกสาร', '04. Export Documents'),
      title: t('พิมพ์ PDF หรือรูปภาพ', 'Print PDF or Image'),
      desc: t(
        'สั่งพิมพ์/บันทึกเป็น PDF ขนาด A4 หรือเรนเดอร์เป็นไฟล์รูปภาพ (.jpg) ได้ทันที',
        'Print or save as an A4 PDF document, or export directly as a crisp JPEG image (.jpg).'
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3 sm:gap-5 flex-1 min-w-0 min-h-0 overflow-hidden">
      <div className="shrink-0">
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
          {t('คู่มือการใช้งานและตัวอย่างเอกสาร', 'User Guide & Live Document Sample')}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {t(
            'ขั้นตอนการทำงาน หลักการคำนวณส่วนลด และตัวอย่างใบเสนอราคาขนาด A4 แบบโต้ตอบได้',
            'Workflow steps, pricing & discount logic, and an interactive A4 quotation preview'
          )}
        </p>
      </div>

      <div className="space-y-5 flex-1 min-h-0 overflow-y-auto scroll-touch pr-1 pb-4">
        {/* 4 Steps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {stepCards.map((card) => (
            <div
              key={card.step}
              className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5"
            >
              <div className="text-xs font-bold text-[#16325C] dark:text-sky-400">
                {card.step}
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {card.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {card.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Calculation Rules */}
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('เงื่อนไขการคำนวณและสิทธิ์การใช้งาน', 'Calculation Rules & Access Permissions')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 leading-relaxed">
            <div className="space-y-1.5">
              <p>
                • <strong>{t('ลำดับการหักส่วนลด:', 'Discount Sequence:')}</strong>{' '}
                {t(
                  'หักส่วนลดหลักของรายการ → หักส่วนลดพิเศษ (%) → หักส่วนลดเงินสด (เมื่อติ๊กเลือกเงินสดในสถานะปกติ)',
                  'Primary line discount → Extra discount (%) → Cash discount (when enabled in Normal status).'
                )}
              </p>
              <p>
                • <strong>{t('สถานะรายการ:', 'Line Item Status:')}</strong>{' '}
                {t(
                  'ปกติ (คิดเงินตามเงื่อนไข) / แถม (ยอดเป็น 0.00 และขึ้นกำกับ (แถม)) / - (แสดงขีดไม่คิดราคา)',
                  'Normal (standard billing) / Free (0.00 amount with (Free) label) / - (dash price without charge).'
                )}
              </p>
              <p>
                • <strong>{t('เงื่อนไขชำระ:', 'Payment Terms:')}</strong>{' '}
                {t(
                  'เลือก 30 วัน หรือ เงินสด ระบบจะเปิดใช้งานส่วนลดเงินสดให้อัตโนมัติสำหรับรายการปกติ',
                  'Selecting 30 Days or Cash automatically enables eligible cash discounts on normal items.'
                )}
              </p>
            </div>
            <div className="space-y-1.5">
              <p>
                • <strong>{t('ภาษีมูลค่าเพิ่ม (VAT 7%):', 'Value Added Tax (VAT 7%):')}</strong>{' '}
                {t(
                  'คำนวณเพิ่ม 7.00% จากยอดหลังหักส่วนลดทั้งหมด และแสดงช่องเลขผู้เสียภาษีลูกค้า',
                  'Adds 7.00% on the net post-discount subtotal and reveals the customer Tax ID field.'
                )}
              </p>
              <p>
                • <strong>{t('โหมดแก้ไขใบเสนอราคา:', 'Quotation Edit Mode:')}</strong>{' '}
                {t(
                  'เมื่อเข้าแก้ไขใบเสนอราคาจากหน้าประวัติ ระบบจะล็อกอยู่ที่ใบเสนอราคานั้นๆ และไม่ซิงค์ทับกับตารางหลัก',
                  'Opening an archived quote locks edits to that record without overwriting your active product selection.'
                )}
              </p>
              <p>
                • <strong>{t('สิทธิ์การใช้งาน:', 'User Roles:')}</strong>{' '}
                {t(
                  'Super Admin (จัดการทุกส่วน + ผู้ใช้) · Admin (จัดการสินค้า ลูกค้า ประวัติ) · Users (สร้าง/แก้ไขใบเสนอราคา)',
                  'Super Admin (Full control + Users) · Admin (Products, Customers, History) · Users (Build/Edit Quotations).'
                )}
              </p>
              <p>
                • <strong>{t('ปุ่มลัดคีย์บอร์ด:', 'Keyboard Shortcuts:')}</strong>{' '}
                {t(
                  'ปุ่มลูกศร (เลื่อนรายการ ตาราง และช่องใบเสนอราคา) · Enter (ยืนยัน/เลือกสินค้า) · Esc (ปิดหน้าต่างหรือล้างช่องค้นหา)',
                  'Arrow keys (navigate lists, tables, and grid cells) · Enter (confirm / add product) · Esc (close modal or clear search).'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Live Sample Preview */}
        <div className="bg-white dark:bg-[#111A29] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t(
                  'ตัวอย่างใบเสนอราคาแบบโต้ตอบได้',
                  'Interactive Quotation Sample'
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'ปรับเงื่อนไขด้านขวาเพื่อดูการคำนวณและการแสดงผลบนกระดาษ A4 จริง',
                  'Adjust the controls on the right to preview calculations and real A4 output formatting'
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs">
              <select
                value={samplePaymentTerm}
                onChange={(e) => setSamplePaymentTerm(e.target.value)}
                aria-label={t('เลือกเงื่อนไขชำระเงินตัวอย่าง', 'Select sample payment terms')}
                className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[42px] bg-slate-50 dark:bg-[#0B111B] border border-slate-300 dark:border-slate-700 rounded-lg pl-3 pr-8 py-1.5 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="เงินสด">
                  {t('เงินสด', 'Cash')}
                </option>
                <option value="30">
                  {t('30 วัน', '30 Days')}
                </option>
                <option value="60">
                  {t('60 วัน', '60 Days')}
                </option>
                <option value="90">
                  {t('90 วัน', '90 Days')}
                </option>
              </select>

              <label className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sampleIncludeFree}
                  onChange={(e) => setSampleIncludeFree(e.target.checked)}
                  className="rounded text-[#16325C]"
                />
                <span>{t('มีสินค้าแถม', 'Free Item')}</span>
              </label>

              <label className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sampleIncludeVat}
                  onChange={(e) => setSampleIncludeVat(e.target.checked)}
                  className="rounded text-[#16325C]"
                />
                <span>VAT 7%</span>
              </label>
            </div>
          </div>

          <div className="bg-slate-100 dark:bg-slate-950 rounded-xl p-3 sm:p-5 border border-slate-200 dark:border-slate-800">
            <ResponsiveA4Preview>
              <QuotationA4Sheet
                quoteNumber="QT6911001"
                date={todayStr}
                customerId="CUST-001"
                customerName={t('บจก. ตัวอย่างฮาร์ดแวร์ จำกัด', 'Sample Hardware Co., Ltd.')}
                customerAddress={t('123 ถ.พระราม 3 กรุงเทพฯ 10120', '123 Rama 3 Rd., Bangkok 10120')}
                customerTaxId="0105551234567"
                customerContact="02-111-2222"
                customerShipping={t('ขนส่งเอกชน', 'Private Logistics')}
                validDays="30"
                paymentTerm={samplePaymentTerm}
                note={t('ภาพตัวอย่างแสดงผลตามเงื่อนไขที่เลือก', 'Live preview based on selected terms')}
                includeVat={sampleIncludeVat}
                items={sampleItems}
                lang={lang}
              />
            </ResponsiveA4Preview>
          </div>
        </div>
      </div>
    </div>
  );
};
