import { useEffect, useId, useMemo, useState, type ReactNode } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/text-field"
import { describeError } from "@/features/auth/errors"
import { isStepUpCancelled } from "@/features/auth/step-up/step-up"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { PhoneField } from "@/features/onboarding/components/KycFields"
import { useCountries, useKycStatus, useProfile } from "@/features/onboarding/hooks"
import { stepPath } from "@/features/onboarding/step-routes"
import { nationalNumber, toE164 } from "@/features/onboarding/useProfileForm"
import { isApiError } from "@/lib/api-client"
import { toast } from "@/lib/toast"

import { useUpdateProfileDetails } from "../hooks"
import { personalDetailsSchema, type PersonalDetailsValues } from "../schemas"
import type { ProfileOut, ProfilePatch } from "../types"
import { ChangeEmailDialog } from "./ChangeEmailDialog"
import { PendingEmailBanner } from "./PendingEmailBanner"
import { SettingsPanel, SettingsSection } from "./SettingsSection"

const NAME_LOCKED_FALLBACK = "Your name matches your verified ID, so it can't be changed here."
const COUNTRY_LOCKED_REASON = "Locked once identity verification has started."
const PHONE_STEP_UP_HINT = "Saving a new number asks for your password first."

const FIELDS = ["first_name", "last_name", "phone"] as const

