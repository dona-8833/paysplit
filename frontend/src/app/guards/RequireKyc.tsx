import type { ReactNode } from "react"
import { Lock } from "lucide-react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { lockedActionMessage } from "@/features/onboarding/copy"
import { useCapability, useOnboarding } from "@/features/onboarding/hooks"
import { stepPath } from "@/features/onboarding/step-routes"
import type { Action } from "@/features/onboarding/types"

type RequireKycProps = {
  /** The capability the whole page needs. */
  action?: Action
  children: ReactNode
}

/**
 * FR-02: for pages that are entirely restricted (e.g. the salary account). Reads the server's
 * capabilities and explains how to unlock instead of rendering the page. Pages that are only
 * partly restricted use LockedAction on the specific controls instead. Use inside RequireVerifiedEmail.
 */
export function RequireKyc({ action = "view_salary_account", children }: RequireKycProps) {
  const onboarding = useOnboarding()
  const capability = useCapability(action)

  if (onboarding.isPending) {
    return (
      <p role="status" className="w-full px-4 py-16 text-center text-sm text-ink-600">
        Checking your access…
      </p>
    )
  }

  if (onboarding.isError) {
    return (
      <div role="alert" className="flex w-full flex-col items-center gap-4 px-4 py-16 text-center">
        <p className="text-sm text-ink-700">We couldn&apos;t check your access. Please try again.</p>
        <Button type="button" variant="brand" onClick={() => void onboarding.refetch()}>
          Try again
        </Button>
      </div>
    )
  }

  if (capability.allowed) return <>{children}</>

  const message = lockedActionMessage(action, {
    reason_code: capability.reasonCode,
    message: capability.message,
    unlock_step: capability.unlockStep,
  })

  return (
    <section
      aria-labelledby="locked-page-title"
      className="mx-auto my-16 flex w-[calc(100%-2rem)] max-w-[480px] flex-col items-center gap-3 rounded-[24px] border border-[#e4e4e4] bg-[#fff] p-8 text-center font-inter"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-[#eef5fb] text-blue-500">
        <Lock aria-hidden="true" className="size-5" />
      </span>
      <h1 id="locked-page-title" className="text-lg leading-6 font-semibold text-ink-900">
        Not available yet
      </h1>
      <p className="text-sm leading-5 text-ink-700">{message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {capability.unlockStep && (
          <Button asChild variant="brand">
            <Link to={stepPath(capability.unlockStep)}>How to unlock</Link>
          </Button>
        )}
        <Button asChild variant="light-outline">
          <Link to="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </section>
  )
}
