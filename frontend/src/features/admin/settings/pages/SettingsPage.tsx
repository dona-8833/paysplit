import { useState, type FormEvent } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { useForm, useWatch } from "react-hook-form"

import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import { Modal, ModalHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { PhoneField } from "@/features/onboarding/components/KycFields"
import { nationalNumber, toE164 } from "@/features/onboarding/useProfileForm"
import { isApiError } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"

import { changeAdminPassword, createRecoveryCodes, updateAdminMe } from "../api"
import { checkPasswordPair, serverFields } from "../../auth/errors"
import { useAdminActivity, useAdminMe } from "../hooks"
import type { AdminMe } from "../../auth/schemas"
import { AdminPageHeader, LoadMore, MutedTag, Panel, QueryBoundary } from "../../components/AdminUi"
import { CodeField } from "../../components/CodeField"
import { RequirePermission } from "../../components/IfPermitted"
import { PasswordFields, type PasswordPair } from "../../components/PasswordFields"
import { RecoveryCodes } from "../../components/RecoveryCodes"
import { startAdminSession } from "../../lib/admin-session"
import { codePayload, emptyCode, type CodeValue } from "../../lib/code"
import { watDate, watDateTime } from "../../lib/format"
import { adminKeys } from "../../lib/keys"
import { isAdminStepUpCancelled, useAdminStepUp } from "../../lib/step-up"
import { profileSchema, type ProfileValues } from "../schemas"

export function SettingsPage() {
  return (
    <RequirePermission permission="self_manage">
      <Settings />
    </RequirePermission>
  )
}

/** /admin/settings (FR-33): profile, password, two-step sign-in and recent activity. */
function Settings() {
  const me = useAdminMe().data!
  return (
    <div className="flex w-full max-w-[880px] flex-col gap-5">
      <AdminPageHeader title="Settings" description={`${me.email} · ${me.role_label}`} />
      <ProfileSection me={me} />
      <PasswordSection />
      <TwoStepSection me={me} />
      <ActivitySection />
    </div>
  )
}

function ProfileSection({ me }: { me: AdminMe }) {
  const queryClient = useQueryClient()
  const stepUp = useAdminStepUp()
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({})
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { first_name: me.first_name, last_name: me.last_name, phone: nationalNumber(me.phone_e164) },
  })
  const { errors, isSubmitting } = form.formState
  const phone = useWatch({ control: form.control, name: "phone" })
  const phoneChanged = phone !== nationalNumber(me.phone_e164)

  const onSubmit = form.handleSubmit(async (values) => {
    setStatus({})
    const body: { first_name?: string; last_name?: string; phone?: string } = {}
    if (values.first_name.trim() !== me.first_name) body.first_name = values.first_name.trim()
    if (values.last_name.trim() !== me.last_name) body.last_name = values.last_name.trim()
    const e164 = values.phone.trim() ? toE164(values.phone, "NG") : ""
    if (e164 && e164 !== me.phone_e164) body.phone = e164
    if (!Object.keys(body).length) {
      setStatus({ ok: "Nothing to save." })
      return
    }
    try {
      const updated = await stepUp.run((token) => updateAdminMe(body, token))
      queryClient.setQueryData(adminKeys.me, updated)
      form.reset({ first_name: updated.first_name, last_name: updated.last_name, phone: nationalNumber(updated.phone_e164) })
      setStatus({ ok: "Saved." })
    } catch (error) {
      if (isAdminStepUpCancelled(error)) return
      const fields = serverFields(error)
      if (fields) Object.entries(fields).forEach(([name, message]) => form.setError(name as keyof ProfileValues, { message }))
      else setStatus({ error: errorMessage(error) })
    }
  })

  return (
    <Panel id="profile-settings" title="Profile">
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4" aria-busy={isSubmitting}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="First name" autoComplete="given-name" error={errors.first_name?.message} {...form.register("first_name")} />
          <TextField label="Last name" autoComplete="family-name" error={errors.last_name?.message} {...form.register("last_name")} />
        </div>
        <PhoneField
          label="Phone number"
          dialCode="+234"
          autoComplete="tel-national"
          error={errors.phone?.message}
          hint={phoneChanged ? "Changing your phone asks for your password and an authenticator code." : undefined}
          {...form.register("phone")}
        />
        <FormAlert message={status.error ?? null} />
        {status.ok && (
          <p role="status" className="text-sm text-[#3f7a4c]">
            {status.ok}
          </p>
        )}
        <Button type="submit" variant="brand" className="h-11 self-start rounded-[12px] px-5" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save"}
        </Button>
      </form>
    </Panel>
  )
}

