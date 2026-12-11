import { useId, useState, type ReactNode } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"

import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { PasswordChecklist } from "@/features/auth/components/PasswordChecklist"
import { describeError } from "@/features/auth/errors"
import { useLogout } from "@/features/auth/hooks"
import { checkPasswordRules } from "@/features/auth/schemas"
import { useChangePassword } from "@/features/settings/hooks"
import { passwordChangeSchema, type PasswordChangeValues } from "@/features/settings/schemas"
import { INVALID_PASSWORD, isApiError } from "@/lib/api-client"
import { formatDate } from "@/lib/format"
import { toast } from "@/lib/toast"

import { AdminAvatar, ContentFrame } from "../components/AdminBits"
import { useAdminMe } from "../hooks"
import type { AdminMe } from "../types"

const EMPTY: PasswordChangeValues = { current_password: "", new_password: "", confirm_password: "" }
const PASSWORD_FIELDS = ["current_password", "new_password", "confirm_password"] as const

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] px-[7px] pb-[7px]">
      <h2 className="px-4 py-4 text-lg leading-[22px] text-[#171918]">{title}</h2>
      <div className="rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">{children}</div>
    </section>
  )
}

function AdminCard({ me }: { me: AdminMe }) {
  const logout = useLogout()
  return (
    <section
      aria-label="Your admin account"
      className="flex flex-col gap-6 self-start rounded-[24px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] p-5"
    >
      <div className="flex items-center gap-5 border-b border-[#e4e4e4] pb-6">
        <AdminAvatar name={`${me.first_name} ${me.last_name}`} size={72} />
        <div className="flex min-w-0 flex-col">
          <p className="truncate font-arimo text-[28px] leading-9 text-[#000]">
            {me.first_name} {me.last_name}
          </p>
          <p className="text-sm text-[#555653]">{me.role_label}</p>
        </div>
      </div>
      <dl className="flex flex-col gap-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-[#555653]">Account ID:</dt>
          <dd className="truncate text-base text-[#000]">{me.email}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[#555653]">Created:</dt>
          <dd className="text-base text-[#000]">{formatDate(me.created_at, { timeZone: "Africa/Lagos" })}</dd>
        </div>
      </dl>
      <Button
        type="button"
        variant="light-outline"
        className="h-[60px] rounded-[12px] border-blue-500 text-base text-blue-500 hover:bg-[#eff5f9]"
        disabled={logout.isPending}
        onClick={() => logout.mutate()}
      >
        {logout.isPending ? "Signing out…" : "Sign Out"}
      </Button>
    </section>
  )
}

/** Name, email and phone come from the account record; admins can't edit their own here. */
function PersonalDetails({ me }: { me: AdminMe }) {
  return (
    <Panel title="Personal details">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField label="First name" value={me.first_name} readOnly />
        <TextField label="Last name" value={me.last_name} readOnly />
        <TextField label="Email address" value={me.email} readOnly />
        <TextField label="Phone Number" value={me.phone_masked ?? "Not given"} readOnly />
      </div>
      <p className="mt-3 text-sm text-[#727272]">To change these details, ask another super admin.</p>
    </Panel>
  )
}

function PasswordForm({ me }: { me: AdminMe }) {
  const checklistId = useId()
  const change = useChangePassword()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<PasswordChangeValues>({ resolver: zodResolver(passwordChangeSchema(me.email)), defaultValues: EMPTY })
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
    <Panel title="Security">
      <form noValidate aria-label="Change password" onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <div>
          <h3 className="text-base text-[#171918]">Password</h3>
          {me.password_updated_at && <p className="text-sm text-[#555653]">Last updated {formatDate(me.password_updated_at)}</p>}
        </div>
        <TextField
          label="Current Password"
          placeholder="Enter current password"
          revealable
          autoComplete="current-password"
          error={errors.current_password?.message}
          {...form.register("current_password")}
        />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <TextField
              label="New Password"
              placeholder="Enter new password"
              revealable
              autoComplete="new-password"
              aria-describedby={checklistId}
              error={errors.new_password?.message}
              {...form.register("new_password")}
            />
            <PasswordChecklist id={checklistId} rules={checkPasswordRules(newPassword, me.email)} />
          </div>
          <TextField
            label="Confirm New Password"
            placeholder="Re-enter new password"
            revealable
            autoComplete="new-password"
            error={errors.confirm_password?.message}
            {...form.register("confirm_password")}
          />
        </div>
        <FormAlert message={formError} />
        <Button
          type="submit"
          variant="light-outline"
          className="h-10 self-start rounded-[12px] border-blue-500 px-6 text-blue-500 hover:bg-[#eff5f9]"
          disabled={change.pending}
        >
          {change.pending ? "Changing…" : "Change password"}
        </Button>
      </form>
    </Panel>
  )
}

/** Admin › Settings (Figma "Admin / Setting"). */
export function AdminSettingsPage() {
  const me = useAdminMe().data
  return (
    <div className="flex w-full max-w-[1440px] flex-col">
      <PageHeader title="Settings" breadcrumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Settings" }]} />
      <div className="px-4 md:px-9">
        {me && (
          <ContentFrame className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(300px,420px)_1fr]">
            <AdminCard me={me} />
            <div className="flex flex-col gap-4">
              <PersonalDetails me={me} />
              <PasswordForm me={me} />
            </div>
          </ContentFrame>
        )}
      </div>
    </div>
  )
}
