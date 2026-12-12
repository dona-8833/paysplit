import { useState } from "react"
import { Info } from "lucide-react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { ChoiceCards } from "@/components/ui/choice-cards"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { StepCard } from "../components/KycFields"
import { KycStatusView } from "../components/KycStatusCard"
import { useKycConfig, useKycStatus } from "../hooks"
import { methodCopy } from "../kyc-methods"
import { hasOpenSession, livenessPath } from "../kyc-status"
import type { KycMethod, KycRegion } from "../kyc-types"

/** The two choice cards, in design order. A country shows only the ones it offers. */
const REGIONS: Array<{ key: KycRegion; title: string; separator: string }> = [
  { key: "nigeria", title: "Nigeria Identity", separator: " + " },
  { key: "international", title: "International ID", separator: " / " },
]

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
 * driver's licence), from GET /kyc/config. The number or document itself is captured inside Didit's
 * window on the next screen, never by PaySplit. An open verification is preselected and continued.
 */
export function IdentityStep() {
  const navigate = useNavigate()
  const config = useKycConfig()
  const status = useKycStatus({ poll: true })
  const [picked, setPicked] = useState<{ region?: KycRegion; method?: string }>({})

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

  return (
    <div className="flex w-full flex-col gap-4">
      {current.overall_status !== "not_started" && <KycStatusView status={current} hideAction compact />}
      <StepCard
        title="Select Verification Region"
        description="Provide government identification credentials corresponding to your country."
        submitLabel={resuming ? "Continue verification" : "Start verification"}
        onSubmit={() => navigate(livenessPath(method.key))}
        footer={
          <p className="text-sm leading-5 text-ink-600">
            By choosing {resuming ? "Continue" : "Start"} verification, you agree that Didit, our verification
            partner, processes your {copy.inSentence}, photos and a video of
            your face to verify your identity for PaySplit.
          </p>
        }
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
          onChange={(value) => setPicked({ region: value })}
        />
        <div className="flex w-full flex-col gap-3">
          <SegmentedControl
            label="Select Identity Verification Method *"
            value={method.key}
            options={region.methods.map((m) => ({ value: m.key, label: m.label }))}
            onChange={(value) => setPicked({ region: region.key, method: value })}
          />
          <div className="flex items-start gap-3 rounded-[12px] border border-ink-300 bg-[#fff] p-4 shadow-ui-xs">
            <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-blue-500" />
            <div className="flex flex-col gap-1 text-sm leading-5 text-ink-700">
              <p>{copy.hint}</p>
              <p>
                Then you&apos;ll record a short selfie video. Your details go straight to Didit over a secure
                connection; PaySplit keeps only the last 4 characters of the ID number.
              </p>
            </div>
          </div>
        </div>
      </StepCard>
    </div>
  )
}
