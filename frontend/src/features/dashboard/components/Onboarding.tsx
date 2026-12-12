import { useState, type ReactNode } from "react"
import { cn } from "cn"
import { Loader2, Lock } from "lucide-react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { CornerDialog, CornerDialogTitle } from "@/components/ui/corner-dialog"
import { KycStatusBadge, KycStatusCard } from "@/features/onboarding/components/KycStatusCard"
import { blockingReasonText, unlockPhrase } from "@/features/onboarding/copy"
import { groupProgress, onboardingGroups, type OnboardingGroup } from "@/features/onboarding/groups"
import { useOnboarding } from "@/features/onboarding/hooks"
import { stepPath } from "@/features/onboarding/step-routes"
import { findStep, unlockingStep } from "@/features/onboarding/steps"
import type { Onboarding, OnboardingStep, StepKey } from "@/features/onboarding/types"
import { FailedNextAction } from "@/features/salary-account/components/SalaryAccountView"
import { useSalaryAccount, useSalarySetupPolling } from "@/features/salary-account/hooks"
import { failedMessage } from "@/features/salary-account/types"

const RING_RADIUS = 48
const RING_STROKE = 21
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function ProgressRing({ percent }: { percent: number }) {
  return (
    <div className="relative size-[118px] shrink-0" role="img" aria-label={`${percent}% complete`}>
      <svg width={118} height={118} viewBox="0 0 118 118" aria-hidden="true" className="-rotate-90">
        <circle cx={59} cy={59} r={RING_RADIUS} fill="none" stroke="#ebf6fe" strokeWidth={RING_STROKE} />
        <circle
          cx={59}
          cy={59}
          r={RING_RADIUS}
          fill="none"
          stroke="#33a7f5"
          strokeWidth={RING_STROKE}
          strokeDasharray={`${(percent / 100) * RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
        />
      </svg>
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-lg leading-[22px] text-[#000]">
        {percent}%
      </span>
    </div>
  )
}

function Chip({ status }: { status: "complete" | "locked" | "pending_review" }) {
  return (
    <span
      className={cn(
        "flex h-8 shrink-0 items-center gap-[10px] rounded-full bg-[#f0f1f3] pr-4 pl-[14px] text-xs leading-[15px]",
        status === "complete" ? "text-[#8d8d8d]" : "text-ink-700",
      )}
    >
      {status === "complete" && (
        <img src="/images/setup/tick-circle-green.svg" alt="" width={20} height={20} className="block size-[15px]" />
      )}
      {status === "locked" && <Lock aria-hidden="true" className="size-3.5" />}
      {status === "complete" ? "Done" : status === "locked" ? "Locked" : "In review"}
    </span>
  )
}

/** Fallback titles; the server's step title wins ("Add salary source", "Set your first rule"). */
const SETUP_ITEM_TITLES: Partial<Record<StepKey, string>> = {
  salary_account: "Add salary source",
  salary_date: "Set your salary date",
  first_rule: "Set your first rule",
}

/** "Add salary source" while it's failed: the server's message and its next action. */
function SalarySourceFailed({ step, onboarding }: { step: OnboardingStep; onboarding: Onboarding }) {
  const account = useSalaryAccount()
  const data = account.data?.status === "failed" ? account.data : null
  return (
    <div className="flex flex-col items-start gap-1">
      <p className="text-sm leading-6 text-destructive">
        {data
          ? failedMessage(data)
          : (blockingReasonText(onboarding, step.blocking_reason) ?? "We couldn't create your salary account.")}
      </p>
      {data && <FailedNextAction account={data} />}
    </div>
  )
}

/** One server step of the Setup Checklist, shown exactly as GET /me/onboarding reports it. */
function SetupItem({
  step,
  onboarding,
  onNavigate,
}: {
  step: OnboardingStep
  onboarding: Onboarding
  onNavigate: () => void
}) {
  const title = step.title || SETUP_ITEM_TITLES[step.key] || step.key
  const creating = step.key === "salary_account" && step.status === "in_progress"
  const unlockedBy = step.status === "locked" ? unlockingStep(onboarding, step.key) : undefined

  let detail: ReactNode = null
  let side: ReactNode
  if (step.status === "complete" || step.status === "locked" || step.status === "pending_review") {
    side = <Chip status={step.status} />
    if (unlockedBy) detail = `${unlockPhrase(unlockedBy.key)} to unlock this.`
  } else if (creating) {
    side = (
      <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-blue-500 motion-reduce:animate-none" />
    )
    detail = "Creating your salary account…"
  } else if (step.key === "salary_account" && step.status === "failed") {
    detail = <SalarySourceFailed step={step} onboarding={onboarding} />
  } else {
    side = (
      <Link
        to={stepPath(step.key)}
        onClick={onNavigate}
        className="flex h-[29px] shrink-0 items-center rounded-[8px] bg-blue-500 px-[10px] text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
      >
        {step.status === "not_started" || step.status === "action_required" ? "Start" : "Continue"}
        <span className="sr-only">: {title}</span>
      </Link>
    )
  }

  return (
    <li className="flex items-center justify-between gap-3 border-t border-[#efefef] pt-3 first:border-t-0 first:pt-0">
      <div className="flex min-w-0 flex-col gap-1">
        <h4 className="text-[15px] leading-5 text-[#171918]">{title}</h4>
        {/* "Creating your salary account…" and what follows it are announced as they change. */}
        <div aria-live="polite" className="text-sm leading-5 text-[#555653]">
          {creating ? <span role="status">{detail}</span> : detail}
        </div>
      </div>
      {side}
    </li>
  )
}

function SetupItems({
  group,
  onboarding,
  onNavigate,
}: {
  group: OnboardingGroup
  onboarding: Onboarding
  onNavigate: () => void
}) {
  const steps = group.steps.map((key) => findStep(onboarding, key)).filter((step) => step !== undefined)
  return (
    <ul aria-label={`${group.title} steps`} className="flex flex-col gap-3 rounded-[12px] bg-[#fafafa] p-3">
      {steps.map((step) => (
        <SetupItem key={step.key} step={step} onboarding={onboarding} onNavigate={onNavigate} />
      ))}
    </ul>
  )
}

function GroupRow({
  group,
  onboarding,
  onNavigate,
}: {
  group: OnboardingGroup
  onboarding: Onboarding
  onNavigate: () => void
}) {
  if (group.id === "setup") {
    return (
      <li className="flex flex-col gap-3 rounded-[16px] border border-[#e4e4e4] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-[6px]">
            <h3 className="text-lg leading-[22px] tracking-[0.3px] text-[#171918]">{group.title}</h3>
            <p className="max-w-[250px] text-sm leading-6 tracking-[0.2px] text-[#555653]">{group.description}</p>
          </div>
          {group.status === "complete" && <Chip status="complete" />}
        </div>
        <SetupItems group={group} onboarding={onboarding} onNavigate={onNavigate} />
      </li>
    )
  }
  return <StageRow group={group} onNavigate={onNavigate} />
}

function StageRow({ group, onNavigate }: { group: OnboardingGroup; onNavigate: () => void }) {
  const note =
    group.status === "locked" && group.unlockedBy
      ? `${unlockPhrase(group.unlockedBy.key)} to unlock this.`
      : group.status === "pending_review"
        ? "We're reviewing your details."
        : null

  return (
    <li className="flex min-h-[83px] items-center justify-between gap-3 rounded-[16px] border border-[#e4e4e4] py-[13px] pr-4 pl-4">
      <div className="flex min-w-0 flex-col gap-[6px]">
        <h3 className="text-lg leading-[22px] tracking-[0.3px] text-[#171918]">{group.title}</h3>
        <p className="max-w-[250px] text-sm leading-6 tracking-[0.2px] text-[#555653]">{note ?? group.description}</p>
      </div>
      {group.status === "actionable" ? (
        <Link
          to={group.to}
          onClick={onNavigate}
          className="flex h-[29px] shrink-0 items-center rounded-[8px] bg-blue-500 px-[10px] text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
        >
          {group.started ? "Continue" : "Start"}
          <span className="sr-only">: {group.title}</span>
        </Link>
      ) : (
        <Chip status={group.status} />
      )}
    </li>
  )
}

type OnboardingStepsDialogProps = { open: boolean; onClose: () => void; onboarding: Onboarding }

/** The three onboarding stages with their server-derived status (Figma "Complete Onboarding" checklist). */
function OnboardingStepsDialog({ open, onClose, onboarding }: OnboardingStepsDialogProps) {
  return (
    <CornerDialog open={open} onClose={onClose} width={420} blur className="border border-[#e4e4e4] bg-[#f9f9f9] p-2 pt-0">
      <CornerDialogTitle className="flex h-[58px] items-center px-5 text-lg leading-[22px] tracking-[0.3px] text-[#171918]">
        Complete Onboarding
      </CornerDialogTitle>
      <div className="flex flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <div className="flex items-center justify-between gap-3 p-[19px]">
          <div className="flex flex-col gap-[14px]">
            <p className="text-2xl leading-[29px] font-bold text-[#000]">
              Complete your
              <br />
              account setup
            </p>
            <p className="max-w-[210px] text-xs leading-[15px] text-[#000]">
              Verify your account to upgrade to a Tier 2. Unlock splitting and get a dedicated account number
            </p>
          </div>
          <ProgressRing percent={groupProgress(onboarding).percent} />
        </div>
        <hr className="border-t border-[#e4e4e4]" />
        <ol className="flex flex-col gap-[21px] px-[19px] pt-5 pb-[19px]">
          {onboardingGroups(onboarding).map((group) => (
            <GroupRow key={group.id} group={group} onboarding={onboarding} onNavigate={onClose} />
          ))}
        </ol>
        {/* Shown while verification is under way or needs a retry; gone once approved. */}
        {onboarding.kyc_status !== "not_started" && onboarding.kyc_status !== "approved" && (
          <div className="px-[19px] pb-[19px]">
            <KycStatusCard compact />
          </div>
        )}
      </div>
    </CornerDialog>
  )
}

function CardFrame({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <section
      aria-labelledby="onboarding-card-title"
      aria-live="polite"
      aria-busy={busy || undefined}
      className="mt-5 w-full border-b border-[#e4e4e4] bg-[#fff] px-4 pt-4 pb-[15px] md:px-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-blue-500 bg-[linear-gradient(90deg,#fff,#f5fafe)] py-[19px] pr-[19px] pl-4">
        {children}
      </div>
    </section>
  )
}

/**
 * FR-02 "Complete Onboarding" banner (Figma). The button opens the three-stage checklist, which shows
 * progress and where to continue. Everything comes from GET /me/onboarding; nothing is tracked
 * locally. Hidden once onboarding is complete.
 */
export function OnboardingCard() {
  const onboarding = useOnboarding()
  const [open, setOpen] = useState(false)
  // Right after ID approval the server creates the account: watch it until it's active or failed.
  useSalarySetupPolling(findStep(onboarding.data, "salary_account")?.status === "in_progress")

  if (onboarding.isPending) {
    return (
      <CardFrame busy>
        <h2 id="onboarding-card-title" className="sr-only">
          Loading your onboarding progress
        </h2>
        <div className="flex w-full flex-col gap-2" aria-hidden="true">
          <span className="h-5 w-48 animate-pulse rounded bg-[#e3edf5]" />
          <span className="h-4 w-80 max-w-full animate-pulse rounded bg-[#e3edf5]" />
          <span className="h-2 w-full max-w-[420px] animate-pulse rounded-full bg-[#e3edf5]" />
        </div>
      </CardFrame>
    )
  }

  if (onboarding.isError) {
    return (
      <CardFrame>
        <div role="alert" className="flex w-full flex-wrap items-center justify-between gap-3 font-inter">
          <div className="flex flex-col gap-1">
            <h2 id="onboarding-card-title" className="text-base leading-5 font-bold text-[#171918]">
              Complete Onboarding
            </h2>
            <p className="text-sm leading-5 text-[#555653]">We couldn&apos;t load your onboarding progress.</p>
          </div>
          <Button type="button" variant="brand" onClick={() => void onboarding.refetch()}>
            Try again
          </Button>
        </div>
      </CardFrame>
    )
  }

  const data = onboarding.data
  if (data.is_complete) return null

  return (
    <CardFrame>
      <div className="flex items-center gap-[14px]">
        <img src="/images/dashboard/onboarding-docs.png" alt="" width={44} height={56} className="block h-14 w-11 shrink-0" />
        <div className="flex flex-col gap-[5px] font-jakarta">
          <h2
            id="onboarding-card-title"
            className="w-fit bg-[linear-gradient(90deg,#33a7f5_0%,#1d5f8b_55%,#0b1a24_100%)] bg-clip-text text-base leading-5 font-bold text-transparent"
          >
            Complete Onboarding
          </h2>
          <p className="text-sm leading-5 text-[#171918]">
            Verify your account to unlock splitting and get a dedicated account number
          </p>
          {data.kyc_status !== "not_started" && data.kyc_status !== "approved" && (
            <p className="flex flex-wrap items-center gap-2 text-xs leading-5 text-[#555653]">
              Identity verification: <KycStatusBadge status={data.kyc_status} />
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex h-[60px] items-center gap-[10px] rounded-[12px] bg-blue-500 px-5 text-[15px] leading-5 text-[#fff] transition-colors hover:bg-blue-600"
      >
        Complete Onboarding
        <img src="/images/dashboard/arrow-right-white.png" alt="" width={16} height={16} className="block size-4" />
      </button>
      <OnboardingStepsDialog open={open} onClose={() => setOpen(false)} onboarding={data} />
    </CardFrame>
  )
}
