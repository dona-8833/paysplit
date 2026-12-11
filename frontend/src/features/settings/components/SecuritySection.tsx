import { useId, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { PasswordChecklist } from "@/features/auth/components/PasswordChecklist"
import { describeError } from "@/features/auth/errors"
import { checkPasswordRules } from "@/features/auth/schemas"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { useProfile } from "@/features/onboarding/hooks"
import { INVALID_PASSWORD, isApiError } from "@/lib/api-client"
import { toast } from "@/lib/toast"

import { EMAIL_CHANGE_IMPACT } from "../copy"
import { useChangePassword } from "../hooks"
import { passwordChangeSchema, type PasswordChangeValues } from "../schemas"
import { ChangeEmailDialog } from "./ChangeEmailDialog"
import { PendingEmailBanner } from "./PendingEmailBanner"
import { SecurityActivity } from "./SecurityActivity"
import { SettingsPanel, SettingsSection } from "./SettingsSection"

const PASSWORD_FIELDS = ["current_password", "new_password", "confirm_password"] as const
const EMPTY: PasswordChangeValues = { current_password: "", new_password: "", confirm_password: "" }

/** /settings/security: change password, the sign-in email (FR-25) and recent security activity (FR-26). */
export function SecuritySection() {
  const profile = useProfile()
  return (
    <SettingsPanel>
      <ChangePasswordForm email={profile.data?.email ?? ""} />
      <SettingsSection title="Sign-in email" cardClassName="flex flex-col gap-3 px-5 py-[18px]">
        {profile.isPending ? (
          <SectionSkeleton label="Loading your email" lines={2} className="p-0" />
        ) : profile.isError ? (
          <SectionError what="your email" onRetry={() => void profile.refetch()} className="p-0" />
        ) : (
          <EmailRow email={profile.data.email} masked={profile.data.email_masked ?? profile.data.email} />
        )}
      </SettingsSection>
      <SecurityActivity />
    </SettingsPanel>
  )
}

function EmailRow({ email, masked }: { email: string; masked: string }) {
  const profile = useProfile()
  const pending = profile.data?.pending_email_change ?? null
  const [dialog, setDialog] = useState<"closed" | "new" | "code">("closed")
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 font-inter">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base leading-5 text-[#171918]">{masked}</p>
          <p className="max-w-[520px] text-sm leading-5 text-[#727272]">{EMAIL_CHANGE_IMPACT}</p>
        </div>
        <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-6" onClick={() => setDialog("new")}>
          Change email
        </Button>
      </div>
      {pending && <PendingEmailBanner change={pending} onEnterCode={() => setDialog("code")} />}
      {dialog !== "closed" && (
        <ChangeEmailDialog
          currentEmail={email}
          pendingEmailMasked={dialog === "code" ? pending?.new_email_masked : null}
          onClose={() => setDialog("closed")}
        />
      )}
    </>
  )
}

/** Current, new and confirm; the FR-01 rules shown live under the new password. */
function ChangePasswordForm({ email }: { email: string }) {
  const checklistId = useId()
  const change = useChangePassword()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<PasswordChangeValues>({
    resolver: zodResolver(passwordChangeSchema(email)),
    defaultValues: EMPTY,
  })
  const { errors } = form.formState
  const newPassword = useWatch({ control: form.control, name: "new_password" })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await change.submit(values)
      form.reset(EMPTY)
      toast({ message: "Password changed. You've been signed out on your other devices." })
    } catch (error) {
      if (isApiError(error) && error.code === INVALID_PASSWORD) {
        form.resetField("current_password")
        form.setError("current_password", { message: "That password isn't right." }, { shouldFocus: true })
        return
      }
      let mapped = false
      for (const name of PASSWORD_FIELDS) {
        const message = isApiError(error) ? error.fields?.[name] : undefined
        if (message) {
          form.setError(name, { message })
          mapped = true
        }
      }
      if (!mapped) setFormError(describeError(error))
    }
  })

  return (
    <form noValidate onSubmit={(event) => void submit(event)} aria-label="Change password" className="flex flex-col">
      <SettingsSection title="Password" cardClassName="flex flex-col gap-4 px-5 py-[18px]">
        <p className="font-inter text-sm leading-5 text-[#727272]">
          Changing your password signs you out on your other devices. You stay signed in here.
        </p>
        <TextField
          label="Current password"
          revealable
          autoComplete="current-password"
          error={errors.current_password?.message}
          {...form.register("current_password")}
        />
        <div className="flex flex-col gap-2">
          <TextField
            label="New password"
            revealable
            autoComplete="new-password"
            aria-describedby={checklistId}
            error={errors.new_password?.message}
            {...form.register("new_password")}
          />
          <PasswordChecklist id={checklistId} rules={checkPasswordRules(newPassword, email)} />
        </div>
        <TextField
          label="Confirm new password"
          revealable
          autoComplete="new-password"
          error={errors.confirm_password?.message}
          {...form.register("confirm_password")}
        />
        <FormAlert message={formError} />
        <Button type="submit" variant="brand" className="h-10 self-end rounded-[12px] px-6" disabled={change.pending}>
          {change.pending ? "Changing…" : "Change password"}
        </Button>
      </SettingsSection>
    </form>
  )
}
