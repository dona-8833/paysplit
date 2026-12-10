import { Navigate } from "react-router"

import { useOnboarding } from "../hooks"
import { isKycStep, stepPath } from "../step-routes"

/**
 * /onboarding (and /onboarding/kyc) resume at the server's next step. With `kyc`, a next step
 * outside KYC goes to the KYC landing page, which shows where verification stands.
 */
export function OnboardingRedirect({ kyc = false }: { kyc?: boolean }) {
  const onboarding = useOnboarding()
  if (onboarding.isPending) {
    return <div role="status" aria-label="Loading your progress" className="p-6" />
  }
  const next = onboarding.data?.next_step
  if (!next) return <Navigate to={kyc ? "/kyc" : "/dashboard"} replace />
  if (kyc && !isKycStep(next)) return <Navigate to="/kyc" replace />
  return <Navigate to={stepPath(next)} replace />
}