function Row({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-col items-start gap-x-[21px] gap-y-4 sm:flex-row">{children}</div>
}

function valuesFrom(profile: ProfileOut): PersonalDetailsValues {
  return { first_name: profile.first_name, last_name: profile.last_name, phone: nationalNumber(profile.phone_e164) }
}

/** Only what changed. Names are sent only when the server lets them be edited. */
function changes(profile: ProfileOut, values: PersonalDetailsValues, nameEditable: boolean): ProfilePatch {
  const patch: ProfilePatch = {}
  if (nameEditable && values.first_name !== profile.first_name) patch.first_name = values.first_name
  if (nameEditable && values.last_name !== profile.last_name) patch.last_name = values.last_name
  const phone = profile.country_code ? toE164(values.phone, profile.country_code) : values.phone.trim()
  if (phone !== profile.phone_e164) patch.phone = phone
  return patch
}

/** /settings/profile: names, email (changed through its own flow), country and phone (FR-25). */
export function ProfileForm() {
  const profile = useProfile()
  if (profile.isPending || profile.isError) {
    return (
      <SettingsPanel>
        <SettingsSection title="Personal details">
          {profile.isPending ? (
            <SectionSkeleton label="Loading your profile" lines={4} className="p-0" />
          ) : (
            <SectionError what="your profile" onRetry={() => void profile.refetch()} className="p-0" />
          )}
        </SettingsSection>
      </SettingsPanel>
    )
  }
  return <PersonalDetailsForm profile={profile.data} />
}

function PersonalDetailsForm({ profile }: { profile: ProfileOut }) {
  const countries = useCountries()
  const kycStatus = useKycStatus()
  const update = useUpdateProfileDetails()
  const [nameLockedByServer, setNameLockedByServer] = useState(false)
  const [emailDialog, setEmailDialog] = useState<"closed" | "new" | "code">("closed")
  const nameNoteId = useId()
  const emailNoteId = useId()
  const countryNoteId = useId()

  const nameEditable = profile.name_editable === true && !nameLockedByServer
  const verificationStarted = Boolean(kycStatus.data && kycStatus.data.overall_status !== "not_started")
  const countryEditable = profile.country_editable ?? !verificationStarted
  const country = countries.data?.find((entry) => entry.country_code === profile.country_code)
  const countryName = profile.country_name ?? country?.name ?? profile.country_code ?? ""

  const schema = useMemo(() => personalDetailsSchema(profile.country_code), [profile.country_code])
  const form = useForm<PersonalDetailsValues>({ resolver: zodResolver(schema), defaultValues: valuesFrom(profile) })
  const { errors, isDirty } = form.formState

  // Keep the form in step with the server while nothing has been typed.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(valuesFrom(profile))
  }, [profile, form])

  const phone = useWatch({ control: form.control, name: "phone" })
  const phoneChanged = phone !== nationalNumber(profile.phone_e164)

  const submit = form.handleSubmit(async (values) => {
    const patch = changes(profile, values, nameEditable)
    if (Object.keys(patch).length === 0) {
      form.reset(valuesFrom(profile))
      return
    }
    try {
      const saved = await update.mutateAsync(patch)
      form.reset(valuesFrom(saved))
      toast({ message: "Profile updated." })
    } catch (error) {
      if (isStepUpCancelled(error)) return
      if (!isApiError(error)) throw error
      if (error.code === "PROFILE_NAME_LOCKED") {
        setNameLockedByServer(true)
        form.setValue("first_name", profile.first_name)
        form.setValue("last_name", profile.last_name)
        form.setError("root", { message: error.message || NAME_LOCKED_FALLBACK })
        return
      }
      let mapped = false
      for (const name of FIELDS) {
        const message = error.fields?.[name]
        if (message) {
          form.setError(name, { message })
          mapped = true
        }
      }
      if (!mapped) form.setError("root", { message: describeError(error) })
    }
  })

  const nameNote = nameEditable ? null : (profile.name_locked_reason ?? NAME_LOCKED_FALLBACK)

  return (
    <SettingsPanel>
      <form noValidate onSubmit={(event) => void submit(event)} aria-label="Personal details" className="flex flex-col">
        <SettingsSection title="Personal details" cardClassName="flex flex-col gap-4 pt-[13px] pb-[13px]">
          <div className="flex flex-col gap-1.5">
            <Row>
              <TextField
                label="First name"
                autoComplete="given-name"
                readOnly={!nameEditable}
                aria-describedby={nameNote ? nameNoteId : undefined}
                error={errors.first_name?.message}
                {...form.register("first_name")}
              />
              <TextField
                label="Last name"
                autoComplete="family-name"
                readOnly={!nameEditable}
                aria-describedby={nameNote ? nameNoteId : undefined}
                error={errors.last_name?.message}
                {...form.register("last_name")}
              />
            </Row>
            {nameNote && (
              <p id={nameNoteId} className="font-inter text-sm leading-5 text-ink-600">
                {nameNote}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-end gap-3">
              <TextField
                label="Email address"
                type="email"
                readOnly
                value={profile.email}
                containerClassName="flex-1"
                aria-describedby={emailNoteId}
              />
              <Button
                type="button"
                variant="light-outline"
                className="h-[60px] rounded-[12px] px-5"
                aria-label="Change email address"
                onClick={() => setEmailDialog("new")}
              >
                Change
              </Button>
            </div>
            <p id={emailNoteId} className="font-inter text-sm leading-5 text-ink-600">
              You sign in with this address. Changing it needs your password and a code sent to the new address.
            </p>
            {profile.pending_email_change && (
              <PendingEmailBanner change={profile.pending_email_change} onEnterCode={() => setEmailDialog("code")} />
            )}
          </div>

          <Row>
            <div className="flex w-full min-w-0 flex-col gap-1.5">
              <TextField label="Country" readOnly value={countryName} aria-describedby={countryNoteId} />
              <p id={countryNoteId} className="font-inter text-sm leading-5 text-ink-600">
                {countryEditable ? (
                  <>
                    You can change it in{" "}
                    <Link to={stepPath("profile")} className="font-medium text-blue-500 underline">
                      your profile step
                    </Link>{" "}
                    until identity verification starts.
                  </>
                ) : (
                  COUNTRY_LOCKED_REASON
                )}
              </p>
            </div>
            <PhoneField
              label="Phone number"
              dialCode={country?.dial_code ?? ""}
              placeholder="0803 456 7890"
              autoComplete="tel-national"
              error={errors.phone?.message}
              hint={phoneChanged ? PHONE_STEP_UP_HINT : undefined}
              {...form.register("phone")}
            />
          </Row>
          {errors.root?.message && (
            <p role="alert" className="font-inter text-sm leading-5 text-destructive">
              {errors.root.message}
            </p>
          )}
        </SettingsSection>
        {isDirty && (
          <div className="flex flex-wrap items-center justify-end gap-3 px-1 pt-4">
            <Button
              type="button"
              variant="light-outline"
              className="h-10 rounded-[12px] px-4"
              onClick={() => form.reset(valuesFrom(profile))}
            >
              Discard
            </Button>
            <Button type="submit" variant="brand" className="h-10 rounded-[12px] px-4" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        )}
      </form>
      {emailDialog !== "closed" && (
        <ChangeEmailDialog
          currentEmail={profile.email}
          pendingEmailMasked={emailDialog === "code" ? profile.pending_email_change?.new_email_masked : null}
          onClose={() => setEmailDialog("closed")}
        />
      )}
    </SettingsPanel>
  )
}
