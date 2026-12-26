import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import type { Language } from '../shared/i18n';
import {
  calculateQuotationLine,
  calculateQuotationTotals,
  computeExpiryDateLabel,
  formatPrice,
  formatQty,
  getQuotationWords,
  normalizeCashPercentColumn,
  normalizeDiscountColumn,
  normalizePaymentTermValue,
} from '../shared/quotationMath';
import {
  A4_COL_WIDTHS,
  A4_ITEMS_PER_PAGE,
  A4_PAGE_HEIGHT_PX,
  A4_PAGE_WIDTH_PX,
  A4_ROW_DENSITY_TIERS,
  getAmountCellFontSizePx,
  getUnitPriceCellFontSizePx,
  paginateQuotationItems,
  type A4RowDensityTier,
  type QuotationPageSlice,
} from '../shared/quotationPagination';
import type { QuotationItem } from '../shared/types';

export interface QuotationA4SheetProps {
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
  salesContact?: string;
  salesPhone?: string;
  includeVat: boolean;
  items: QuotationItem[];
  id?: string;
  lang?: Language;
  onLayoutOverflow?: (overflowingPages: number[]) => void;
}

interface QuotationA4PageProps {
  page: QuotationPageSlice;
  quoteNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  trimmedCustomerBranch: string;
  customerAddress: string;
  customerTaxId: string;
  customerContact: string;
  customerShipping: string;
  validNum: number;
  expiryLabel: string;
  paymentDisplay: string;
  trimmedSalesContact: string;
  trimmedSalesPhone: string;
  note: string;
  includeVat: boolean;
  totals: ReturnType<typeof calculateQuotationTotals>;
  amountWords: string;
  headers: string[];
  isEn: boolean;
  onOverflowChange: (pageNumber: number, overflowing: boolean) => void;
}

