export const GRID_LIMITS = {
   minCols: 2,
   maxCols: 8,
   minRows: 2,
   maxRows: 6,
} as const;

/**
 * Number of pages needed for `total` items. An empty list still has one page.
 *
 * @param number total - item count
 * @param number perPage - items that fit on one page
 * @return number - page count, at least 1
 */
export function getPageCount(total: number, perPage: number): number {
   if ((perPage < 1) || (total < 1)) {
      return 1;
   }
   return Math.ceil(total / perPage);
}

/** Keeps a page index in range, e.g. after the grid grew and pages vanished. */
export function clampPage(page: number, total: number, perPage: number): number {
   const lastPage = getPageCount(total, perPage) - 1;
   if (!Number.isFinite(page)) {
      return 0;
   }
   return Math.min(Math.max(Math.trunc(page), 0), lastPage);
}

/**
 * Items shown on one page.
 *
 * @example getPageItems(['a', 'b', 'c', 'd', 'e'], 1, 2) // ['c', 'd']
 */
export function getPageItems<T>(items: readonly T[], page: number, perPage: number): T[] {
   const safePage = clampPage(page, items.length, perPage);
   const start = safePage * perPage;
   return items.slice(start, start + perPage);
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
   const num = Number(value);
   if (!Number.isFinite(num)) {
      return fallback;
   }
   return Math.min(Math.max(Math.round(num), min), max);
}

export function clampCols(value: unknown, fallback: number): number {
   return clampInt(value, GRID_LIMITS.minCols, GRID_LIMITS.maxCols, fallback);
}

export function clampRows(value: unknown, fallback: number): number {
   return clampInt(value, GRID_LIMITS.minRows, GRID_LIMITS.maxRows, fallback);
}
