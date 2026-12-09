import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { updateProfile, useProfile } from "@/lib/profile"
import { formatDotDate, validatePasswordChange } from "../profile-form"
import { SettingsSection } from "./SettingsSection"

/** Password age and a way to change it. */
export function SecuritySection() {
  const { passwordUpdatedAt } = useProfile()
  const [changing, setChanging] = useState(false)

  return (
    <SettingsSection title="Security" cardClassName="flex flex-wrap items-center justify-between gap-4 px-5 pt-[18px] pb-[18px]">
      <div className="flex flex-col gap-1">
        <p className="text-base leading-5 text-[#171918]">Password</p>
        <p className="text-sm leading-5 text-[#727272]">Last updated {formatDotDate(passwordUpdatedAt)}</p>
      </div>
      <button
        type="button"
        onClick={() => setChanging(true)}
        className="flex h-10 items-center rounded-[12px] border border-blue-500 px-6 text-sm leading-5 text-blue-500 transition-colors hover:bg-[#eaf6ff]"
      >
        Change password
      </button>
      {changing && <ChangePasswordModal onClose={() => setChanging(false)} />}
    </SettingsSection>
  )
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState({ current: "", next: "", confirm: "" })
  const [errors, setErrors] = useState<ReturnType<typeof validatePasswordChange>>({})

  function change(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validatePasswordChange(values.current, values.next, values.confirm)
    setErrors(found)
    if (Object.values(found).some(Boolean)) return
    // Mock: the auth API will verify the current password and store the new one.
    updateProfile({ passwordUpdatedAt: new Date().toISOString().slice(0, 10) })
    onClose()
  }

  return (
    <Modal width={540} onClose={onClose}>
      <ModalHeader title="Change password" description="Use at least 8 characters, including a letter and a number." />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col">
        <div className="flex flex-col gap-4 px-6">
          <TextField
            label="Current password"
            revealable
            autoComplete="current-password"
            value={values.current}
            onChange={(event) => change("current", event.target.value)}
            error={errors.current}
          />
          <TextField
            label="New password"
            revealable
            autoComplete="new-password"
            value={values.next}
            onChange={(event) => change("next", event.target.value)}
            error={errors.next}
          />
          <TextField
            label="Confirm new password"
            revealable
            autoComplete="new-password"
            value={values.confirm}
            onChange={(event) => change("confirm", event.target.value)}
            error={errors.confirm}
          />
        </div>
        <ModalActions className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1">
            Update password
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
