import { resolveCustomerByReference } from './ownershipRules.ts';
import { normalizePaymentTermValue } from './quotationMath.ts';
import type { Customer, QuotationRecord } from './types.ts';

export type CustomerQuotationSyncMode = 'none' | 'fill_and_changed' | 'overwrite';

export type SyncedQuotationField =
  | 'customerId'
  | 'customerName'
  | 'customerBranch'
  | 'customerAddress'
  | 'customerTaxId'
  | 'customerContact'
  | 'customerShipping'
  | 'paymentTerm';

export interface CustomerQuotationSyncResult {
  quotation: QuotationRecord;
  changed: boolean;
  changedFields: SyncedQuotationField[];
}

export function isBlankCustomerField(value: unknown): boolean {
  const s = String(value ?? '').trim();
  return s === '' || s === '-';
}

function cleanStr(value: unknown): string {
  return String(value ?? '').trim();
}

function sameText(a: unknown, b: unknown): boolean {
  return cleanStr(a).toLowerCase() === cleanStr(b).toLowerCase();
}

/**
 * Computes updated customer fields on an existing QuotationRecord when its linked Customer changes.
 *
 * - 'none': leave the quotation untouched.
 * - 'fill_and_changed': fill any blank quotation fields from the updated customer, and update
 *   fields whose customer value changed (when the quotation matched the previous customer value
 *   or was blank), preserving intentional per-quotation overrides (e.g. special payment terms).
 * - 'overwrite': copy all non-empty customer fields (and clear fields explicitly cleared on the
 *   customer) onto the quotation so it matches the customer directory record.
 */
export function syncCustomerFieldsToQuotation(
  quotation: QuotationRecord,
  beforeCustomer: Pick<
    Customer,
    'code' | 'name' | 'branch' | 'address' | 'taxId' | 'phone' | 'shipping' | 'paymentTerm'
  >,
  afterCustomer: Pick<
    Customer,
    'code' | 'name' | 'branch' | 'address' | 'taxId' | 'phone' | 'shipping' | 'paymentTerm'
  >,
  mode: CustomerQuotationSyncMode
): CustomerQuotationSyncResult {
  if (mode === 'none') {
    return { quotation, changed: false, changedFields: [] };
  }

  const next: QuotationRecord = { ...quotation };
  const changedFields: SyncedQuotationField[] = [];

  const applyTextField = (
    qKey:
      | 'customerId'
      | 'customerName'
      | 'customerBranch'
      | 'customerAddress'
      | 'customerTaxId'
      | 'customerContact'
      | 'customerShipping',
    beforeValRaw: unknown,
    afterValRaw: unknown,
    allowClearOnChange: boolean
  ) => {
    const qVal = cleanStr(next[qKey]);
    const beforeVal = cleanStr(beforeValRaw);
    const afterVal = cleanStr(afterValRaw);
    const qBlank = isBlankCustomerField(qVal);
    const custChanged = beforeVal !== afterVal;

    if (mode === 'overwrite') {
      if (afterVal !== '') {
        if (qVal !== afterVal) {
          next[qKey] = afterVal;
          changedFields.push(qKey);
        }
      } else if (allowClearOnChange && custChanged && qVal !== '') {
        next[qKey] = '';
        changedFields.push(qKey);
      }
      return;
    }

    // 'fill_and_changed'
    if (qBlank && afterVal !== '') {
      next[qKey] = afterVal;
      changedFields.push(qKey);
      return;
    }
    if (custChanged && sameText(qVal, beforeVal)) {
      if (afterVal !== '' || allowClearOnChange) {
        if (qVal !== afterVal) {
          next[qKey] = afterVal;
          changedFields.push(qKey);
        }
      }
    }
  };

  applyTextField('customerId', beforeCustomer.code, afterCustomer.code, false);
  applyTextField('customerName', beforeCustomer.name, afterCustomer.name, false);
  applyTextField('customerBranch', beforeCustomer.branch, afterCustomer.branch, true);
  applyTextField('customerAddress', beforeCustomer.address, afterCustomer.address, true);
  applyTextField('customerTaxId', beforeCustomer.taxId, afterCustomer.taxId, true);
  applyTextField('customerContact', beforeCustomer.phone, afterCustomer.phone, true);
  applyTextField('customerShipping', beforeCustomer.shipping, afterCustomer.shipping, true);

  // Payment term: preserve custom per-quote term in 'fill_and_changed' unless blank or matching previous customer term
  const afterTermRaw = cleanStr(afterCustomer.paymentTerm);
  if (afterTermRaw !== '') {
    const qTermNorm = isBlankCustomerField(next.paymentTerm)
      ? ''
      : normalizePaymentTermValue(next.paymentTerm);
    const beforeTermNorm = isBlankCustomerField(beforeCustomer.paymentTerm)
      ? ''
      : normalizePaymentTermValue(beforeCustomer.paymentTerm);
    const afterTermNorm = normalizePaymentTermValue(afterTermRaw);

    if (mode === 'overwrite') {
      if (qTermNorm !== afterTermNorm) {
        next.paymentTerm = afterTermNorm;
        changedFields.push('paymentTerm');
      }
    } else {
      if (qTermNorm === '') {
        next.paymentTerm = afterTermNorm;
        changedFields.push('paymentTerm');
      } else if (beforeTermNorm !== afterTermNorm && qTermNorm === beforeTermNorm) {
        next.paymentTerm = afterTermNorm;
        changedFields.push('paymentTerm');
      }
    }
  }

  return {
    quotation: changedFields.length > 0 ? next : quotation,
    changed: changedFields.length > 0,
    changedFields,
  };
}

/**
 * Returns a display copy of a quotation where blank customer fields ("" or "-") are filled
 * from the linked customer record in the directory. Does not overwrite non-empty saved values.
 */
export function resolveQuotationForDisplay(
  quotation: QuotationRecord,
  customers: readonly Customer[]
): QuotationRecord {
  if (!customers || customers.length === 0) return quotation;
  const linked = resolveCustomerByReference(customers, quotation);
  if (!linked) return quotation;

  let next: QuotationRecord | null = null;
  const ensureCopy = () => {
    if (!next) next = { ...quotation };
    return next;
  };

  const fillIfBlank = (
    qKey:
      | 'customerId'
      | 'customerName'
      | 'customerBranch'
      | 'customerAddress'
      | 'customerTaxId'
      | 'customerContact'
      | 'customerShipping',
    customerVal: unknown
  ) => {
    const fallback = cleanStr(customerVal);
    if (!fallback) return;
    if (isBlankCustomerField(quotation[qKey])) {
      ensureCopy()[qKey] = fallback;
    }
  };

  fillIfBlank('customerId', linked.code);
  fillIfBlank('customerName', linked.name);
  fillIfBlank('customerBranch', linked.branch);
  fillIfBlank('customerAddress', linked.address);
  fillIfBlank('customerTaxId', linked.taxId);
  fillIfBlank('customerContact', linked.phone);
  fillIfBlank('customerShipping', linked.shipping);

  if (isBlankCustomerField(quotation.paymentTerm) && !isBlankCustomerField(linked.paymentTerm)) {
    ensureCopy().paymentTerm = normalizePaymentTermValue(linked.paymentTerm);
  }

  return next || quotation;
}
