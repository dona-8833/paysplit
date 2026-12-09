import { Link, useLocation, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { SuccessBadge } from "@/components/common/SuccessBadge"
import { stepPath } from "@/features/onboarding/step-routes"
import { useMe } from "../hooks"
import type { WelcomeState } from "../schemas"

const NEXT_STEPS = [
  { step: "Step 1", title: "Profile & Identity Verification", detail: "Biometric liveness" },
  { step: "Step 2", title: "Setup Checklist", detail: "Income, vaults & rules" },
]

export function WelcomeModal() {
  const navigate = useNavigate()
  const { firstName } = (useLocation().state ?? {}) as WelcomeState
  // FR-02: "Continue setup" resumes at the server's next step (the /auth/me summary verify-email seeded).
  const nextStep = useMe().data?.onboarding?.next_step
  const continueTo = nextStep ? stepPath(nextStep) : "/kyc"

  return (
    <Modal width={803} onClose={() => navigate("/dashboard")}>
      <div className="h-[269px] w-full p-6">
        <SuccessBadge height={221} offsetY={23.1} />
      </div>
      <ModalHeader
        showIcon={false}
        showClose={false}
        title={firstName ? `Welcome to PaySplit, ${firstName}` : "Welcome to PaySplit"}
        titleClassName="text-ink-900"
        description="Your account and security credentials are confirmed. Let's personalise your profile and set up your salary partitions in under 3 minutes."
        descriptionClassName="max-w-[511px]"
      >
        <ol className="flex w-full flex-col gap-4 sm:flex-row">
          {NEXT_STEPS.map(({ step, title, detail }) => (
            <li key={step} className="flex flex-1 flex-col rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-4">
              <div className="flex flex-col gap-3 px-2">
                <span className="flex w-fit items-center gap-[10px] rounded-[50px] bg-[#f0f1f5] px-3 py-1">
                  <span className="relative size-[14px]">
                    <span className="absolute inset-[0_2.45%_9.55%_2.45%]">
                      <img src="/images/auth/star.svg" alt="" className="block size-full max-w-none" />
                    </span>
                  </span>
                  <span className="text-xs leading-6 tracking-[0.3px] text-[#9a9ba0]">{step}</span>
                </span>
                <div className="flex flex-col gap-2">
                  <h3 className="text-lg leading-5 font-semibold tracking-[0.3px] text-[#121212]">{title}</h3>
                  <p className="text-sm leading-6 text-[#4f4e55]">{detail}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </ModalHeader>
      <ModalActions divider="wide" inset={false} className="flex-col sm:flex-row">
        <Button asChild variant="light-outline" size="xl" className="sm:flex-1">
          <Link to="/dashboard">Go to Dashboard</Link>
        </Button>
        <Button asChild variant="brand" size="xl" className="sm:flex-1">
          <Link to={continueTo}>Continue setup</Link>
        </Button>
      </ModalActions>
    </Modal>
  )
}