function PasswordSection() {
  const queryClient = useQueryClient()
  const [current, setCurrent] = useState("")
  const [passwords, setPasswords] = useState<PasswordPair>({ new_password: "", confirm_password: "" })
  const [code, setCode] = useState<CodeValue>(emptyCode)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const fieldErrors: Record<string, string | undefined> = { ...checkPasswordPair(passwords) }
    if (!current) fieldErrors.current_password = "Enter your current password"
    const secret = codePayload(code)
    if (!secret || !("code" in secret)) fieldErrors.code = "Enter the 6-digit code from your authenticator app"
    if (Object.values(fieldErrors).some(Boolean)) {
      setErrors(fieldErrors)
      return
    }
    setBusy(true)
    setErrors({})
    setDone(false)
    try {
      const session = await changeAdminPassword({ current_password: current, ...passwords, code: (secret as { code: string }).code })
      startAdminSession(queryClient, session)
      setCurrent("")
      setPasswords({ new_password: "", confirm_password: "" })
      setDone(true)
    } catch (error) {
      const fields = serverFields(error)
      if (fields) setErrors(fields)
      else if (isApiError(error) && (error.code === "INVALID_CREDENTIALS" || error.code === "INVALID_PASSWORD")) {
        setCurrent("")
        setErrors({ current_password: "That password isn't right. Try again." })
      } else if (isApiError(error) && error.code === "INVALID_CODE") setErrors({ code: "That code didn't work. Try again." })
      else setErrors({ form: errorMessage(error) })
    } finally {
      setBusy(false)
      setCode(emptyCode())
    }
  }

  return (
    <Panel id="password-settings" title="Password">
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" aria-busy={busy}>
        <TextField
          label="Current password"
          revealable
          autoComplete="current-password"
          value={current}
          error={errors.current_password}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <PasswordFields value={passwords} onChange={setPasswords} errors={errors} />
        <CodeField value={code} onChange={setCode} error={errors.code} />
        <FormAlert message={errors.form ?? null} />
        {done && (
          <p role="status" className="text-sm text-[#3f7a4c]">
            Password changed. You&apos;ve been signed out everywhere else.
          </p>
        )}
        <Button type="submit" variant="brand" className="h-11 self-start rounded-[12px] px-5" disabled={busy}>
          {busy ? "Changing…" : "Change password"}
        </Button>
      </form>
    </Panel>
  )
}

function TwoStepSection({ me }: { me: AdminMe }) {
  const queryClient = useQueryClient()
  const stepUp = useAdminStepUp()
  const [codes, setCodes] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function create() {
    setError(null)
    setBusy(true)
    try {
      // The codes stay in this component's state only, never the query cache.
      const result = await stepUp.run((token) => createRecoveryCodes(token))
      setCodes(result.recovery_codes)
    } catch (caught) {
      if (!isAdminStepUpCancelled(caught)) setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div id="two-step">
      <Panel id="two-step-settings" title="Two-step sign-in">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {me.mfa_enabled ? <StatusBadge tone="success" label="On" /> : <StatusBadge tone="pending" label="Off" />}
          {me.mfa_enabled && me.mfa_enabled_at && <span>On since {watDate(me.mfa_enabled_at)}</span>}
        </p>
        <p className="text-sm text-[#555653]">
          Recovery codes left: <span className="font-medium text-[#171918]">{me.recovery_codes_remaining}</span>
        </p>
        <FormAlert message={error} />
        <Button type="button" variant="light-outline" className="h-10 self-start rounded-[12px] px-4" disabled={busy} onClick={() => void create()}>
          {busy ? "Creating…" : "Create new recovery codes"}
        </Button>
      </Panel>
      {codes && (
        <Modal
          width={520}
          onClose={() => {
            setCodes(null)
            void queryClient.invalidateQueries({ queryKey: adminKeys.me })
          }}
        >
          <ModalHeader showIcon={false} title="Your new recovery codes" description="Your old codes no longer work." />
          <div className="w-full px-6 pb-6">
            <RecoveryCodes
              codes={codes}
              doneLabel="Done"
              onDone={() => {
                setCodes(null)
                void queryClient.invalidateQueries({ queryKey: adminKeys.me })
              }}
            />
          </div>
        </Modal>
      )}
    </div>
  )
}

function ActivitySection() {
  const activity = useAdminActivity()
  const items = activity.data?.pages.flatMap((page) => page.items) ?? []
  return (
    <Panel id="activity-settings" title="Your recent activity">
      <QueryBoundary query={activity} what="your recent activity">
        {() =>
          items.length === 0 ? (
            <p className="text-sm text-[#555653]">No activity yet.</p>
          ) : (
            <>
              <ul className="flex flex-col divide-y divide-[#eef0f2] text-sm">
                {items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                    <span className="flex flex-col">
                      <span className="flex items-center gap-2">
                        {item.label}
                        {item.outcome === "denied" && <MutedTag>Blocked</MutedTag>}
                        {item.outcome === "failed" && <MutedTag>Failed</MutedTag>}
                      </span>
                      <span className="text-xs text-[#555653]">
                        {[item.device, item.ip_masked].filter(Boolean).join(" · ") || "Unknown device"}
                      </span>
                    </span>
                    <time dateTime={item.at} className="text-xs whitespace-nowrap text-[#555653]">
                      {watDateTime(item.at)}
                    </time>
                  </li>
                ))}
              </ul>
              <LoadMore hasNext={Boolean(activity.hasNextPage)} loading={activity.isFetchingNextPage} onClick={() => void activity.fetchNextPage()} />
            </>
          )
        }
      </QueryBoundary>
    </Panel>
  )
}
