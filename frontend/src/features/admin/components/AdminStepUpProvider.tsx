import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { isApiError } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"

import { requestStepUp } from "../auth/api"
import { onAdminSessionCleared } from "../lib/admin-session"
import { codePayload, emptyCode, type CodeValue } from "../lib/code"
import { AdminStepUpCancelled, AdminStepUpContext, isAdminStepUpRequired, type AdminStepUp } from "../lib/step-up"
import { CodeField } from "./CodeField"

type Pending = { resolve: (token: string) => void; reject: (error: AdminStepUpCancelled) => void }

/** Admin version of the customer StepUpProvider: password plus authenticator code. */
export function AdminStepUpProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const pending = useRef<Pending | null>(null)

  const cancel = useCallback(() => {
    pending.current?.reject(new AdminStepUpCancelled())
    pending.current = null
    setOpen(false)
  }, [])

  // Sign-out drops a prompt that is still open.
  useEffect(() => onAdminSessionCleared(cancel), [cancel])

  const value = useMemo<AdminStepUp>(
    () => ({
      run: async (fn) => {
        try {
          return await fn()
        } catch (error) {
          if (!isAdminStepUpRequired(error)) throw error
          const token = await new Promise<string>((resolve, reject) => {
            pending.current?.reject(new AdminStepUpCancelled())
            pending.current = { resolve, reject }
            setOpen(true)
          })
          return fn(token)
        }
      },
    }),
    [],
  )

  return (
    <AdminStepUpContext.Provider value={value}>
      {children}
      {open && (
        <AdminStepUpDialog
          onCancel={cancel}
          onConfirmed={(token) => {
            const waiting = pending.current
            pending.current = null
            setOpen(false)
            waiting?.resolve(token)
          }}
        />
      )}
    </AdminStepUpContext.Provider>
  )
}

function AdminStepUpDialog({ onConfirmed, onCancel }: { onConfirmed: (token: string) => void; onCancel: () => void }) {
  const [password, setPassword] = useState("")
  const [code, setCode] = useState<CodeValue>(emptyCode)
  const [errors, setErrors] = useState<{ password?: string; code?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const payload = codePayload(code)
    const next = {
      password: password ? undefined : "Enter your password",
      code: payload && "code" in payload ? undefined : "Enter the 6-digit code from your authenticator app",
    }
    if (next.password || next.code) {
      setErrors(next)
      return
    }
    setBusy(true)
    setErrors({})
    try {
      const grant = await requestStepUp(password, (payload as { code: string }).code)
      setPassword("")
      onConfirmed(grant.step_up_token)
    } catch (error) {
      setBusy(false)
      setCode(emptyCode())
      if (isApiError(error) && (error.code === "INVALID_CREDENTIALS" || error.code === "INVALID_PASSWORD")) {
        setPassword("")
        setErrors({ password: "That password isn't right. Try again." })
      } else if (isApiError(error) && error.code === "INVALID_CODE") {
        setErrors({ code: "That code didn't work. Check your authenticator app and try again." })
      } else setErrors({ form: errorMessage(error) })
    }
  }

  return (
    <Modal width={480} onClose={onCancel}>
      <ModalHeader title="Confirm it's you" description="Enter your password and a code from your authenticator app." />
      <form noValidate onSubmit={(event) => void submit(event)} className="flex w-full flex-col" aria-busy={busy}>
        <div className="flex flex-col gap-4 px-6">
          <TextField
            label="Password"
            revealable
            autoComplete="current-password"
            value={password}
            error={errors.password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <CodeField value={code} onChange={setCode} error={errors.code} />
          <FormAlert message={errors.form ?? null} />
        </div>
        <ModalActions className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={busy}>
            {busy ? "Checking…" : "Continue"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
