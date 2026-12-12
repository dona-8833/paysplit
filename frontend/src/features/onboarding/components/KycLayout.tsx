import { cn } from "cn"
import { Lock } from "lucide-react"
import { Link, Navigate, Outlet, useLocation } from "react-router"

import { PageHeader } from "@/components/layout/AppShell"
import { Button } from "@/components/ui/button"
import { STEP_STATUS_LABELS, blockingReasonText, unlockPhrase } from "../copy"
import { isReturnPath } from "../didit"
import { useKycStatus, useOnboarding } from "../hooks"
import { KYC_STAGES, KYC_STAGE_KEYS, KYC_STEPS } from "../kyc"
import { stepPath } from "../step-routes"
import { findStep, isActionable, unlockingStep } from "../steps"
import type { Onboarding, OnboardingStep } from "../types"
import { KycStatusCard } from "./KycStatusCard"

function KycStepper({ currentStage, onboarding }: { currentStage: number; onboarding: Onboarding }) {
  return (
    <aside className="flex w-full min-w-0 shrink-0 flex-col gap-6 rounded-[20px] sm:gap-[50px] bg-gradient-to-b from-[#eaf6ff] to-[rgb(234_246_255/0)] p-[10px] pb-8 lg:w-[492px]">
      <div className="flex h-28 w-full items-center justify-center rounded-[20px] sm:h-40">
        <img
          src="/images/kyc/id-document.png"
          alt=""
          width={144}
          height={144}
          className="block size-24 object-cover mix-blend-luminosity sm:size-36"
        />
      </div>
      <ol aria-label="KYC progress" className="flex w-full flex-col items-center gap-4 px-2 sm:gap-6 sm:px-10">
        {KYC_STAGES.map((label, index) => {
          const status = findStep(onboarding, KYC_STAGE_KEYS[index])?.status ?? "not_started"
          const current = index === currentStage
          const done = status === "complete"
          const icon = done
            ? "/images/app/tick-circle-done.svg"
            : current
              ? "/images/app/tick-circle-bold.svg"
              : "/images/app/tick-circle.svg"
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex w-full flex-col items-center justify-center gap-2 overflow-clip",
                !current && !done && "opacity-50",
              )}
            >
              <img src={icon} alt="" width={27.3} height={27.3} className="block size-[27.3px]" />
              <span
                className={cn(
                  // Wraps instead of clipping on narrow phones.
                  "max-w-full text-center text-lg leading-6 break-words sm:text-xl",
                  current && "font-medium text-blue-500",
                  !current && done && "font-medium text-[rgb(0_0_0/43%)]",
                  !current && !done && "text-[#000]",
                )}
              >
                {label}
                <span className="sr-only"> ({STEP_STATUS_LABELS[status]})</span>
              </span>
            </li>
          )
        })}
      </ol>
      <p className="mx-auto max-w-[379px] text-center text-base text-[#171918]">
        We’ll use this number for verification and messages about your account.
      </p>
    </aside>
  )
}

function StepNav({ previous, next }: { previous?: string; next: string }) {
  const linkBase = "flex items-center gap-1.5 text-base leading-none"
  return (
    <div className="flex w-full items-center justify-between px-5 pt-3">
      {previous ? (
        <Link to={previous} className={cn(linkBase, "text-[#121212] hover:opacity-70")}>
          <img src="/images/app/arrow-left.svg" alt="" width={18} height={18} className="block size-[18px]" />
          Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={cn(linkBase, "text-[#121212] opacity-50")}>
          <img src="/images/app/arrow-left.svg" alt="" width={18} height={18} className="block size-[18px]" />
          Previous
        </span>
      )}
      <Link to={next} className={cn(linkBase, "text-blue-500 hover:underline")}>
        Skip step
        <img src="/images/app/arrow-right.svg" alt="" width={18} height={18} className="block size-[18px]" />
      </Link>
    </div>
  )
}

/** Where "continue" goes from a settled step: the server's next step, else the dashboard. */
function continuePath(onboarding: Onboarding) {
  return onboarding.next_step ? stepPath(onboarding.next_step) : "/dashboard"
}

/**
 * Shown in place of a step's form when the server says it is done, under review or locked,
 * so completed steps are reviewed rather than resubmitted.
 */
function StepStatusPanel({ step, onboarding }: { step: OnboardingStep; onboarding: Onboarding }) {
  const reason = blockingReasonText(onboarding, step.blocking_reason)
  const before = step.status === "locked" ? unlockingStep(onboarding, step.key) : undefined
  const next = continuePath(onboarding)

  const content = {
    complete: {
      title: `${step.title}: done`,
      body: "You've completed this step. There's nothing to resubmit.",
      action: next === stepPath(step.key) ? null : { label: "Continue", to: next },
    },
    pending_review: {
      title: `${step.title}: in review`,
      body: reason ?? "We're reviewing what you sent. We'll let you know when it's done.",
      action: { label: "Back to dashboard", to: "/dashboard" },
    },
    locked: {
      title: `${step.title} is locked`,
      body: before
        ? `${unlockPhrase(before.key)} first to unlock this step.`
        : (reason ?? "This step isn't available yet."),
      action: before ? { label: `Go to ${before.title}`, to: stepPath(before.key) } : null,
    },
  }[step.status as "complete" | "pending_review" | "locked"]

  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-[20px] bg-[#fff] p-6 font-inter">
      <h2 className="flex items-center gap-2 text-lg leading-6 font-semibold text-ink-900">
        {step.status === "locked" && <Lock aria-hidden="true" className="size-4" />}
        {content.title}
      </h2>
      <p className="text-sm leading-5 text-ink-700">{content.body}</p>
      {content.action && (
        <Button asChild variant="brand">
          <Link to={content.action.to}>{content.action.label}</Link>
        </Button>
      )}
    </div>
  )
}

