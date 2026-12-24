import React from 'react';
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
}

const A4_COL_WIDTHS = ['5%', '11%', '25.5%', '13.5%', '10%', '7%', '9%', '6%', '13%'] as const;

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
        'Extra Disc.',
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
        'ส่วนลดพิเศษ',
        'เงินสด',
        'จำนวนเงิน',
      ];

  return (
    <div
      id={id}
      style={{
        width: '794px',
        minHeight: '1120px',
        backgroundColor: '#ffffff',
        color: '#0f172a',
        padding: '24px 26px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        fontFamily: "'IBM Plex Sans Thai', 'Plus Jakarta Sans', sans-serif",
        fontSize: '10.5px',
      }}
    >
      <div>
        {/* Company Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
              {isEn ? 'Srisongsakul Lohakit Ltd., Part.' : 'ห.จ.ก.ศรีสองสกุลโลหะกิจ'}
            </div>
            <div style={{ fontSize: '10.5px', color: '#334155', marginTop: '2px' }}>
              {isEn
                ? '537/126 Sathupradit Rd., Chong Nonsi, Yannawa, Bangkok 10120'
                : '537/126 ถ.สาธุประดิษฐ์ แขวงช่องนนทรี เขตยานนาวา กรุงเทพฯ 10120'}
            </div>
            <div style={{ fontSize: '10.5px', color: '#334155' }}>
              {isEn
                ? 'Tel. (02) 294-2131 Fax. (02) 284-0398 Line: @ssk.2017'
                : 'โทร. (02) 294-2131 แฟกซ์. (02) 284-0398 Line: @ssk.2017'}
            </div>
            <div style={{ fontSize: '10.5px', color: '#334155' }}>
              {isEn ? 'Tax ID: 0103534038184' : 'เลขประจำตัวผู้เสียภาษี 0103534038184'}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
              {isEn ? 'QUOTATION' : 'ใบเสนอราคา'}
            </div>
            <div
              style={{
                fontSize: '10px',
                fontWeight: 600,
                letterSpacing: '0.1em',
                color: '#64748b',
              }}
            >
              PRICE QUOTATION
            </div>
          </div>
        </div>

        {/* Customer & Quote Metadata */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: '12px',
            marginTop: '12px',
          }}
        >
          <div
            style={{
              flex: '0 0 58%',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '8px 10px',
              backgroundColor: '#f8fafc',
              lineHeight: 1.5,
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
              flex: '0 0 40%',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '8px 10px',
              backgroundColor: '#f8fafc',
              lineHeight: 1.65,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{isEn ? 'Quotation No.:' : 'เลขที่ใบเสนอราคา:'}</strong>
              <span style={{ fontWeight: 700, color: '#000000' }}>{quoteNumber}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{isEn ? 'Date:' : 'วันที่:'}</strong>
              <span>{date}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{isEn ? 'Validity:' : 'ยืนราคา:'}</strong>
              <span>
                {isEn
                  ? `${validNum} Days (Until ${expiryLabel})`
                  : `${validNum} วัน (ถึง ${expiryLabel})`}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{isEn ? 'Payment Terms:' : 'เงื่อนไขชำระ:'}</strong>
              <span>{paymentDisplay}</span>
            </div>
            {trimmedSalesContact && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <strong>{isEn ? 'Caretaker :' : 'ผู้ดูแล :'}</strong>
                <span>{trimmedSalesContact}</span>
              </div>
            )}
            {trimmedSalesPhone && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <strong>{isEn ? 'Phone :' : 'เบอร์โทร :'}</strong>
                <span>{trimmedSalesPhone}</span>
              </div>
            )}
          </div>
        </div>

        <div style={{ marginTop: '10px', marginBottom: '6px', color: '#334155', fontWeight: 500 }}>
          {isEn
            ? 'We are pleased to submit our quotation for the following items:'
            : 'บริษัทฯ มีความยินดีที่จะเสนอราคาสินค้า ดังต่อไปนี้ :'}
        </div>
      </div>

      {/* Items Table with Continuous Full-Height Vertical Column Dividers */}
      <div
        data-a4-items-frame="true"
        style={{
          position: 'relative',
          flexGrow: 1,
          border: '1.5px solid #1e293b',
          borderRadius: '6px',
          overflow: 'hidden',
          marginBottom: '10px',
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
            fontSize: '10px',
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
                    padding: '6px 3px',
                    textAlign: 'center',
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
            {items.map((item, idx) => {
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

              return (
                <tr key={item.id} style={{ verticalAlign: 'top' }}>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 3px',
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                    }}
                  >
                    {idx + 1}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 4px',
                      textAlign: 'left',
                      fontWeight: 600,
                      borderRight: '1px solid transparent',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.code}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 5px',
                      textAlign: 'left',
                      borderRight: '1px solid transparent',
                      wordBreak: 'break-word',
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
                      padding: '5px 5px',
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
                        columnGap: '4px',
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
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 5px',
                      textAlign: 'right',
                      fontWeight: 700,
                      borderRight: '1px solid transparent',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.statusMode === 'dash' ? '-' : formatPrice(unitPrice)}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 3px',
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                    }}
                  >
                    {hideMainDisc ? '' : discText}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 3px',
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                    }}
                  >
                    {extraDiscText}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 3px',
                      textAlign: 'center',
                      borderRight: '1px solid transparent',
                    }}
                  >
                    {cashText}
                  </td>
                  <td
                    style={{
                      boxSizing: 'border-box',
                      padding: '5px 5px',
                      textAlign: 'right',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatPrice(calc.lineTotal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Bottom Summary & Signatures */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: '12px',
            alignItems: 'stretch',
          }}
        >
          <div
            style={{
              flex: '0 0 55%',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '8px 10px',
              backgroundColor: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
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
            <div style={{ paddingTop: '6px', borderTop: '1px solid #e2e8f0', marginTop: '6px' }}>
              <strong>{isEn ? 'Amount in Words:' : 'ตัวอักษร :'}</strong> ({amountWords})
            </div>
          </div>

          <div
            style={{
              flex: '0 0 43%',
              border: '1.5px solid #1e293b',
              borderRadius: '8px',
              padding: '8px 10px',
              backgroundColor: '#f8fafc',
              lineHeight: 1.65,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{isEn ? 'Subtotal' : 'รวมเป็นเงิน'}</span>
              <span>{formatPrice(totals.beforeDiscount)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{isEn ? 'Less Discount' : 'หักส่วนลด'}</span>
              <span>{formatPrice(totals.discountTotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{isEn ? 'Net After Discount' : 'จำนวนเงินหลังหักส่วนลด'}</span>
              <span>{formatPrice(totals.subtotal)}</span>
            </div>
            {includeVat && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{isEn ? 'VAT 7.00%' : 'จำนวนภาษีมูลค่าเพิ่ม 7.00%'}</span>
                <span>{formatPrice(totals.vatAmount)}</span>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontWeight: 700,
                fontSize: '12px',
                paddingTop: '4px',
                marginTop: '4px',
                borderTop: '1.5px solid #1e293b',
              }}
            >
              <span>{isEn ? 'Grand Total' : 'จำนวนเงินรวมทั้งสิ้น'}</span>
              <span>{formatPrice(totals.grandTotal)}</span>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '24px',
            marginTop: '18px',
            textAlign: 'center',
          }}
        >
          <div>
            <div>{isEn ? 'Yours sincerely,' : 'ขอแสดงความนับถือ'}</div>
            <div
              style={{
                borderBottom: '1px dotted #475569',
                width: '160px',
                margin: '24px auto 4px',
              }}
            />
            <div style={{ fontWeight: 600 }}>
              {isEn ? 'Authorized Signature' : 'ผู้เสนอราคา / Authorized Signature'}
            </div>
            <div style={{ fontSize: '9.5px', color: '#64748b' }}>
              {isEn ? `Date ${date}` : `วันที่ ${date}`}
            </div>
          </div>
          <div>
            <div>{isEn ? 'Approved to purchase as quoted' : 'อนุมัติสั่งซื้อตามรายการข้างต้น'}</div>
            <div
              style={{
                borderBottom: '1px dotted #475569',
                width: '160px',
                margin: '24px auto 4px',
              }}
            />
            <div style={{ fontWeight: 600 }}>
              {isEn ? 'Customer Acceptance' : 'ผู้อนุมัติสั่งซื้อ / Customer Acceptance'}
            </div>
            <div style={{ fontSize: '9.5px', color: '#64748b' }}>
              {isEn ? `Date ${date}` : `วันที่ ${date}`}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
