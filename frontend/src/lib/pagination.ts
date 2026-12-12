/** Rows per page in client-side paginated tables. */
export const PAGE_SIZE = 10

export type PageItem = number | "ellipsis-start" | "ellipsis-end"

/**
 * Page buttons to show: the first five pages, then "…" and the last page, as in the design;
 * near the middle, the current page with its neighbours between the first and last.
 */
export function pageItems(current: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  if (current <= 4) return [1, 2, 3, 4, 5, "ellipsis-end", total]
  if (current >= total - 3) return [1, "ellipsis-start", total - 4, total - 3, total - 2, total - 1, total]
  return [1, "ellipsis-start", current - 1, current, current + 1, "ellipsis-end", total]
}

/** At most five buttons for narrow screens: first, current and last, with "…" between. */
export function compactPageItems(current: number, total: number): PageItem[] {
  if (total <= 5) return Array.from({ length: total }, (_, index) => index + 1)
  const items: PageItem[] = [1]
  if (current > 2) items.push("ellipsis-start")
  if (current !== 1 && current !== total) items.push(current)
  if (current < total - 1) items.push("ellipsis-end")
  items.push(total)
  return items
}

/** Clamps the requested page into range and returns that page's slice. */
export function paginate<T>(items: readonly T[], requestedPage: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), pageCount)
  return { page, pageCount, rows: items.slice((page - 1) * pageSize, page * pageSize) }
}
