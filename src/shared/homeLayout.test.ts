import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPresetHomeLayout,
  getCategoryGridClass,
  getKpiGridClass,
  getSectionSpanClass,
  normalizeHomeLayoutConfig,
} from './homeLayout.ts';

test('normalizeHomeLayoutConfig falls back cleanly on invalid input and preserves valid overrides', () => {
  const fallback = normalizeHomeLayoutConfig(null);
  assert.equal(fallback.preset, 'auto');
  assert.equal(fallback.categories.size, 'standard');

  const custom = normalizeHomeLayoutConfig({
    preset: 'compact',
    kpi: { visible: false, size: 'large', columns: 2, width: 'full' },
    categories: { visible: true, size: 'compact', columns: 5, width: 'full' },
    chart: { visible: true, size: 'large', columns: 'auto', width: '1/2' },
    quickActions: { visible: true, size: 'small-invalid', columns: 99, width: '1/2' },
  });

  assert.equal(custom.preset, 'compact');
  assert.equal(custom.kpi.visible, false);
  assert.equal(custom.kpi.size, 'large');
  assert.equal(custom.kpi.columns, 2);
  assert.equal(custom.categories.columns, 5);
  assert.equal(custom.chart.width, '1/2');
  assert.equal(custom.quickActions.size, 'standard');
  assert.equal(custom.quickActions.columns, 'auto');
});

test('createPresetHomeLayout produces consistent compact and large presets', () => {
  const compact = createPresetHomeLayout('compact');
  assert.equal(compact.kpi.size, 'compact');
  assert.equal(compact.categories.size, 'compact');
  assert.equal(compact.chart.size, 'compact');
  assert.equal(compact.quickActions.size, 'compact');

  const large = createPresetHomeLayout('large');
  assert.equal(large.categories.size, 'large');
  assert.equal(large.categories.columns, 3);
});

test('grid and section span helpers return expected responsive Tailwind classes', () => {
  assert.equal(getKpiGridClass('auto'), 'grid-cols-2 sm:grid-cols-3');
  assert.equal(getKpiGridClass(1), 'grid-cols-1');
  assert.equal(getCategoryGridClass('auto', 'standard'), 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5');
  assert.equal(getCategoryGridClass('auto', 'large'), 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3');
  assert.equal(getCategoryGridClass(4, 'compact'), 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4');
  assert.equal(getSectionSpanClass('full', '2/3'), 'col-span-1 md:col-span-12');
  assert.equal(getSectionSpanClass('1/2', '1/3'), 'col-span-1 md:col-span-6');
});
