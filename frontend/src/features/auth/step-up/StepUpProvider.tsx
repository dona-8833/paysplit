import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"

import { ConfirmPasswordDialog } from "./ConfirmPasswordDialog"
import { isStepUpRequired, StepUpCancelled, StepUpContext, type StepUp, type StepUpGrant } from "./step-up"

type Pending = { resolve: (token: string) => void; reject: (error: StepUpCancelled) => void }

/**
 * Lets any page run a protected request with `useStepUp().run(fn)`. Holds no token: the one the
 * dialog gets is passed straight into the retried request and then forgotten.
 */
export function StepUpProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const pending = useRef<Pending | null>(null)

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
