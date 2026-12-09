import { Link } from "react-router"

import { CornerDialog, CornerDialogTitle } from "@/components/ui/corner-dialog"
import { onboardingPercent, type OnboardingProgress } from "@/lib/onboarding-progress"

type OnboardingBannerProps = { onOpen: () => void }

/** "Complete Onboarding" call to action shown until KYC and setup are done. */
export function OnboardingBanner({ onOpen }: OnboardingBannerProps) {
  return (
    <section
      aria-labelledby="onboarding-banner-title"
      className="mt-5 w-full border-b border-[#e4e4e4] bg-[#fff] px-4 pt-4 pb-[15px] md:px-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-blue-500 bg-[linear-gradient(90deg,#fff,#f5fafe)] py-[19px] pr-[19px] pl-4">
        <div className="flex items-center gap-[14px]">
          <img src="/images/dashboard/onboarding-docs.png" alt="" width={44} height={56} className="block h-14 w-11 shrink-0" />
          <div className="flex flex-col gap-[5px] font-jakarta">
            <h2
              id="onboarding-banner-title"
              className="w-fit bg-[linear-gradient(90deg,#33a7f5_0%,#1d5f8b_55%,#0b1a24_100%)] bg-clip-text text-base leading-5 font-bold text-transparent"
            >
              Complete Onboarding
            </h2>
            <p className="text-sm leading-5 text-[#171918]">
              Verify your account to unlock splitting and get a dedicated account number
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpen}
          className="flex h-[60px] items-center gap-[10px] rounded-[12px] bg-blue-500 px-5 text-[15px] leading-5 text-[#fff] transition-colors hover:bg-blue-600"
        >
          Complete Onboarding
          <img src="/images/dashboard/arrow-right-white.png" alt="" width={16} height={16} className="block size-4" />
        </button>
      </div>
    </section>
  )
}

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
      <span className="absolute inset-0 flex items-center justify-center text-lg leading-[22px] text-[#000]">{percent}%</span>
    </div>
  )
}

type StepProps = {
  title: string
  description: string
  /** Width the description wraps at, per the design. */
  descriptionWidth?: number
  done: boolean
  to: string
  onStart: () => void
}

function OnboardingStep({ title, description, descriptionWidth = 250, done, to, onStart }: StepProps) {
  return (
    <li className="flex min-h-[83px] items-center justify-between gap-3 rounded-[16px] border border-[#e4e4e4] py-[13px] pr-4 pl-4">
      <div className="flex min-w-0 flex-col gap-[6px]">
        <h3 className="text-lg leading-[22px] tracking-[0.3px] text-[#171918]">{title}</h3>
        <p style={{ maxWidth: descriptionWidth }} className="text-sm leading-6 tracking-[0.2px] text-[#555653]">
          {description}
        </p>
      </div>
      {done ? (
        <span className="flex h-8 shrink-0 items-center gap-[10px] rounded-full bg-[#f0f1f3] pr-4 pl-[14px] text-xs leading-[15px] text-[#8d8d8d]">
          <img src="/images/setup/tick-circle-green.svg" alt="" width={20} height={20} className="block size-[15px]" />
          Done
        </span>
      ) : (
        <Link
          to={to}
          onClick={onStart}
          className="flex h-[29px] shrink-0 items-center rounded-[8px] bg-blue-500 px-[10px] text-sm leading-5 text-[#fff] transition-colors hover:bg-blue-600"
        >
          Start
        </Link>
      )}
    </li>
  )
}

type OnboardingDialogProps = {
  open: boolean
  onClose: () => void
  progress: OnboardingProgress
}

/** Onboarding checklist with overall progress (Figma "Financial" card). */
export function OnboardingDialog({ open, onClose, progress }: OnboardingDialogProps) {
  return (
    <CornerDialog open={open} onClose={onClose} width={420} blur className="border border-[#e4e4e4] bg-[#f9f9f9] p-2 pt-0">
      <CornerDialogTitle className="flex h-[58px] items-center px-5 text-lg leading-[22px] tracking-[0.3px] text-[#171918]">
        Complete Onboarding
      </CornerDialogTitle>
      <div className="flex flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff]">
        <div className="flex items-center justify-between gap-3 py-[18px] pr-[19px] pl-[19px]">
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
          <ProgressRing percent={onboardingPercent(progress)} />
        </div>
        <hr className="border-t border-[#e4e4e4]" />
        <ol className="flex flex-col gap-[21px] px-[19px] pt-5 pb-[19px]">
          <OnboardingStep title="Signup Account" description="Create your Paysplit account" done={progress.signup} to="/signup" onStart={onClose} />
          <OnboardingStep
            title="Complete KYC"
            description="Verify using a government-issued ID"
            done={progress.kyc}
            to="/kyc"
            onStart={onClose}
          />
          <OnboardingStep
            title="Setup Checklist"
            description="Add salary source and set your first rule."
            descriptionWidth={215}
            done={progress.setup}
            to="/setup"
            onStart={onClose}
          />
        </ol>
      </div>
    </CornerDialog>
  )
}
