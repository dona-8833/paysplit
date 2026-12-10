import { useState } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { ChoiceCards, type ChoiceOption } from "@/components/ui/choice-cards"
import { StepCard } from "../components/KycFields"
import { KycStatusView } from "../components/KycStatusCard"
import { useKycConfig, useKycStatus } from "../hooks"
import { hasOpenSession, livenessPath } from "../kyc-status"
import type { KycMethod } from "../kyc-types"

/** Our one-line copy for the methods we know; other methods use the server's description. */
const METHOD_COPY: Record<string, { short: string; detail: string }> = {
  bvn: { short: "BVN", detail: "You'll enter your 11-digit BVN in the next step" },
  nin: { short: "NIN", detail: "You'll enter your 11-digit NIN in the next step" },
}

function methodOption(method: KycMethod): ChoiceOption<string> {
  const copy = METHOD_COPY[method.key]
  return {
    value: method.key,
    title: copy ? `${method.label} (${copy.short})` : method.label,
    detail: copy?.detail ?? method.description,
  }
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
 * FR-04: choose the ID to verify with (from GET /kyc/config). The number itself is entered inside
 * Didit's flow on the next screen; PaySplit never collects it. An open verification is continued
 * rather than started again.
 */
export function IdentityStep() {
  const navigate = useNavigate()
  const config = useKycConfig()
  const status = useKycStatus({ poll: true })
  const [method, setMethod] = useState("")
  const [error, setError] = useState<string>()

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
  // Open, in review or approved: show where things stand instead of starting over.
  if (hasOpenSession(current) || current.overall_status === "pending_review" || current.overall_status === "approved") {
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

  function handleSubmit() {
    if (!methods.some((option) => option.key === method)) {
      setError("Choose the ID you want to verify with")
      return
    }
    navigate(livenessPath(method))
  }

  const errorId = "identity-method-error"
  return (
    <div className="flex w-full flex-col gap-4">
      {current.overall_status !== "not_started" && <KycStatusView status={current} hideAction compact />}
      <StepCard
        title="Identity Verification"
        description="Choose the ID you'll verify with. You'll enter the number securely with our verification partner, Didit, in the next step."
        submitLabel="Continue"
        onSubmit={handleSubmit}
      >
        <div className="flex w-full flex-col gap-1.5" aria-describedby={error ? errorId : undefined}>
          <ChoiceCards
            name="kyc-method"
            label="Identity verification method"
            showLabel
            value={method}
            options={methods.map(methodOption)}
            onChange={(value) => {
              setError(undefined)
              setMethod(value)
            }}
          />
          {error && (
            <p id={errorId} role="alert" className="text-sm leading-5 text-destructive">
              {error}
            </p>
          )}
        </div>
      </StepCard>
    </div>
  )
}
