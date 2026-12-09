import { useState } from "react"

/** Checked rows of a table, kept across pages. */
export function useRowSelection() {
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())

  function toggle(id: string) {
    setChecked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /** Ticks every id given, or unticks them all when they are already ticked. */
  function toggleAll(ids: string[]) {
    setChecked((current) => {
      const allChecked = ids.length > 0 && ids.every((id) => current.has(id))
      const next = new Set(current)
      for (const id of ids) {
        if (allChecked) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  const allChecked = (ids: string[]) => ids.length > 0 && ids.every((id) => checked.has(id))

  return { checked, toggle, toggleAll, allChecked }
}
