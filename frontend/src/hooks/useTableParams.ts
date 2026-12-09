import { useSearchParams } from "react-router"

/**
 * Table state kept in the URL so it survives reloads and can be shared:
 * q (search), type (filter tab), page, plus any extra keys the page uses (e.g. tx for an open entry).
 */
export function useTableParams<F extends string>(filters: readonly F[], defaultFilter: F) {
  const [params, setParams] = useSearchParams()
  const type = params.get("type")
  const filter = filters.find((value) => value === type) ?? defaultFilter

  /** Changing the search or filter goes back to the first page; opening an entry adds a history step. */
  function update(changes: Record<string, string | null>, options: { push?: boolean } = {}) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if ("q" in changes || "type" in changes) next.delete("page")
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: !options.push },
    )
  }

  return {
    params,
    query: params.get("q") ?? "",
    filter,
    page: Number(params.get("page")) || 1,
    setQuery: (value: string) => update({ q: value || null }),
    setFilter: (value: F) => update({ type: value === defaultFilter ? null : value }),
    setPage: (value: number) => update({ page: value > 1 ? String(value) : null }),
    update,
  }
}
