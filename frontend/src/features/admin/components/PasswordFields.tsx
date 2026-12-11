import { useId } from "react"

import { TextField } from "@/components/ui/text-field"
import { PasswordChecklist } from "@/features/auth/components/PasswordChecklist"

import { passwordRules } from "../auth/schemas"

export type PasswordPair = { new_password: string; confirm_password: string }

/** New password with the live checklist (12+ characters, a letter, a number), then confirm. */
export function PasswordFields({
  value,
  onChange,
  errors = {},
}: {
  value: PasswordPair
  onChange: (value: PasswordPair) => void
  errors?: Partial<Record<keyof PasswordPair, string>>
}) {
  const checklistId = useId()
  return (
    <>
      <TextField
        label="New password"
        revealable
        autoComplete="new-password"
        value={value.new_password}
        error={errors.new_password}
        aria-describedby={checklistId}
        onChange={(event) => onChange({ ...value, new_password: event.target.value })}
      />
      <PasswordChecklist id={checklistId} rules={passwordRules(value.new_password)} />
      <TextField
        label="Confirm new password"
        revealable
        autoComplete="new-password"
        value={value.confirm_password}
        error={errors.confirm_password}
        onChange={(event) => onChange({ ...value, confirm_password: event.target.value })}
      />
    </>
  )
}
