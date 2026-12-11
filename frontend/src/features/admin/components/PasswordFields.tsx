import { TextField } from "@/components/ui/text-field"

export type PasswordPair = { new_password: string; confirm_password: string }

/** New password, then confirm. Admin passwords have no strength rules. */
export function PasswordFields({
  value,
  onChange,
  errors = {},
}: {
  value: PasswordPair
  onChange: (value: PasswordPair) => void
  errors?: Partial<Record<keyof PasswordPair, string>>
}) {
  return (
    <>
      <TextField
        label="New password"
        revealable
        autoComplete="new-password"
        value={value.new_password}
        error={errors.new_password}
        onChange={(event) => onChange({ ...value, new_password: event.target.value })}
      />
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
