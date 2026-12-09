import { useState } from "react"
import { useNavigate } from "react-router"

import { SelectField } from "@/components/ui/select-field"
import { PhoneField, StepCard } from "../components/KycFields"
import { COUNTRIES, useKyc } from "../kyc"

const PHONE_PATTERN = /^[\d\s-]{7,14}$/

export function ProfileBasicsStep() {
  const navigate = useNavigate()
  const { data, update } = useKyc()
  const [error, setError] = useState<string>()

  function handleCountryChange(name: string) {
    const country = COUNTRIES.find((entry) => entry.name === name)
    update({
      country: name,
      dialCode: country?.dialCode ?? data.dialCode,
      region: name === "Nigeria" ? "nigeria" : "international",
    })
  }

  function handleSubmit() {
    if (!PHONE_PATTERN.test(data.phone.trim())) {
      setError("Enter a valid mobile phone number")
      return
    }
    setError(undefined)
    navigate("/kyc/identity")
  }

  return (
    <StepCard
      title="Profile Basics"
      description="Select your operating region and default currency for salary processing."
      submitLabel="Continue"
      onSubmit={handleSubmit}
    >
      <div className="flex w-full flex-col gap-4">
        <SelectField
          label="Country"
          value={data.country}
          options={COUNTRIES.map((country) => country.name)}
          onChange={(event) => handleCountryChange(event.target.value)}
        />
        <PhoneField
          label="Mobile Phone Number"
          dialCode={data.dialCode}
          dialCodes={COUNTRIES.map((country) => country.dialCode)}
          onDialCodeChange={(dialCode) => update({ dialCode })}
          value={data.phone}
          onChange={(event) => update({ phone: event.target.value })}
          placeholder="803 456 7890"
          autoComplete="tel-national"
          error={error}
        />
      </div>
    </StepCard>
  )
}
