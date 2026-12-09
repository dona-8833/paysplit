import { cn } from "cn"
import { Lock } from "lucide-react"
import { Link } from "react-router"

import { EmptyState } from "@/components/common/EmptyState"
import { lockedActionMessage } from "@/features/onboarding/copy"
import { useCapability } from "@/features/onboarding/hooks"
import { stepPath } from "@/features/onboarding/step-routes"

type SalaryAccountDetailsProps = { className?: string }

/**
 * Salary account details, gated by the server's view_salary_account capability (FR-02).
 * The account API isn't wired yet, so an allowed user sees an empty state instead of a made-up number.
 */
export function SalaryAccountDetails({ className }: SalaryAccountDetailsProps) {
  const capability = useCapability("view_salary_account")

  if (capability.isLoading) {
    return (
      <div role="status" aria-label="Loading account details" className={cn("flex flex-col gap-2", className)}>
        <span className="h-4 w-28 animate-pulse rounded bg-[#eef0f2]" />
        <span className="h-9 w-48 animate-pulse rounded bg-[#eef0f2]" />
      </div>
    )
  }

  if (!capability.allowed) {
    const message = lockedActionMessage("view_salary_account", {
      reason_code: capability.reasonCode,
      message: capability.message,
      unlock_step: capability.unlockStep,
    })
    return (
      <div className={cn("flex flex-col items-start gap-2 font-inter", className)}>
        <p className="flex items-center gap-2 text-base leading-6 font-medium text-[#171918]">
          <Lock aria-hidden="true" className="size-4" />
          Account details are locked
        </p>
        <p className="text-sm leading-5 text-[#555653]">{message}</p>
        {capability.unlockStep && (
          <Link to={stepPath(capability.unlockStep)} className="text-sm leading-5 font-medium text-blue-500 underline">
            How to unlock
          </Link>
        )}
      </div>
    )
  }

  return (
    <EmptyState
      className={className}
      message="No account details yet"
      description="Your account number appears here once your salary account is ready."
    />
  )
}
