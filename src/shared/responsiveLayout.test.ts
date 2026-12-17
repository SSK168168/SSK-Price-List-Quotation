import test from 'node:test';
import assert from 'node:assert/strict';
import {
  A4_SHEET_WIDTH_PX,
  computeA4PreviewScale,
} from './responsiveLayout';

test('computeA4PreviewScale scales down cleanly for 360px mobile container', () => {
  const scale = computeA4PreviewScale(342);
  assert.ok(scale > 0.42 && scale < 0.44);
  assert.ok(A4_SHEET_WIDTH_PX * scale <= 342.1);
});

test('computeA4PreviewScale caps scale at 1 for desktop containers', () => {
  assert.equal(computeA4PreviewScale(900), 1);
  assert.equal(computeA4PreviewScale(A4_SHEET_WIDTH_PX), 1);
});

test('computeA4PreviewScale handles invalid or zero widths safely', () => {
  assert.equal(computeA4PreviewScale(0), 1);
  assert.equal(computeA4PreviewScale(-100), 1);
  assert.equal(computeA4PreviewScale(Number.NaN), 1);
});
