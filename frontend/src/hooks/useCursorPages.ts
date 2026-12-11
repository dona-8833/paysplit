import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

/** One page of a cursor-paginated list. */
export type CursorPage<T> = { items: T[]; next_cursor: string | null }

/**
 * Cursor pagination for histories: remembers the cursors of the pages already seen so Previous
 * works, and keeps the last page on screen while the next one loads.
 */
export function useCursorPages<T>(
  baseKey: readonly unknown[],
  fetchPage: (cursor: string | null) => Promise<CursorPage<T>>,
  enabled: boolean,
) {
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const index = cursors.length - 1
  const query = useQuery({
    queryKey: [...baseKey, { cursor: cursors[index] }],
    queryFn: () => fetchPage(cursors[index]),
    enabled,
    placeholderData: keepPreviousData,
  })
  const nextCursor = query.data?.next_cursor ?? null
  return {
    ...query,
    page: index + 1,
    hasNext: Boolean(nextCursor) && !query.isPlaceholderData,
    hasPrevious: index > 0,
    next: () => nextCursor && setCursors((current) => [...current, nextCursor]),
    previous: () => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current)),
  }
}