const QuotationA4Page: React.FC<QuotationA4PageProps> = ({
  page,
  quoteNumber,
  date,
  customerId,
  customerName,
  trimmedCustomerBranch,
  customerAddress,
  customerTaxId,
  customerContact,
  customerShipping,
  validNum,
  expiryLabel,
  paymentDisplay,
  trimmedSalesContact,
  trimmedSalesPhone,
  note,
  includeVat,
  totals,
  amountWords,
  headers,
  isEn,
  onOverflowChange,
}) => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [densityTier, setDensityTier] = useState<A4RowDensityTier>(0);
  const contentSignature = useMemo(
    () =>
      JSON.stringify({
        q: quoteNumber,
        d: date,
        n: customerName,
        a: customerAddress,
        b: trimmedCustomerBranch,
        nt: note,
        vat: includeVat,
        p: page.pageNumber,
        tp: page.totalPages,
        items: page.items.map((it) => [it.id, it.code, it.name, it.qty, it.unit, it.statusMode]),
      }),
    [
      quoteNumber,
      date,
      customerName,
      customerAddress,
      trimmedCustomerBranch,
      note,
      includeVat,
      page.pageNumber,
      page.totalPages,
      page.items,
    ]
  );

  // Reset to comfortable density whenever content changes so pages can relax again
  useLayoutEffect(() => {
    setDensityTier(0);
  }, [contentSignature]);

  // Measure real rendered height and step down row padding/line-height if wrapped names exceed A4 height
  useLayoutEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    const isOverflowing = el.scrollHeight > A4_PAGE_HEIGHT_PX + 2;
    if (isOverflowing && densityTier < 2) {
      setDensityTier((prev) => (prev < 2 ? ((prev + 1) as A4RowDensityTier) : prev));
      return;
    }
    onOverflowChange(page.pageNumber, isOverflowing && densityTier === 2);
  }, [densityTier, contentSignature, onOverflowChange, page.pageNumber]);

  const density = A4_ROW_DENSITY_TIERS[densityTier];
  const cellPadV = `${density.cellPaddingY}px`;
  const rowLineHeight = density.lineHeight;
  const grandTotalText = formatPrice(totals.grandTotal);
  const grandTotalFontSize = Math.max(12, getAmountCellFontSizePx(grandTotalText) + (grandTotalText.length <= 10 ? 1 : 0));

  return (
    <div
      ref={pageRef}
      data-a4-page="true"
      data-page-number={page.pageNumber}
      data-total-pages={page.totalPages}
      data-density-tier={densityTier}
      className="a4-sheet-page"
      style={{
        width: `${A4_PAGE_WIDTH_PX}px`,
        minHeight: `${A4_PAGE_HEIGHT_PX}px`,
        backgroundColor: '#ffffff',
        color: '#0f172a',
        padding: '20px 24px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: "'IBM Plex Sans Thai', 'Plus Jakarta Sans', sans-serif",
        fontSize: '12px',
      }}
    >
      {/* Top: Company Header + Customer & Metadata */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <div style={{ lineHeight: 1.35 }}>
            <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>
              {isEn ? 'Srisongsakul Lohakit Ltd., Part.' : 'ห.จ.ก.ศรีสองสกุลโลหะกิจ'}
            </div>
            <div style={{ fontSize: '12px', color: '#334155', marginTop: '2px' }}>
              {isEn
                ? '537/126 Sathupradit Rd., Chong Nonsi, Yannawa, Bangkok 10120'
                : '537/126 ถ.สาธุประดิษฐ์ แขวงช่องนนทรี เขตยานนาวา กรุงเทพฯ 10120'}
            </div>
            <div style={{ fontSize: '12px', color: '#334155' }}>
              {isEn
                ? 'Tel. (02) 294-2131 Fax. (02) 284-0398 Line: @ssk.2017'
                : 'โทร. (02) 294-2131 แฟกซ์. (02) 284-0398 Line: @ssk.2017'}
            </div>
            <div style={{ fontSize: '12px', color: '#334155' }}>
              {isEn ? 'Tax ID: 0103534038184' : 'เลขประจำตัวผู้เสียภาษี 0103534038184'}
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: '19px', fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
              {isEn ? 'QUOTATION' : 'ใบเสนอราคา'}
            </div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                letterSpacing: '0.08em',
                color: '#64748b',
                marginTop: '2px',
              }}
            >
              PRICE QUOTATION
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: '10px',
            marginTop: '10px',
            fontSize: '12px',
          }}
        >
          <div
            style={{
              flex: '0 0 56%',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '7px 10px',
              backgroundColor: '#f8fafc',
              lineHeight: 1.38,
              boxSizing: 'border-box',
              overflowWrap: 'anywhere',
            }}
          >
            <div>
              <strong>{isEn ? 'Customer ID:' : 'รหัสลูกค้า:'}</strong> {customerId || '-'}
            </div>
            <div>
              <strong>{isEn ? 'Attn / To:' : 'เรียน / ถึง:'}</strong> {customerName || '-'}
            </div>
            <div>
              <strong>{isEn ? 'Branch:' : 'สาขา:'}</strong> {trimmedCustomerBranch || '-'}
            </div>
            <div>
              <strong>{isEn ? 'Address:' : 'ที่อยู่:'}</strong> {customerAddress || '-'}
            </div>
            {(includeVat || customerTaxId) && (
              <div>
                <strong>{isEn ? 'Tax ID:' : 'เลขผู้เสียภาษี:'}</strong> {customerTaxId || '-'}
              </div>
            )}
            <div>
              <strong>{isEn ? 'Phone:' : 'เบอร์โทร:'}</strong> {customerContact || '-'}
            </div>
            <div>
              <strong>{isEn ? 'Shipping:' : 'การขนส่ง:'}</strong> {customerShipping || '-'}
            </div>
          </div>

          <div
            style={{
              flex: '0 0 42.5%',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '7px 10px',
              backgroundColor: '#f8fafc',
              lineHeight: 1.48,
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
              <strong style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Quotation No.:' : 'เลขที่ใบเสนอราคา:'}</strong>
              <span style={{ fontWeight: 700, color: '#000000', textAlign: 'right' }}>{quoteNumber}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
              <strong style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Date:' : 'วันที่:'}</strong>
              <span style={{ textAlign: 'right' }}>{date}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
              <strong style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Validity:' : 'ยืนราคา:'}</strong>
              <span style={{ textAlign: 'right' }}>
                {isEn
                  ? `${validNum} Days (Until ${expiryLabel})`
                  : `${validNum} วัน (ถึง ${expiryLabel})`}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
              <strong style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Payment:' : 'เงื่อนไขชำระ:'}</strong>
              <span style={{ textAlign: 'right' }}>{paymentDisplay}</span>
            </div>
            {trimmedSalesContact && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                <strong style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Caretaker:' : 'ผู้ดูแล:'}</strong>
                <span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{trimmedSalesContact}</span>
              </div>
            )}
            {trimmedSalesPhone && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                <strong style={{ whiteSpace: 'nowrap' }}>{isEn ? 'Phone:' : 'เบอร์โทร:'}</strong>
                <span style={{ textAlign: 'right' }}>{trimmedSalesPhone}</span>
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            marginTop: '7px',
            marginBottom: '5px',
            color: '#334155',
            fontWeight: 500,
            fontSize: '12px',
            lineHeight: 1.35,
          }}
        >
          {isEn
            ? 'We are pleased to submit our quotation for the following items:'
            : 'บริษัทฯ มีความยินดีที่จะเสนอราคาสินค้า ดังต่อไปนี้ :'}
        </div>
      </div>

      {/* Middle: Items Table with Continuous Full-Height Vertical Column Dividers */}
      <div
        data-a4-items-frame="true"
        style={{
          position: 'relative',
          flexGrow: 1,
          border: '1.5px solid #1e293b',
          borderRadius: '6px',
          overflow: 'hidden',
          marginBottom: '8px',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#ffffff',
        }}
      >
        <div
          aria-hidden="true"
          data-a4-column-guides="true"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            gridTemplateColumns: A4_COL_WIDTHS.join(' '),
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          {A4_COL_WIDTHS.map((_, colIdx) => (
            <div
              key={colIdx}
              style={{
                boxSizing: 'border-box',
                height: '100%',
                borderRight:
                  colIdx < A4_COL_WIDTHS.length - 1 ? '1px solid #cbd5e1' : 'none',
              }}
            />
          ))}
        </div>

        <table
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            borderCollapse: 'separate',
            borderSpacing: 0,
            tableLayout: 'fixed',
            fontSize: '12px',
          }}
        >
          <colgroup>
            {A4_COL_WIDTHS.map((width, colIdx) => (
              <col key={colIdx} style={{ width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {headers.map((headerLabel, colIdx) => (
                <th
                  key={headerLabel}
                  style={{
                    boxSizing: 'border-box',
                    backgroundColor: '#f8fafc',
                    color: '#0f172a',
                    fontWeight: 700,
                    fontSize: '12px',
                    padding: '6px 2px',
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                    borderBottom: '1.5px solid #1e293b',
                    borderRight:
                      colIdx < headers.length - 1 ? '1px solid #1e293b' : 'none',
                  }}
                >
                  {headerLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {page.items.map((item, idx) => {
              const rowNumber = page.startIndex + idx + 1;
              const calc = calculateQuotationLine(item);
              const unitPrice =
                item.statusMode === 'free'
                  ? item.basePrice
                  : item.statusMode === 'dash'
                    ? 0
                    : item.customPrice;
              const discText =
                item.statusMode === 'free'
                  ? '100%'
                  : item.statusMode === 'dash'
                    ? '-'
                    : normalizeDiscountColumn(item.customDiscount);
              const hideMainDisc =
                discText === '0%' || discText === '-' || discText.toLowerCase() === 'net';
              const extraDiscText =
                item.statusMode === 'normal' && item.itemDiscVal > 0
                  ? `${item.itemDiscVal}%`
                  : '';
              const cashPct = normalizeCashPercentColumn(item.cashPercent);
              const cashNum = parseFloat(cashPct.replace('%', '')) || 0;
              const cashText =
                item.statusMode === 'normal' && item.includeCash && cashNum > 0
                  ? cashPct
                  : '';
              const formattedUnitPrice =
                item.statusMode === 'dash' ? '-' : formatPrice(unitPrice);
              const unitPriceFontSize = getUnitPriceCellFontSizePx(formattedUnitPrice);
              const formattedLineTotal = formatPrice(calc.lineTotal);
              const amountFontSize = getAmountCellFontSizePx(formattedLineTotal);

              return (
                <tr
                  key={item.id}
                  data-a4-row="true"
                  data-row-number={rowNumber}
                  style={{ verticalAlign: 'top', lineHeight: rowLineHeight }}
                >
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 2px`,
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {rowNumber}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 3px`,
                      textAlign: 'left',
                      fontWeight: 600,
                      borderRight: '1px solid transparent',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.code}
                  </td>
                  <td
                    data-a4-description-cell="true"
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 5px`,
                      textAlign: 'left',
                      borderRight: '1px solid transparent',
                      wordBreak: 'break-word',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {item.name}
                    {item.statusMode === 'free' && (
                      <strong style={{ marginLeft: '4px', color: '#000000' }}>
                        {isEn ? '(Free)' : '(แถม)'}
                      </strong>
                    )}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 4px`,
                      borderRight: '1px solid transparent',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <div
                      data-a4-qty-cell="true"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                        alignItems: 'baseline',
                        columnGap: '3px',
                        width: '100%',
                      }}
                    >
                      <span
                        data-a4-qty-number="true"
                        style={{
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatQty(item.qty)}
                      </span>
                      <span
                        data-a4-qty-unit="true"
                        style={{
                          textAlign: 'right',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.unit}
                      </span>
                    </div>
                  </td>
                  <td
                    data-a4-price-cell="true"
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 4px`,
                      textAlign: 'right',
                      fontWeight: 700,
                      fontSize: `${unitPriceFontSize}px`,
                      fontVariantNumeric: 'tabular-nums',
                      borderRight: '1px solid transparent',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formattedUnitPrice}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 2px`,
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {hideMainDisc ? '' : discText}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 2px`,
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {extraDiscText}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 2px`,
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {cashText}
                  </td>
                  <td
                    data-a4-amount-cell="true"
                    style={{
                      boxSizing: 'border-box',
                      padding: `${cellPadV} 4px`,
                      textAlign: 'right',
                      fontWeight: 700,
                      fontSize: `${amountFontSize}px`,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formattedLineTotal}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom: Summary & Signatures on Final Page Only; "Continued on next page" on Earlier Pages */}
      <div>
        {page.isLastPage ? (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '10px',
                alignItems: 'stretch',
                fontSize: '12px',
              }}
            >
              <div
                style={{
                  flex: '0 0 54%',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '7px 10px',
                  backgroundColor: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxSizing: 'border-box',
                  lineHeight: 1.4,
                }}
              >
                <div>
                  <strong>{isEn ? 'Remarks:' : 'หมายเหตุ :'}</strong>{' '}
                  <span
                    data-a4-note-text="true"
                    style={{
                      color: note?.trim() ? '#dc2626' : '#0f172a',
                      fontWeight: note?.trim() ? 700 : 400,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {note || '-'}
                  </span>
                </div>
                <div style={{ paddingTop: '5px', borderTop: '1px solid #e2e8f0', marginTop: '5px' }}>
                  <strong>{isEn ? 'Amount in Words:' : 'ตัวอักษร :'}</strong> ({amountWords})
                </div>
              </div>

              <div
                style={{
                  flex: '0 0 44.5%',
                  border: '1.5px solid #1e293b',
                  borderRadius: '8px',
                  padding: '7px 10px',
                  backgroundColor: '#f8fafc',
                  lineHeight: 1.5,
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span>{isEn ? 'Subtotal' : 'รวมเป็นเงิน'}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatPrice(totals.beforeDiscount)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span>{isEn ? 'Less Discount' : 'หักส่วนลด'}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatPrice(totals.discountTotal)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span>{isEn ? 'Net After Discount' : 'จำนวนเงินหลังหักส่วนลด'}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatPrice(totals.subtotal)}
                  </span>
                </div>
                {includeVat && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span>{isEn ? 'VAT 7.00%' : 'จำนวนภาษีมูลค่าเพิ่ม 7.00%'}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatPrice(totals.vatAmount)}
                    </span>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                    fontWeight: 700,
                    fontSize: '13px',
                    paddingTop: '4px',
                    marginTop: '4px',
                    borderTop: '1.5px solid #1e293b',
                  }}
                >
                  <span style={{ whiteSpace: 'nowrap' }}>
                    {isEn ? 'Grand Total' : 'จำนวนเงินรวมทั้งสิ้น'}
                  </span>
                  <span
                    style={{
                      fontSize: `${grandTotalFontSize}px`,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {grandTotalText}
                  </span>
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '24px',
                marginTop: '12px',
                textAlign: 'center',
                fontSize: '12px',
              }}
            >
              <div>
                <div>{isEn ? 'Yours sincerely,' : 'ขอแสดงความนับถือ'}</div>
                <div
                  style={{
                    borderBottom: '1px dotted #475569',
                    width: '170px',
                    margin: '20px auto 4px',
                  }}
                />
                <div style={{ fontWeight: 600 }}>
                  {isEn ? 'Authorized Signature' : 'ผู้เสนอราคา / Authorized Signature'}
                </div>
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  {isEn ? `Date ${date}` : `วันที่ ${date}`}
                </div>
              </div>
              <div>
                <div>{isEn ? 'Approved to purchase as quoted' : 'อนุมัติสั่งซื้อตามรายการข้างต้น'}</div>
                <div
                  style={{
                    borderBottom: '1px dotted #475569',
                    width: '170px',
                    margin: '20px auto 4px',
                  }}
                />
                <div style={{ fontWeight: 600 }}>
                  {isEn ? 'Customer Acceptance' : 'ผู้อนุมัติสั่งซื้อ / Customer Acceptance'}
                </div>
                <div style={{ fontSize: '11px', color: '#475569' }}>
                  {isEn ? `Date ${date}` : `วันที่ ${date}`}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div
            data-a4-continued="true"
            style={{
              textAlign: 'center',
              fontSize: '12px',
              fontWeight: 600,
              color: '#334155',
              padding: '6px 0 4px',
              borderTop: '1px dashed #cbd5e1',
            }}
          >
            {isEn ? 'Continued on next page' : 'มีต่อหน้าถัดไป'}
          </div>
        )}

        <div
          data-a4-page-indicator="true"
          style={{
            marginTop: '4px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '11px',
            color: '#475569',
          }}
        >
          <span>
            {isEn ? `Quotation No. ${quoteNumber}` : `เลขที่ใบเสนอราคา ${quoteNumber}`}
          </span>
          <span style={{ fontWeight: 600, color: '#1e293b' }}>
            {isEn
              ? `Page ${page.pageNumber}/${page.totalPages}`
              : `หน้า ${page.pageNumber}/${page.totalPages}`}
          </span>
        </div>
      </div>
    </div>
  );
};

export const QuotationA4Sheet: React.FC<QuotationA4SheetProps> = ({
  quoteNumber,
  date,
  customerId,
  customerName,
  customerBranch,
  customerAddress,
  customerTaxId,
  customerContact,
  customerShipping,
  validDays,
  paymentTerm,
  note,
  salesContact,
  salesPhone,
  includeVat,
  items,
  id,
  lang: propLang,
  onLayoutOverflow,
}) => {
  const { lang: contextLang } = useLanguage();
  const lang: Language = propLang ?? contextLang;
  const isEn = lang === 'en';

  const totals = calculateQuotationTotals(items, includeVat);
  const validNum = Math.max(1, parseInt(validDays, 10) || 30);
  const expiryLabel = computeExpiryDateLabel(date, validNum, lang);
  const amountWords = getQuotationWords(totals.grandTotal, lang);

  const normalizedTerm = normalizePaymentTermValue(paymentTerm);
  const isCashTerm = normalizedTerm === 'เงินสด';
  const isNumericDaysTerm = /^\d+$/.test(normalizedTerm);
  const paymentDisplay = isEn
    ? isCashTerm
      ? 'Cash Payment'
      : isNumericDaysTerm
        ? `${normalizedTerm} Days After Delivery`
        : normalizedTerm
    : isCashTerm
      ? 'เงินสด (ชำระเงินสด)'
      : isNumericDaysTerm
        ? `${normalizedTerm} วัน หลังวันส่งมอบ`
        : normalizedTerm;
  const trimmedSalesContact = String(salesContact || '').trim();
  const trimmedSalesPhone = String(salesPhone || '').trim();
  const trimmedCustomerBranch = String(customerBranch || '').trim();

  const headers = isEn
    ? [
        'No.',
        'Product Code',
        'Description',
        'Qty',
        'Unit Price',
        'Discount',
        'Extra',
        'Cash',
        'Amount',
      ]
    : [
        'No.',
        'รหัสสินค้า',
        'รายละเอียดสินค้า',
        'จำนวน',
        'ราคา',
        'ส่วนลด',
        'พิเศษ',
        'เงินสด',
        'จำนวนเงิน',
      ];

  const pages = useMemo(
    () => paginateQuotationItems(items, A4_ITEMS_PER_PAGE),
    [items]
  );

  const [overflowMap, setOverflowMap] = useState<Record<number, boolean>>({});
  const handleOverflowChange = React.useCallback((pageNumber: number, overflowing: boolean) => {
    setOverflowMap((prev) => {
      if (Boolean(prev[pageNumber]) === overflowing) return prev;
      const next = { ...prev };
      if (overflowing) next[pageNumber] = true;
      else delete next[pageNumber];
      return next;
    });
  }, []);

  const overflowingPages = useMemo(
    () =>
      Object.keys(overflowMap)
        .map((k) => Number(k))
        .filter((n) => n >= 1 && n <= pages.length)
        .sort((a, b) => a - b),
    [overflowMap, pages.length]
  );

  useLayoutEffect(() => {
    onLayoutOverflow?.(overflowingPages);
  }, [overflowingPages, onLayoutOverflow]);

  return (
    <div id={id} className="a4-pages-stack" style={{ width: `${A4_PAGE_WIDTH_PX}px` }}>
      {overflowingPages.length > 0 && (
        <div
          className="no-print"
          data-a4-overflow-warning="true"
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            borderRadius: '8px',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: 600,
            marginBottom: '8px',
            fontFamily: "'IBM Plex Sans Thai', 'Plus Jakarta Sans', sans-serif",
          }}
        >
          {isEn
            ? `Warning: Page ${overflowingPages.join(', ')} exceeds A4 height even in compact mode because product descriptions are very long. No text was clipped — please shorten the description or split lines.`
            : `แจ้งเตือน: หน้า ${overflowingPages.join(', ')} มีข้อความชื่อสินค้ายาวเกินความสูง 1 หน้า A4 แม้ลดระยะแถวแล้ว (ระบบไม่ตัดข้อความทิ้ง กรุณาตรวจสอบหรือย่อรายละเอียดสินค้า)`}
        </div>
      )}
      {pages.map((page) => (
        <QuotationA4Page
          key={`${page.pageNumber}-${page.totalPages}`}
          page={page}
          quoteNumber={quoteNumber}
          date={date}
          customerId={customerId}
          customerName={customerName}
          trimmedCustomerBranch={trimmedCustomerBranch}
          customerAddress={customerAddress}
          customerTaxId={customerTaxId}
          customerContact={customerContact}
          customerShipping={customerShipping}
          validNum={validNum}
          expiryLabel={expiryLabel}
          paymentDisplay={paymentDisplay}
          trimmedSalesContact={trimmedSalesContact}
          trimmedSalesPhone={trimmedSalesPhone}
          note={note}
          includeVat={includeVat}
          totals={totals}
          amountWords={amountWords}
          headers={headers}
          isEn={isEn}
          onOverflowChange={handleOverflowChange}
        />
      ))}
    </div>
  );
};
