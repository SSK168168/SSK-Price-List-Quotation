import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectIOSDevice,
  isStandaloneDisplayMode,
  normalizeGasExecUrl,
  resolveInstallMode,
  resolveIOSHeaderTopOffsetPx,
  upsertQuotationList,
} from './pwaHelpers';
import type { QuotationRecord } from './types';

test('isStandaloneDisplayMode detects display-mode and iOS standalone cleanly', () => {
  assert.equal(isStandaloneDisplayMode(true, false), true);
  assert.equal(isStandaloneDisplayMode(false, true), true);
  assert.equal(isStandaloneDisplayMode(false, false), false);
});

test('detectIOSDevice recognizes iPhone, iPad, and iPadOS desktop UA', () => {
  assert.equal(detectIOSDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), true);
  assert.equal(detectIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5, 'MacIntel'), true);
  assert.equal(detectIOSDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'Win32'), false);
});

test('resolveIOSHeaderTopOffsetPx protects Notch/Dynamic Island standalone PWAs without adding gaps on SE, reinstalled default, Safari tabs, or tablets', () => {
  // Non-iOS or Safari tab -> 0
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: false, isStandalone: true, safeAreaTopPx: 47, viewportWidthPx: 390 }), 0);
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: false, safeAreaTopPx: 47, viewportWidthPx: 390 }), 0);
  // Reinstalled status-bar-style="default" PWA (safeAreaTopPx = 0) -> 0
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: true, safeAreaTopPx: 0, viewportWidthPx: 375 }), 0);
  // iPhone SE / 8 (safeAreaTopPx = 20) -> 20
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: true, safeAreaTopPx: 20, viewportWidthPx: 375 }), 20);
  // iPhone X/XS/11 Pro/12 mini (measured safeAreaTopPx = 40..44) -> 64 (tight gap while keeping text crisp)
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: true, safeAreaTopPx: 40, viewportWidthPx: 375 }), 64);
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: true, safeAreaTopPx: 47, viewportWidthPx: 390 }), 64);
  // iPhone 14 Pro / 15 / 16 Dynamic Island (safeAreaTopPx = 59) -> 64 (+5px above native inset)
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: true, safeAreaTopPx: 59, viewportWidthPx: 393 }), 64);
  // iPad / wide viewport (>= 768) -> keep native safeAreaTopPx
  assert.equal(resolveIOSHeaderTopOffsetPx({ isIOS: true, isStandalone: true, safeAreaTopPx: 44, viewportWidthPx: 820 }), 44);
});

test('resolveInstallMode prioritizes installed > native > ios > gas-guide > browser-guide', () => {
  assert.equal(
    resolveInstallMode({ isInstalled: true, hasDeferredPrompt: true, isIOS: true, isGas: true }),
    'installed'
  );
  assert.equal(
    resolveInstallMode({ isInstalled: false, hasDeferredPrompt: true, isIOS: false, isGas: false }),
    'native'
  );
  assert.equal(
    resolveInstallMode({ isInstalled: false, hasDeferredPrompt: false, isIOS: true, isGas: true }),
    'ios'
  );
  assert.equal(
    resolveInstallMode({ isInstalled: false, hasDeferredPrompt: false, isIOS: false, isGas: true }),
    'gas-guide'
  );
  assert.equal(
    resolveInstallMode({ isInstalled: false, hasDeferredPrompt: false, isIOS: false, isGas: false }),
    'browser-guide'
  );
});

test('normalizeGasExecUrl strips query/hash cleanly and rejects invalid URLs', () => {
  assert.equal(
    normalizeGasExecUrl('https://script.google.com/macros/s/AKfycb123/exec?manifest=1#top'),
    'https://script.google.com/macros/s/AKfycb123/exec'
  );
  assert.equal(normalizeGasExecUrl('javascript:alert(1)'), null);
  assert.equal(normalizeGasExecUrl(''), null);
});

test('upsertQuotationList prepends new quotations and updates existing ones in place', () => {
  const base: QuotationRecord = {
    quoteNumber: 'QT6912001',
    date: '12 ธ.ค. 2569',
    customerId: 'CUST-001',
    customerName: 'ร้านเดิม',
    customerAddress: '',
    customerTaxId: '',
    customerContact: '',
    customerShipping: '',
    validDays: '30',
    paymentTerm: '30',
    note: '',
    includeVat: false,
    grandTotal: 100,
    items: [],
    updatedAt: '2026-12-12T00:00:00.000Z',
  };
  const added = upsertQuotationList([base], { ...base, quoteNumber: 'QT6912002', grandTotal: 200 });
  assert.equal(added.length, 2);
  assert.equal(added[0].quoteNumber, 'QT6912002');

  const updated = upsertQuotationList(added, { ...base, grandTotal: 550 });
  assert.equal(updated.length, 2);
  assert.equal(updated[1].grandTotal, 550);
});
