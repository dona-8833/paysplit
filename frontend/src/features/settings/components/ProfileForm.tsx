import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { formatAmountInput, ordinal, parseAmountInput } from "@/lib/format"
import { COUNTRY_CODES, updateProfile, useProfile } from "@/lib/profile"
import { formatPhone, fromDraft, toDraft, validateProfile, type ProfileDraft, type ProfileErrors } from "../profile-form"
import { SettingsSection } from "./SettingsSection"

const PAYDAYS = Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: ordinal(index + 1) }))

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex w-full flex-col items-start gap-x-[21px] gap-y-4 sm:flex-row">{children}</div>
}

/** Personal details and salary income source, saved together. */
export function ProfileForm() {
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
    <form noValidate onSubmit={handleSubmit} aria-label="Profile details" className="flex flex-col">
      <SettingsSection title="Personal details" cardClassName="flex flex-col gap-3 pt-[13px] pb-[13px]">
        <Row>
          <TextField
            label="First name"
            autoComplete="given-name"
            value={draft.firstName}
            onChange={(event) => change({ firstName: event.target.value })}
            error={errors.firstName}
          />
          <TextField
            label="Last name"
            autoComplete="family-name"
            value={draft.lastName}
            onChange={(event) => change({ lastName: event.target.value })}
            error={errors.lastName}
          />
        </Row>
        <Row>
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            value={draft.email}
            onChange={(event) => change({ email: event.target.value })}
            error={errors.email}
          />
          <TextField
            label="Phone Number"
            type="tel"
            autoComplete="tel-national"
            inputMode="numeric"
            placeholder="803 567 4567"
            value={formatPhone(draft.phone)}
            onChange={(event) => change({ phone: event.target.value.replace(/\D/g, "").slice(0, 11) })}
            error={errors.phone}
            leadingSelect={{
              label: "Country code",
              value: draft.countryCode,
              options: COUNTRY_CODES,
              onChange: (countryCode) => change({ countryCode }),
            }}
          />
        </Row>
      </SettingsSection>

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

      {(dirty || status) && (
        <div className="flex flex-wrap items-center justify-end gap-3 px-1 pt-4">
          <p role="status" className="mr-auto text-sm leading-5 text-[#0f9523]">
            {status}
          </p>
          {dirty && (
            <>
              <Button
                type="button"
                variant="light-outline"
                className="h-10 rounded-[12px] px-4"
                onClick={() => {
                  setDraft(saved)
                  setErrors({})
                }}
              >
                Discard
              </Button>
              <Button type="submit" variant="brand" className="h-10 rounded-[12px] px-4">
                Save changes
              </Button>
            </>
          )}
        </div>
      )}
    </form>
  )
}
