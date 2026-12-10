import { useState, type FormEvent, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { PhoneField } from "@/features/onboarding/components/KycFields"
import { useProfileForm } from "@/features/onboarding/useProfileForm"
import { formatAmountInput, ordinal, parseAmountInput } from "@/lib/format"
import { updateProfile, useProfile } from "@/lib/profile"
import { fromDraft, toDraft, validateProfile, type ProfileDraft, type ProfileErrors } from "../profile-form"
import { SettingsSection } from "./SettingsSection"

const PAYDAYS = Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: ordinal(index + 1) }))

function Row({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-col items-start gap-x-[21px] gap-y-4 sm:flex-row">{children}</div>
}

function FormActions({
  dirty,
  status,
  saving,
  onDiscard,
}: {
  dirty: boolean
  status?: string
  saving?: boolean
  onDiscard: () => void
}) {
  if (!dirty && !status) return null
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 px-1 pt-4">
      <p role="status" className="mr-auto text-sm leading-5 text-[#0f9523]">
        {status}
      </p>
      {dirty && (
        <>
          <Button type="button" variant="light-outline" className="h-10 rounded-[12px] px-4" onClick={onDiscard}>
            Discard
          </Button>
          <Button type="submit" variant="brand" className="h-10 rounded-[12px] px-4" disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </>
      )}
    </div>
  )
}

/**
 * Name and email (read-only: set at sign-up), country and phone (FR-03, saved with PUT /me/profile).
 * The country locks once identity verification has started.
 */
function PersonalDetailsForm() {
  const [status, setStatus] = useState<string>()
  const { form, submit, countries, profile, country, dialCode, countryLocked, isLoading, loadError, retryLoad, isSaving } =
    useProfileForm({ onSaved: () => setStatus("Changes saved") })
  const { errors, isDirty } = form.formState
  const details = profile.data

  const countryField = countryLocked
    ? { value: country, onChange: () => undefined }
    : form.register("country_code", { onChange: () => setStatus(undefined) })

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      aria-label="Personal details"
      aria-busy={isLoading || undefined}
      className="flex flex-col"
    >
      <SettingsSection title="Personal details" cardClassName="flex flex-col gap-3 pt-[13px] pb-[13px]">
        {loadError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-ink-700">
            We couldn&apos;t load your profile.
            <Button type="button" variant="light-outline" size="sm" onClick={() => void retryLoad()}>
              Try again
            </Button>
          </div>
        )}
        <Row>
          <TextField label="First name" readOnly value={details?.first_name ?? ""} autoComplete="given-name" />
          <TextField label="Last name" readOnly value={details?.last_name ?? ""} autoComplete="family-name" />
        </Row>
        <TextField label="Email address" type="email" readOnly value={details?.email ?? ""} autoComplete="email" />
        <Row>
          <div className="flex w-full min-w-0 flex-col gap-1.5">
            <SelectField
              label="Country"
              placeholder={isLoading ? "Loading countries…" : "Choose your country"}
              options={(countries.data ?? []).map((country) => ({ value: country.country_code, label: country.name }))}
              disabled={countryLocked || isLoading}
              error={errors.country_code?.message}
              {...countryField}
            />
            {countryLocked && (
              <p className="text-sm leading-5 text-ink-600">Locked once identity verification has started.</p>
            )}
          </div>
          <PhoneField
            label="Phone Number"
            dialCode={dialCode}
            placeholder="0803 456 7890"
            autoComplete="tel-national"
            error={errors.phone?.message}
            {...form.register("phone", { onChange: () => setStatus(undefined) })}
          />
        </Row>
        {errors.root?.message && (
          <p role="alert" className="text-sm leading-5 text-destructive">
            {errors.root.message}
          </p>
        )}
      </SettingsSection>
      <FormActions
        dirty={isDirty}
        status={status}
        saving={isSaving}
        onDiscard={() => {
          form.reset()
          setStatus(undefined)
        }}
      />
    </form>
  )
}

/** Salary income source. Kept on this device until the salary API exists. */
function SalarySourceForm() {
  const profile = useProfile()
  const saved = toDraft(profile)
  const [draft, setDraft] = useState<ProfileDraft>(saved)
  const [errors, setErrors] = useState<ProfileErrors>({})
  const [status, setStatus] = useState<string>()
  const dirty = (Object.keys(saved) as (keyof ProfileDraft)[]).some((key) => saved[key] !== draft[key])

  function change(patch: Partial<ProfileDraft>) {
    setDraft((current) => ({ ...current, ...patch }))
    setStatus(undefined)
    setErrors((current) => {
      const next = { ...current }
      for (const key of Object.keys(patch)) delete next[key as keyof ProfileDraft]
      return next
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validateProfile(draft)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    updateProfile(fromDraft(draft))
    setStatus("Changes saved")
  }

  return (
    <form noValidate onSubmit={handleSubmit} aria-label="Salary income source" className="flex flex-col">
      <SettingsSection title="Salary Income Source" cardClassName="flex flex-col gap-3 pt-[13px] pb-[13px]">
        <TextField
          label="Employer"
          autoComplete="organization"
          value={draft.employer}
          onChange={(event) => change({ employer: event.target.value })}
          error={errors.employer}
        />
        <Row>
          <TextField
            label="Monthly Salary Amount"
            inputMode="numeric"
            placeholder="₦850,000"
            value={formatAmountInput(draft.monthlySalary)}
            onChange={(event) => change({ monthlySalary: parseAmountInput(event.target.value) })}
            error={errors.monthlySalary}
            leadingSelect={{ label: "Currency", value: "NGN", options: ["NGN"], onChange: () => undefined }}
          />
          <SelectField
            label="Expected Payday Day of Month"
            options={PAYDAYS}
            value={draft.payday}
            onChange={(event) => change({ payday: event.target.value })}
          />
        </Row>
      </SettingsSection>
      <FormActions
        dirty={dirty}
        status={status}
        onDiscard={() => {
          setDraft(saved)
          setErrors({})
        }}
      />
    </form>
  )
}

/** Personal details (server) and salary income source (local placeholder), each saved on its own. */
export function ProfileForm() {
  return (
    <>
      <PersonalDetailsForm />
      <SalarySourceForm />
    </>
  )
}
