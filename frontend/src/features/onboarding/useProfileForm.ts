import { useEffect, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { getExampleNumber, isValidPhoneNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js"
import examples from "libphonenumber-js/mobile/examples"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { isApiError } from "@/lib/api-client"

import { useCountries, useKycStatus, useProfile, useUpdateProfile } from "./hooks"
import type { ProfileOut } from "./kyc-types"

export const profileSchema = z
  .object({
    country_code: z.string().min(2, "Choose your country"),
    phone: z.string().trim().min(1, "Enter your mobile phone number"),
  })
  .superRefine((value, ctx) => {
    if (value.country_code && value.phone && !isValidPhoneNumber(value.phone, value.country_code as CountryCode)) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid mobile number for the selected country" })
    }
  })

export type ProfileValues = z.infer<typeof profileSchema>

/** The number as people type it in their country ("0803 456 7890"), from the stored E.164. */
export function nationalNumber(phoneE164: string | null | undefined) {
  if (!phoneE164) return ""
  return parsePhoneNumberFromString(phoneE164)?.formatNational() ?? phoneE164
}

/** A sample mobile number in the country's own format ("0803 456 7890"), for placeholders. */
export function exampleNumber(countryCode: string | undefined) {
  if (countryCode === "NG") return "0803 456 7890"
  if (!countryCode) return ""
  try {
    return getExampleNumber(countryCode as CountryCode, examples)?.formatNational() ?? ""
  } catch {
    return ""
  }
}

/** E.164 for the API; falls back to what was typed (the server validates again). */
export function toE164(phone: string, countryCode: string) {
  return parsePhoneNumberFromString(phone, countryCode as CountryCode)?.number ?? phone.trim()
}

function valuesFrom(profile: ProfileOut | undefined, fallbackCountry: string): ProfileValues {
  return {
    country_code: profile?.country_code ?? fallbackCountry,
    phone: nationalNumber(profile?.phone_e164),
  }
}

const FIELD_NAMES = ["country_code", "phone"] as const

/**
 * Country and phone (FR-03), shared by the KYC profile step and settings: prefilled from
 * GET /me/profile, validated with libphonenumber, saved with PUT /me/profile. The country is
 * read-only once verification has started (or the server says so with 409 PROFILE_COUNTRY_LOCKED).
 */
export function useProfileForm({ onSaved }: { onSaved?: (profile: ProfileOut) => void } = {}) {
  const profile = useProfile()
  const countries = useCountries()
  const kycStatus = useKycStatus()
  const update = useUpdateProfile()
  const [lockedByServer, setLockedByServer] = useState(false)

  const defaultCountry = countries.data?.[0]?.country_code ?? ""
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: valuesFrom(profile.data, defaultCountry),
  })

  // Prefill once the profile (and the country list, for the default) arrive, unless the user has typed.
  const loaded = Boolean(profile.data && countries.data)
  useEffect(() => {
    if (loaded && !form.formState.isDirty) form.reset(valuesFrom(profile.data, defaultCountry))
  }, [loaded, profile.data, defaultCountry, form])

  const verificationStarted = Boolean(kycStatus.data && kycStatus.data.overall_status !== "not_started")
  const countryLocked = lockedByServer || verificationStarted

  const country = useWatch({ control: form.control, name: "country_code" })
  const dialCode = countries.data?.find((entry) => entry.country_code === country)?.dial_code ?? ""

  const submit = form.handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync({
        country_code: values.country_code,
        phone: toE164(values.phone, values.country_code),
      })
      form.reset(valuesFrom(saved, defaultCountry))
      onSaved?.(saved)
    } catch (error) {
      if (!isApiError(error)) throw error
      if (error.code === "PROFILE_COUNTRY_LOCKED") {
        setLockedByServer(true)
        if (profile.data?.country_code) form.setValue("country_code", profile.data.country_code)
        form.setError("country_code", { message: error.message })
        return
      }
      let mapped = false
      for (const name of FIELD_NAMES) {
        const message = error.fields?.[name]
        if (message) {
          form.setError(name, { message })
          mapped = true
        }
      }
      if (!mapped) form.setError("root", { message: error.message })
    }
  })

  return {
    form,
    submit,
    countries,
    profile,
    country,
    dialCode,
    countryLocked,
    isLoading: profile.isPending || countries.isPending,
    loadError: profile.isError || countries.isError,
    retryLoad: () => Promise.all([profile.refetch(), countries.refetch()]),
    isSaving: update.isPending,
  }
}
