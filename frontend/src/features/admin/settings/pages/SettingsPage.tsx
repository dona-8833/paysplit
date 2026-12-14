import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { useForm, useWatch } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { FormAlert } from "@/features/auth/components/FormAlert"
import { PhoneField } from "@/features/onboarding/components/KycFields"
import { nationalNumber, toE164 } from "@/features/onboarding/useProfileForm"
import { SettingsPanel, SettingsSection } from "@/features/settings/components/SettingsSection"
import { isApiError } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"

import { changeAdminPassword, updateAdminMe } from "../api"
import { checkPasswordPair, serverFields } from "../../auth/errors"
import { DemoAccountSection } from "../components/DemoAccountSection"
import { useAdminActivity, useAdminMe } from "../hooks"
import type { AdminMe } from "../../auth/schemas"
import { LoadMore, MutedTag, QueryBoundary } from "../../components/AdminUi"
import { RequirePermission } from "../../components/IfPermitted"
import { signOutAdmin, startAdminSession } from "../../lib/admin-session"
import { ADMIN_TIME_ZONE, watDateTime } from "../../lib/format"
import { adminKeys } from "../../lib/keys"
import { isAdminStepUpCancelled, useAdminStepUp } from "../../lib/step-up"
import { Frame, UsersHeader } from "../../users/components/ManageUi"
import { profileSchema, type ProfileValues } from "../schemas"

export function SettingsPage() {
  return (
    <RequirePermission permission="self_manage">
      <Settings />
    </RequirePermission>
  )
}

/** "2025-01-15": a day in Lagos, as the design writes the created date. */
const isoDay = (value: string) => new Intl.DateTimeFormat("en-CA", { timeZone: ADMIN_TIME_ZONE }).format(new Date(value))

/** "24.04.2024": the design's password date. */
function dottedDay(value: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: ADMIN_TIME_ZONE }).formatToParts(new Date(value))
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? ""
  return `${part("day")}.${part("month")}.${part("year")}`
}

