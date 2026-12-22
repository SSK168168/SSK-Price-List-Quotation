export const DEFAULT_PAGE_SIZE = 25;

export interface PaginationResult<T> {
  pageItems: T[];
  safePage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  startItem: number;
  endItem: number;
}

export function paginateItems<T>(
  items: readonly T[],
  currentPage: number,
  pageSize: number = DEFAULT_PAGE_SIZE
): PaginationResult<T> {
  const cleanSize =
    Number.isFinite(pageSize) && pageSize >= 1
      ? Math.floor(pageSize)
      : DEFAULT_PAGE_SIZE;
  const totalItems = Array.isArray(items) ? items.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / cleanSize));
  const parsedPage = Number.isFinite(currentPage) ? Math.floor(currentPage) : 1;
  const safePage = Math.min(Math.max(1, parsedPage), totalPages);

  if (totalItems === 0) {
    return {
      pageItems: [],
      safePage: 1,
      totalPages: 1,
      totalItems: 0,
      pageSize: cleanSize,
      startItem: 0,
      endItem: 0,
    };
  }

  const startIdx = (safePage - 1) * cleanSize;
  const endIdx = Math.min(safePage * cleanSize, totalItems);

  return {
    pageItems: items.slice(startIdx, endIdx),
    safePage,
    totalPages,
    totalItems,
    pageSize: cleanSize,
    startItem: startIdx + 1,
    endItem: endIdx,
  };
}
