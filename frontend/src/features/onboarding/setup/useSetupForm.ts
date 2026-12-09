import { useState } from "react"

import type { SetupData, SetupErrors } from "./setup"

/** Setup form values and errors; editing a field clears its error. */
export function useSetupForm(initial: SetupData | (() => SetupData)) {
  const [data, setData] = useState<SetupData>(initial)
  const [errors, setErrors] = useState<SetupErrors>({})

  function update(patch: Partial<SetupData>) {
    setData((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const next = { ...current }
      for (const key of Object.keys(patch)) delete next[key as keyof SetupData]
      return next
    })
  }

  return { data, errors, setErrors, update }
}
