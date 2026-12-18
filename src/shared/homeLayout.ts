export type HomeCardSize = 'compact' | 'standard' | 'large';
export type HomeColumnSetting = 'auto' | 1 | 2 | 3 | 4 | 5;
export type HomeSectionWidth = 'auto' | '1/3' | '1/2' | '2/3' | 'full';
export type HomePresetKey = 'auto' | 'compact' | 'standard' | 'large';

export interface HomeSectionLayout {
  visible: boolean;
  size: HomeCardSize;
  columns: HomeColumnSetting;
  width: HomeSectionWidth;
}

export interface HomeLayoutConfig {
  preset: HomePresetKey;
  kpi: HomeSectionLayout;
  categories: HomeSectionLayout;
  chart: HomeSectionLayout;
  quickActions: HomeSectionLayout;
}

export const HOME_LAYOUT_STORAGE_KEY = 'ssk_home_layout_v1';

export const DEFAULT_HOME_LAYOUT: HomeLayoutConfig = {
  preset: 'auto',
  kpi: {
    visible: true,
    size: 'standard',
    columns: 'auto',
    width: 'full',
  },
  categories: {
    visible: true,
    size: 'standard',
    columns: 'auto',
    width: 'full',
  },
  chart: {
    visible: true,
    size: 'standard',
    columns: 'auto',
    width: '2/3',
  },
  quickActions: {
    visible: true,
    size: 'standard',
    columns: 'auto',
    width: '1/3',
  },
};

export function createPresetHomeLayout(preset: HomePresetKey): HomeLayoutConfig {
  if (preset === 'compact') {
    return {
      preset: 'compact',
      kpi: { visible: true, size: 'compact', columns: 'auto', width: 'full' },
      categories: { visible: true, size: 'compact', columns: 'auto', width: 'full' },
      chart: { visible: true, size: 'compact', columns: 'auto', width: '2/3' },
      quickActions: { visible: true, size: 'compact', columns: 'auto', width: '1/3' },
    };
  }
  if (preset === 'large') {
    return {
      preset: 'large',
      kpi: { visible: true, size: 'large', columns: 'auto', width: 'full' },
      categories: { visible: true, size: 'large', columns: 3, width: 'full' },
      chart: { visible: true, size: 'large', columns: 'auto', width: '2/3' },
      quickActions: { visible: true, size: 'large', columns: 'auto', width: '1/3' },
    };
  }
  return {
    ...DEFAULT_HOME_LAYOUT,
    preset,
    kpi: { ...DEFAULT_HOME_LAYOUT.kpi },
    categories: { ...DEFAULT_HOME_LAYOUT.categories },
    chart: { ...DEFAULT_HOME_LAYOUT.chart },
    quickActions: { ...DEFAULT_HOME_LAYOUT.quickActions },
  };
}

const VALID_SIZES: HomeCardSize[] = ['compact', 'standard', 'large'];
const VALID_COLS: HomeColumnSetting[] = ['auto', 1, 2, 3, 4, 5];
const VALID_WIDTHS: HomeSectionWidth[] = ['auto', '1/3', '1/2', '2/3', 'full'];
const VALID_PRESETS: HomePresetKey[] = ['auto', 'compact', 'standard', 'large'];

function sanitizeSection(
  raw: unknown,
  fallback: HomeSectionLayout
): HomeSectionLayout {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Record<string, unknown>;
  const size = VALID_SIZES.includes(obj.size as HomeCardSize)
    ? (obj.size as HomeCardSize)
    : fallback.size;
  const columns = VALID_COLS.includes(obj.columns as HomeColumnSetting)
    ? (obj.columns as HomeColumnSetting)
    : fallback.columns;
  const width = VALID_WIDTHS.includes(obj.width as HomeSectionWidth)
    ? (obj.width as HomeSectionWidth)
    : fallback.width;
  const visible = typeof obj.visible === 'boolean' ? obj.visible : fallback.visible;
  return { visible, size, columns, width };
}

export function normalizeHomeLayoutConfig(raw: unknown): HomeLayoutConfig {
  if (!raw || typeof raw !== 'object') {
    return createPresetHomeLayout('auto');
  }
  const obj = raw as Record<string, unknown>;
  const preset = VALID_PRESETS.includes(obj.preset as HomePresetKey)
    ? (obj.preset as HomePresetKey)
    : 'auto';
  return {
    preset,
    kpi: sanitizeSection(obj.kpi, DEFAULT_HOME_LAYOUT.kpi),
    categories: sanitizeSection(obj.categories, DEFAULT_HOME_LAYOUT.categories),
    chart: sanitizeSection(obj.chart, DEFAULT_HOME_LAYOUT.chart),
    quickActions: sanitizeSection(obj.quickActions, DEFAULT_HOME_LAYOUT.quickActions),
  };
}

export function getKpiGridClass(columns: HomeColumnSetting): string {
  switch (columns) {
    case 1:
      return 'grid-cols-1';
    case 2:
      return 'grid-cols-2';
    case 3:
    case 4:
    case 5:
      return 'grid-cols-1 sm:grid-cols-3';
    case 'auto':
    default:
      return 'grid-cols-2 sm:grid-cols-3';
  }
}