/** Identity or liveness done or in review: the verification status, and a way on once it's done. */
function VerificationPanel({ step, onboarding }: { step: OnboardingStep; onboarding: Onboarding }) {
  const next = continuePath(onboarding)
  return (
    <div className="flex flex-col items-start gap-4">
      <KycStatusCard poll className="w-full" />
      {step.status === "complete" && next !== stepPath(step.key) && (
        <Button asChild variant="brand">
          <Link to={next}>Continue</Link>
        </Button>
      )}
    </div>
  )
}

/** /kyc lands on the first KYC step the user can still act on (FR-02: resume where they left off). */
export function KycIndexRedirect() {
  const onboarding = useOnboarding()
  if (!onboarding.data) return null
  const open = KYC_STAGE_KEYS.find((key) => isActionable(findStep(onboarding.data, key)))
  return <Navigate to={stepPath(open ?? "profile")} replace />
}

/** Identity and liveness happen in one Didit session, so their status is the verification's status. */
const VERIFICATION_STEPS: readonly string[] = ["identity", "liveness"]

/**
 * "Complete KYC" page: server-driven stepper on the left, the routed step on the right. Also hosts
 * the return route from Didit. Once the identity is approved the KYC pages can't be reopened: they
 * redirect to the dashboard (a rejected or expired verification can still be retried here). While a verification is in progress or in review, the status is
 * polled on every KYC page.
 */
export function KycLayout() {
  const { pathname } = useLocation()
  const onboarding = useOnboarding()
  const kycStatus = useKycStatus({ poll: true })
  const isReturn = isReturnPath(pathname)
  const routePath = isReturn ? "liveness" : pathname.replace(/^\/kyc\/?/, "")
  const index = Math.max(0, KYC_STEPS.findIndex((step) => step.path === routePath))
  const step = KYC_STEPS[index]
  const previousStep = KYC_STEPS[index - 1]?.path
  const nextStep = isReturn ? undefined : KYC_STEPS[index + 1]?.path

  // One Didit session covers identity and liveness, and it starts on the liveness screen, so that
  // screen opens and closes with the identity step (the server's liveness step lags behind it).
  const serverStep = findStep(onboarding.data, step.key === "liveness" ? "identity" : step.key)
  const isIndex = routePath === ""

  // Verified: KYC is closed. Only the return page stays, to show "Identity Approved" once.
  const approved = kycStatus.data?.overall_status === "approved" || onboarding.data?.kyc_status === "approved"
  if (approved && !isReturn) return <Navigate to="/dashboard" replace />

  let body
  if (onboarding.isPending) {
    body = (
      <div role="status" aria-label="Loading your progress" className="flex flex-col gap-3 p-6">
        <span className="h-5 w-48 animate-pulse rounded bg-[#e9ecef]" />
        <span className="h-4 w-72 animate-pulse rounded bg-[#e9ecef]" />
      </div>
    )
  } else if (onboarding.isError) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3 p-6 font-inter">
        <p className="text-sm text-ink-700">We couldn&apos;t load your progress. Please try again.</p>
        <Button type="button" variant="brand" onClick={() => void onboarding.refetch()}>
          Try again
        </Button>
      </div>
    )
  } else if (!isIndex && !isReturn && serverStep && !isActionable(serverStep)) {
    body =
      VERIFICATION_STEPS.includes(serverStep.key) && serverStep.status !== "locked" ? (
        <VerificationPanel step={serverStep} onboarding={onboarding.data} />
      ) : (
        <StepStatusPanel step={serverStep} onboarding={onboarding.data} />
      )
  } else {
    body = <Outlet />
  }

  return (
    <>
      <PageHeader
        title="Complete KYC"
        breadcrumbs={[{ label: "Dashboard", to: "/dashboard" }, { label: "Onboarding" }]}
      />
      <div className="w-[calc(100%-2rem)] max-w-[1400px] rounded-[32px] border border-[#e4e4e4] bg-[#fff] px-4 pt-4 pb-5 md:w-[calc(100%-40px)]">
        <div className="flex w-full flex-col gap-4 overflow-clip rounded-[20px] lg:flex-row">
          {onboarding.data && <KycStepper currentStage={step.stage} onboarding={onboarding.data} />}
          <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-clip rounded-[24px] border border-[#e4e4e4] bg-[#f9f9f9] p-2">
            <StepNav
              previous={previousStep ? `/kyc/${previousStep}` : undefined}
              next={nextStep ? `/kyc/${nextStep}` : "/setup"}
            />
            {body}
          </section>
        </div>
      </div>
    </>
  )
}
