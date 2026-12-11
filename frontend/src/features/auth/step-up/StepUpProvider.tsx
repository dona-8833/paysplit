import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { ConfirmPasswordDialog } from "./ConfirmPasswordDialog"
import { isStepUpRequired, StepUpCancelled, StepUpContext, type StepUp, type StepUpGrant } from "./step-up"

/** Same as settings' securityActivityKey; spelled out here so auth doesn't import settings. */
const SECURITY_ACTIVITY_KEY = ["me", "security-activity"] as const

type Pending = { resolve: (token: string) => void; reject: (error: StepUpCancelled) => void }

/**
 * Lets any page run a protected request with `useStepUp().run(fn)`. Holds no token: the one the
 * dialog gets is passed straight into the retried request and then forgotten.
 */
export function StepUpProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const pending = useRef<Pending | null>(null)
  const queryClient = useQueryClient()

  const askForToken = useCallback(
    () =>
      new Promise<string>((resolve, reject) => {
        // One prompt at a time: a newer request replaces an older one still waiting.
        pending.current?.reject(new StepUpCancelled())
        pending.current = { resolve, reject }
        setOpen(true)
      }),
    [],
  )

  const value = useMemo<StepUp>(
    () => ({
      run: async (fn) => {
        try {
          return await fn()
        } catch (error) {
          if (!isStepUpRequired(error)) throw error
          const token = await askForToken()
          return fn(token)
        }
      },
    }),
    [askForToken],
  )

  function settle(grant: StepUpGrant | null) {
    const waiting = pending.current
    pending.current = null
    setOpen(false)
    // Confirming (or failing to confirm) the password is security activity too.
    void queryClient.invalidateQueries({ queryKey: SECURITY_ACTIVITY_KEY })
    if (grant) waiting?.resolve(grant.step_up_token)
    else waiting?.reject(new StepUpCancelled())
  }

  return (
    <StepUpContext.Provider value={value}>
      {children}
      {open && <ConfirmPasswordDialog onConfirmed={(grant) => settle(grant)} onCancel={() => settle(null)} />}
    </StepUpContext.Provider>
  )
}
