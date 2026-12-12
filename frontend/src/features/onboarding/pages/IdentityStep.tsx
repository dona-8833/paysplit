import { useId, useState } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { ChoiceCards } from "@/components/ui/choice-cards"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { TextField } from "@/components/ui/text-field"
import { StepCard } from "../components/KycFields"
import { KycStatusView } from "../components/KycStatusCard"
import { useKycConfig, useKycStatus } from "../hooks"
import { forgetIdNumber, holdIdNumber } from "../id-number-store"
import { methodCopy } from "../kyc-methods"
import { hasOpenSession, livenessPath } from "../kyc-status"
import type { KycMethod, KycRegion } from "../kyc-types"

/** The two choice cards, in design order. A country shows only the ones it offers. */
const REGIONS: Array<{ key: KycRegion; title: string; separator: string }> = [
  { key: "nigeria", title: "Nigeria Identity", separator: " + " },
  { key: "international", title: "International ID", separator: " / " },
]

/** How to find each number, as in the design ("Dial *565*0#…"). Methods listed here ask for it. */
const NUMBER_HINTS: Record<string, string> = {
  bvn: "Dial *565*0# on your registered mobile number to check BVN.",
  nin: "Dial *346# on your registered mobile number to check NIN.",
}

function regionOf(method: KycMethod): KycRegion {
  return method.region === "nigeria" ? "nigeria" : "international"
}

function Loading() {
  return (
    <div role="status" aria-label="Loading verification options" className="flex flex-col gap-3 p-6">
      <span className="h-5 w-48 animate-pulse rounded bg-[#e9ecef]" />
      <span className="h-4 w-72 animate-pulse rounded bg-[#e9ecef]" />
    </div>
  )
}

/**
 * FR-04 "Select Verification Region": Nigeria Identity (BVN, NIN) or International ID (passport,
 * driver's licence), from GET /kyc/config, as in the design. A typed BVN/NIN is held in memory and
 * sent once to Didit as the number it should find (PaySplit never stores it); the document photo is
 * taken in Didit's window. An open verification is preselected and continued.
 */
export function IdentityStep() {
  const navigate = useNavigate()
  const config = useKycConfig()
  const status = useKycStatus({ poll: true })
  const [picked, setPicked] = useState<{ region?: KycRegion; method?: string }>({})
  const [idNumber, setIdNumber] = useState("")
  const [numberError, setNumberError] = useState<string>()
  const hintId = useId()

  if (config.isPending || status.isPending) return <Loading />
  if (config.isError || status.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6 font-inter">
        <p className="text-sm text-ink-700">We couldn&apos;t load the verification options. Please try again.</p>
        <Button
          type="button"
          variant="brand"
          onClick={() => void Promise.all([config.refetch(), status.refetch()])}
        >
          Try again
        </Button>
      </div>
    )
  }

  const current = status.data
  // In review or approved: show where things stand instead of starting over.
  if (current.overall_status === "pending_review" || current.overall_status === "approved") {
    return <KycStatusView status={current} />
  }

  const methods = config.data.methods
  if (methods.length === 0) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-[20px] bg-[#fff] p-6 font-inter">
        <h2 className="text-lg leading-6 font-semibold text-ink-900">Verification isn&apos;t available yet</h2>
        <p className="text-sm leading-5 text-ink-700">
          We can&apos;t verify IDs for your country yet. Check that your country is right in your profile.
        </p>
        <Button asChild variant="brand">
          <Link to="/kyc/profile">Review profile</Link>
        </Button>
      </div>
    )
  }

  const resuming = hasOpenSession(current)
  const openMethod = resuming ? methods.find((m) => m.key === current.method) : undefined
  const regions = REGIONS.map((region) => ({
    ...region,
    methods: methods.filter((m) => regionOf(m) === region.key),
  })).filter((region) => region.methods.length > 0)

  const regionKey = picked.region ?? (openMethod ? regionOf(openMethod) : undefined) ?? regions[0].key
  const region = regions.find((r) => r.key === regionKey) ?? regions[0]
  const method = region.methods.find((m) => m.key === (picked.method ?? openMethod?.key)) ?? region.methods[0]
  const copy = methodCopy(method.key, method.label, method.description)
  const asksNumber = NUMBER_HINTS[method.key] !== undefined

  function start() {
    forgetIdNumber()
    if (asksNumber) {
      const digits = idNumber.replace(/\s/g, "")
      // Continuing an open verification reuses its session, so the number is optional then.
      if (digits || !resuming) {
        if (!/^\d{11}$/.test(digits)) {
          setNumberError(`Enter your 11-digit ${copy.name}`)
          return
        }
        holdIdNumber(method.key, digits)
      }
    }
    navigate(livenessPath(method.key))
  }

  const submitLabel = resuming
    ? "Continue verification"
    : asksNumber
      ? `Verify ${copy.name}`
      : "Submit for verification"

  return (
    <div className="flex w-full flex-col gap-4">
      {current.overall_status !== "not_started" && <KycStatusView status={current} hideAction compact />}
      <StepCard
        title="Select Verification Region"
        description="Provide government identification credentials corresponding to your country."
        submitLabel={submitLabel}
        onSubmit={start}
      >
        <ChoiceCards
          name="kyc-region"
          label="Verification region"
          value={region.key}
          options={regions.map((r) => ({
            value: r.key,
            title: r.title,
            detail: r.methods.map((m) => methodCopy(m.key, m.label, m.description).name).join(r.separator),
          }))}
          onChange={(value) => {
            setPicked({ region: value })
            setIdNumber("")
            setNumberError(undefined)
          }}
        />
        <div className="flex w-full flex-col gap-2.5">
          <SegmentedControl
            label="Select Identity Verification Method *"
            value={method.key}
            options={region.methods.map((m) => ({ value: m.key, label: m.label }))}
            onChange={(value) => {
              setPicked({ region: region.key, method: value })
              setIdNumber("")
              setNumberError(undefined)
            }}
          />
          {asksNumber ? (
            <div className="flex w-full flex-col gap-1.5">
              <TextField
                label={copy.name}
                hideLabel
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                placeholder="e.g., 22234918239"
                value={idNumber}
                onChange={(event) => {
                  setIdNumber(event.target.value.replace(/[^\d\s]/g, ""))
                  setNumberError(undefined)
                }}
                error={numberError}
                aria-describedby={hintId}
              />
              <p id={hintId} className="text-sm leading-[22px] text-ink-700">
                {NUMBER_HINTS[method.key]} Your identifier is strictly encrypted and transmitted via secure TLS to the
                approved verification provider. It is never logged in plaintext.
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={start}
              className="flex w-full flex-col items-center gap-3 rounded-[12px] border border-[#eaecf0] bg-[#fff] px-6 py-4 text-center transition-colors hover:border-ink-300 focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none"
            >
              <span className="flex size-10 items-center justify-center rounded-full border-[6px] border-[#f9fafb] bg-[#f2f4f7]">
                <img src="/images/kyc/upload-cloud.svg" alt="" width={20} height={20} className="block size-5" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-sm leading-5 text-[#475467]">
                  <span className="font-semibold text-[#1e2f5c]">Click to upload</span> or drag and drop
                </span>
                <span className="text-xs leading-[18px] text-[#475467]">PNG, JPG (up to 2MB)</span>
              </span>
              <span className="sr-only">: opens the secure verification window to photograph or upload your {copy.inSentence}</span>
            </button>
          )}
        </div>
      </StepCard>
    </div>
  )
}