/** /admin/settings (FR-33, Figma admin "Setting"): who you are on the left, your details and password on the right. */
function Settings() {
  const me = useAdminMe().data!
  return (
    <div className="flex w-full flex-col">
      <UsersHeader title="Setting" metaTitle="Settings" crumbs={[{ label: "Dashboard", to: "/admin" }, { label: "Setting" }]} />
      <Frame className="sm:p-[25px]">
        {/* Phones: card, forms, then activity. Wide screens: activity sits under the card, beside the forms. */}
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[420px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-[26px]">
          <AdminCard me={me} />
          <SettingsPanel className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <PersonalDetails me={me} />
            <Security me={me} />
            {me.permissions.includes("demo_manage") && <DemoAccountSection />}
          </SettingsPanel>
          <ActivityPanel />
        </div>
      </Frame>
    </div>
  )
}

/** Initials, name and role, the sign-in email and when the account was made, and signing out. */
function AdminCard({ me }: { me: AdminMe }) {
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)
  const name = `${me.first_name} ${me.last_name}`.trim()
  const initials = `${me.first_name[0] ?? ""}${me.last_name[0] ?? ""}`.toUpperCase()
  return (
    <section aria-label="Your account" className="rounded-[24px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-5 pb-[22px] sm:px-[26px] sm:pt-7">
      <div className="flex flex-col items-start gap-4 min-[420px]:flex-row min-[420px]:items-center min-[420px]:gap-5">
        <span
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-[#dfe9f3] text-xl font-semibold text-[#4a5a6a] ring-4 ring-[#fff] sm:size-[100px] sm:text-[30px]"
        >
          {initials}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-[22px] leading-7 break-words text-[#000] sm:text-[34px] sm:leading-[42px]">{name}</h2>
          <p className="text-sm leading-5 text-[#888] sm:text-base">{me.role_label}</p>
        </div>
      </div>

      <hr className="mt-6 border-t border-[rgb(51_167_245/10%)]" />

      <dl className="mt-[18px] flex flex-col gap-[18px] text-base leading-5">
        <Row label="Account ID:">
          <span className="break-all">{me.email}</span>
        </Row>
        {me.created_at && <Row label="Created:">{isoDay(me.created_at)}</Row>}
      </dl>

      <button
        type="button"
        disabled={signingOut}
        onClick={() => {
          setSigningOut(true)
          void signOutAdmin(queryClient, "signed_out")
        }}
        className="mt-7 flex h-[60px] w-full items-center justify-center rounded-[12px] border-2 border-blue-500 text-base leading-6 text-blue-500 transition-colors outline-none hover:bg-[#eaf6ff] focus-visible:ring-3 focus-visible:ring-blue-500/30 disabled:opacity-60 sm:text-lg"
      >
        {signingOut ? "Signing out…" : "Sign Out"}
      </button>
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <dt className="shrink-0 text-sm leading-5 text-[#888] sm:text-base">{label}</dt>
      <dd className="ml-auto max-w-full min-w-0 text-right text-[#000] sm:text-lg">{children}</dd>
    </div>
  )
}

const valuesFrom = (me: AdminMe): ProfileValues => ({ first_name: me.first_name, last_name: me.last_name, phone: nationalNumber(me.phone_e164) })

/** First and last name and phone; the email is how the admin signs in and isn't changed here. */
function PersonalDetails({ me }: { me: AdminMe }) {
  const queryClient = useQueryClient()
  const stepUp = useAdminStepUp()
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({})
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: valuesFrom(me) })
  const { errors, isSubmitting, isDirty } = form.formState
  const phone = useWatch({ control: form.control, name: "phone" })
  const phoneChanged = phone !== nationalNumber(me.phone_e164)

  // Keep the form in step with the server while nothing has been typed.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(valuesFrom(me))
  }, [me, form])

  const onSubmit = form.handleSubmit(async (values) => {
    setStatus({})
    const body: { first_name?: string; last_name?: string; phone?: string } = {}
    if (values.first_name.trim() !== me.first_name) body.first_name = values.first_name.trim()
    if (values.last_name.trim() !== me.last_name) body.last_name = values.last_name.trim()
    const e164 = values.phone.trim() ? toE164(values.phone, "NG") : ""
    if (e164 && e164 !== me.phone_e164) body.phone = e164
    if (!Object.keys(body).length) {
      form.reset(valuesFrom(me))
      return
    }
    try {
      const updated = await stepUp.run((token) => updateAdminMe(body, token))
      queryClient.setQueryData(adminKeys.me, updated)
      form.reset(valuesFrom(updated))
      setStatus({ ok: "Saved." })
    } catch (error) {
      if (isAdminStepUpCancelled(error)) return
      const fields = serverFields(error)
      if (fields) Object.entries(fields).forEach(([name, message]) => form.setError(name as keyof ProfileValues, { message }))
      else setStatus({ error: errorMessage(error) })
    }
  })

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} aria-label="Personal details" aria-busy={isSubmitting} className="flex flex-col">
      <SettingsSection title="Personal details" cardClassName="flex flex-col gap-4 pt-[13px] pb-[15px] sm:px-[18px]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 sm:gap-x-[21px]">
          <TextField label="First name" autoComplete="given-name" error={errors.first_name?.message} {...form.register("first_name")} />
          <TextField label="Last name" autoComplete="family-name" error={errors.last_name?.message} {...form.register("last_name")} />
          <TextField label="Email address" type="email" readOnly value={me.email} title="You sign in with this email. Ask another admin to change it." />
          <PhoneField
            label="Phone Number"
            dialCode="+234"
            placeholder="803 456 7890"
            autoComplete="tel-national"
            error={errors.phone?.message}
            hint={phoneChanged ? "Saving a new number asks for your password first." : undefined}
            {...form.register("phone")}
          />
        </div>
        <FormAlert message={status.error ?? null} />
        {status.ok && !isDirty && (
          <p role="status" className="text-sm text-[#3f7a4c]">
            {status.ok}
          </p>
        )}
      </SettingsSection>
      {isDirty && (
        <div className="flex flex-wrap items-center justify-end gap-3 px-1 pt-4">
          <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" onClick={() => form.reset(valuesFrom(me))}>
            Discard
          </Button>
          <Button type="submit" variant="brand" className="h-10 rounded-[12px] px-4" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : "Save changes"}
          </Button>
        </div>
      )}
    </form>
  )
}

