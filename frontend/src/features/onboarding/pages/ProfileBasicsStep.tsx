import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/select-field"
import { PhoneField, StepCard } from "../components/KycFields"
import { onboardingKey } from "../hooks"
import { stepPath } from "../step-routes"
import type { Onboarding } from "../types"
import { exampleNumber, useProfileForm } from "../useProfileForm"

/** FR-03: country (any offered, each with its dial code) and mobile number, saved to the server, then on to the server's next step. */
export function ProfileBasicsStep() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { form, submit, countries, country, dialCode, countryLocked, isLoading, loadError, retryLoad, isSaving } = useProfileForm({
    onSaved: () => {
      // useUpdateProfile has refreshed onboarding by now; follow the server's next step.
      const next = queryClient.getQueryData<Onboarding>(onboardingKey)?.next_step
      navigate(next ? stepPath(next) : "/kyc/identity")
    },
  })
  const { errors } = form.formState
  const dialOptions = (countries.data ?? []).map((entry) => ({
    value: entry.country_code,
    name: entry.name,
    dialCode: entry.dial_code,
  }))
  // A local example number for the chosen country, as the design shows for Nigeria.
  const placeholder = exampleNumber(country)

  if (loadError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6 font-inter">
        <p className="text-sm text-ink-700">We couldn&apos;t load your profile. Please try again.</p>
        <Button type="button" variant="brand" onClick={() => void retryLoad()}>
          Try again
        </Button>
      </div>
    )
  }

  // A disabled field registered with the form would submit as undefined, so a locked country is shown
  // read-only and keeps its value in form state.
  const countryField = countryLocked
    ? { value: country, onChange: () => undefined }
    : form.register("country_code")

  return (
    <StepCard
      title="Profile Basics"
      description="Select your operating region and add your mobile number for salary processing."
      submitLabel={isSaving ? "Saving…" : "Continue"}
      submitDisabled={isLoading || isSaving}
      onSubmit={() => void submit()}
      footer={
        errors.root?.message && (
          <p role="alert" className="text-sm leading-5 text-destructive">
            {errors.root.message}
          </p>
        )
      }
    >
      <div className="flex w-full flex-col gap-4" aria-busy={isLoading || undefined}>
        <div className="flex flex-col gap-1.5">
          <SelectField
            label="Country"
            placeholder={isLoading ? "Loading countries…" : "Choose your country"}
            options={(countries.data ?? []).map((country) => ({ value: country.country_code, label: country.name }))}
            disabled={countryLocked || isLoading}
            error={errors.country_code?.message}
            {...countryField}
          />
          {countryLocked && (
            <p className="text-sm leading-5 text-ink-600">
              Your country can&apos;t be changed after identity verification has started.
            </p>
          )}
        </div>
        <PhoneField
          label="Mobile Phone Number"
          dialCode={dialCode}
          dialOptions={dialOptions}
          dialValue={country}
          dialDisabled={countryLocked || isLoading}
          onDialChange={(code) =>
            form.setValue("country_code", code, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })
          }
          placeholder={placeholder}
          autoComplete="tel-national"
          error={errors.phone?.message}
          {...form.register("phone")}
        />
      </div>
    </StepCard>
  )
}
