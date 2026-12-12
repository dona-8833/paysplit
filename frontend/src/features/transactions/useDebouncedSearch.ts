import { useEffect, useState } from "react"

import { SEARCH_MIN_LENGTH } from "./schemas"

/**
 * The search box's text, sent on 300 ms after typing stops. A single character is never searched,
 * and clearing the box clears the search.
 */
export function useDebouncedSearch(current: string | null, onSearch: (q: string | null) => void) {
  const [text, setText] = useState(current ?? "")

  useEffect(() => {
    const q = text.trim()
    if (q.length > 0 && q.length < SEARCH_MIN_LENGTH) return
    if ((q || null) === current) return
    const timer = window.setTimeout(() => onSearch(q || null), 300)
    return () => window.clearTimeout(timer)
  }, [text, current, onSearch])

  return [text, setText] as const
}