export function getCategoryGridClass(
  columns: HomeColumnSetting,
  size: HomeCardSize
): string {
  switch (columns) {
    case 1:
      return 'grid-cols-1';
    case 2:
      return 'grid-cols-2';
    case 3:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
    case 4:
      return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
    case 5:
      return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
    case 'auto':
    default:
      if (size === 'compact') {
        return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
      }
      if (size === 'large') {
        return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
      }
      return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
  }
}

export function getSectionSpanClass(
  width: HomeSectionWidth,
  fallbackWidth: '2/3' | '1/3' = '2/3'
): string {
  const effective = width === 'auto' ? fallbackWidth : width;
  switch (effective) {
    case '1/3':
      return 'col-span-1 md:col-span-5 lg:col-span-4';
    case '1/2':
      return 'col-span-1 md:col-span-6';
    case '2/3':
      return 'col-span-1 md:col-span-7 lg:col-span-8';
    case 'full':
    default:
      return 'col-span-1 md:col-span-12';
  }
}

export function getKpiSizeClasses(size: HomeCardSize) {
  if (size === 'compact') {
    return {
      card: 'p-3 sm:p-3.5 rounded-xl',
      label: 'text-[11px] sm:text-xs',
      value: 'text-xl sm:text-2xl',
      iconBox: 'w-9 h-9 sm:w-10 sm:h-10 rounded-xl',
      icon: 'w-4 h-4 sm:w-5 sm:h-5',
    };
  }
  if (size === 'large') {
    return {
      card: 'p-4 sm:p-6 rounded-2xl',
      label: 'text-xs sm:text-sm',
      value: 'text-2xl sm:text-4xl',
      iconBox: 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl',
      icon: 'w-6 h-6 sm:w-7 sm:h-7',
    };
  }
  return {
    card: 'p-3.5 sm:p-4 rounded-2xl',
    label: 'text-xs',
    value: 'text-xl sm:text-2xl lg:text-3xl',
    iconBox: 'w-10 h-10 sm:w-11 sm:h-11 rounded-xl',
    icon: 'w-5 h-5 sm:w-6 sm:h-6',
  };
}

export function getCategoryCardSizeClasses(size: HomeCardSize) {
  if (size === 'compact') {
    return {
      card: 'p-3 rounded-xl space-y-2.5',
      iconBox: 'w-9 h-9 rounded-xl',
      icon: 'w-4 h-4 sm:w-5 sm:h-5',
      count: 'text-lg sm:text-xl',
      title: 'text-xs sm:text-[13px] line-clamp-2',
      showDescription: false,
      footer: 'pt-2 text-[11px]',
    };
  }
  if (size === 'large') {
    return {
      card: 'p-4 sm:p-5 rounded-2xl space-y-4',
      iconBox: 'w-12 h-12 rounded-2xl',
      icon: 'w-6 h-6',
      count: 'text-2xl sm:text-3xl',
      title: 'text-sm sm:text-base',
      showDescription: true,
      footer: 'pt-2.5 text-xs',
    };
  }
  return {
    card: 'p-3 sm:p-4 rounded-2xl space-y-3',
    iconBox: 'w-10 h-10 sm:w-11 sm:h-11 rounded-xl',
    icon: 'w-5 h-5',
    count: 'text-xl sm:text-2xl',
    title: 'text-xs sm:text-sm line-clamp-2',
    showDescription: true,
    footer: 'pt-2 text-[11px] sm:text-xs',
  };
}

export function getChartSizeClasses(size: HomeCardSize) {
  if (size === 'compact') {
    return {
      card: 'p-3.5 sm:p-4 rounded-xl space-y-3',
      list: 'space-y-1.5 pt-1',
      row: 'space-y-1 p-1.5 rounded-lg',
      bar: 'h-2',
    };
  }
  if (size === 'large') {
    return {
      card: 'p-5 sm:p-6 rounded-2xl space-y-5',
      list: 'space-y-4 pt-2',
      row: 'space-y-2 p-3 rounded-xl',
      bar: 'h-3.5',
    };
  }
  return {
    card: 'p-4 sm:p-5 rounded-2xl space-y-4',
    list: 'space-y-2.5 pt-1',
    row: 'space-y-1.5 p-2 rounded-xl',
    bar: 'h-2.5',
  };
}

export function getQuickActionsSizeClasses(size: HomeCardSize) {
  if (size === 'compact') {
    return {
      card: 'p-3.5 sm:p-4 rounded-xl space-y-3',
      list: 'space-y-2 pt-1',
      button: 'min-h-[40px] px-3 py-2 rounded-lg text-xs',
    };
  }
  if (size === 'large') {
    return {
      card: 'p-5 sm:p-6 rounded-2xl space-y-5',
      list: 'space-y-3 pt-2',
      button: 'min-h-[52px] px-4 py-3.5 rounded-xl text-sm',
    };
  }
  return {
    card: 'p-4 sm:p-5 rounded-2xl space-y-4',
    list: 'space-y-2.5 pt-1.5',
    button: 'min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs sm:text-sm',
  };
}
