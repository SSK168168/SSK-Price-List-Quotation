export const A4_SHEET_WIDTH_PX = 794;
export const A4_SHEET_MIN_HEIGHT_PX = 1120;

/**
 * Compute scale factor for fitting an A4 sheet (794px wide) inside
 * an available container width without overflowing or upscaling past 1.
 */
export function computeA4PreviewScale(
  containerWidthPx: number,
  sheetWidthPx: number = A4_SHEET_WIDTH_PX
): number {
  if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
    return 1;
  }
  if (!Number.isFinite(sheetWidthPx) || sheetWidthPx <= 0) {
    return 1;
  }
  const raw = containerWidthPx / sheetWidthPx;
  return Math.max(0.25, Math.min(1, Number(raw.toFixed(4))));
}
