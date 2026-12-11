import { useMemo } from "react"
import { useSearchParams } from "react-router"

/** Table filters kept in the URL, so they survive reloads and can be shared. Empty values are dropped. */
export function useUrlFilters<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams()
  const signature = keys.map((key) => `${key}=${params.get(key) ?? ""}`).join("&")
  const values = useMemo(() => {
    const result = {} as Partial<Record<K, string>>
    for (const key of keys) {
      const value = params.get(key)
      if (value) result[key] = value
    }
    return result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])
  function set(changes: Partial<Record<K, string | null>>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(changes) as [string, string | null | undefined][]) {
          if (value && value !== "all") next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  }
  return { values, set, clear: () => set(Object.fromEntries(keys.map((key) => [key, null])) as Partial<Record<K, null>>) }
}