/** Password: when it last changed, and changing it in place (Figma Security). */
function Security({ me }: { me: AdminMe }) {
  const queryClient = useQueryClient()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const passwords = { new_password: next, confirm_password: confirm }
    const fieldErrors: Record<string, string | undefined> = { ...checkPasswordPair(passwords) }
    if (!current) fieldErrors.current_password = "Enter your current password"
    if (Object.values(fieldErrors).some(Boolean)) {
      setErrors(fieldErrors)
      return
    }
    setBusy(true)
    setErrors({})
    setDone(false)
    try {
      const session = await changeAdminPassword({ current_password: current, ...passwords })
      startAdminSession(queryClient, session)
      setCurrent("")
      setNext("")
      setConfirm("")
      setDone(true)
    } catch (error) {
      const fields = serverFields(error)
      if (fields) setErrors(fields)
      else if (isApiError(error) && (error.code === "INVALID_CREDENTIALS" || error.code === "INVALID_PASSWORD")) {
        setCurrent("")
        setErrors({ current_password: "That password isn't right. Try again." })
      } else setErrors({ form: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} aria-label="Change password" aria-busy={busy} className="flex flex-col">
      <SettingsSection title="Security" cardClassName="flex flex-col gap-4 pt-[18px] pb-[18px] font-inter sm:px-[18px]">
        <div className="flex flex-col gap-1">
          <p className="text-base leading-6 text-[#000]">Password</p>
          <p className="text-sm leading-5 text-[#727272]">
            {me.password_changed_at ? `Last updated ${dottedDay(me.password_changed_at)}` : "Changing it signs you out everywhere else."}
          </p>
        </div>
        <TextField
          label="Current Password"
          revealable
          autoComplete="current-password"
          placeholder="Enter current password"
          value={current}
          error={errors.current_password}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 sm:gap-x-[21px]">
          <TextField
            label="New Password"
            revealable
            autoComplete="new-password"
            placeholder="Enter new password"
            value={next}
            error={errors.new_password}
            onChange={(event) => setNext(event.target.value)}
          />
          <TextField
            label="Confirm New Password"
            revealable
            autoComplete="new-password"
            placeholder="Re-enter new password"
            value={confirm}
            error={errors.confirm_password}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </div>
        <FormAlert message={errors.form ?? null} />
        {done && (
          <p role="status" className="text-sm text-[#3f7a4c]">
            Password changed. You&apos;ve been signed out everywhere else.
          </p>
        )}
        <Button type="submit" variant="light-outline" className="h-10 self-start rounded-[12px] border-blue-500 px-6 text-blue-500" disabled={busy}>
          {busy ? "Changing…" : "Change password"}
        </Button>
      </SettingsSection>
    </form>
  )
}

/** Recent sign-ins and changes on this admin account (FR-33); kept under the card, where the design leaves room. */
function ActivityPanel() {
  const activity = useAdminActivity()
  const items = activity.data?.pages.flatMap((page) => page.items) ?? []
  return (
    <SettingsPanel>
      <SettingsSection title="Recent activity" cardClassName="font-inter">
        <QueryBoundary query={activity} what="your recent activity">
          {() =>
            items.length === 0 ? (
              <p className="text-sm text-[#555653]">No activity yet.</p>
            ) : (
              <>
                <ul className="flex flex-col divide-y divide-[#eef0f2] text-sm">
                  {items.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0">
                      <span className="flex min-w-0 flex-col">
                        <span className="flex items-center gap-2">
                          {item.label}
                          {item.outcome === "denied" && <MutedTag>Blocked</MutedTag>}
                          {item.outcome === "failed" && <MutedTag>Failed</MutedTag>}
                        </span>
                        <span className="text-xs text-[#555653]">{[item.device, item.ip_masked].filter(Boolean).join(" · ") || "Unknown device"}</span>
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
      </SettingsSection>
    </SettingsPanel>
  )
}
