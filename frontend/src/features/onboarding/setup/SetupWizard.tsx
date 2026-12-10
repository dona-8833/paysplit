import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { useUpdateSalarySchedule } from "@/features/salary-account/hooks"
import { invalidateOnboarding, useOnboarding } from "../hooks"
import { findStep } from "../steps"
import { INITIAL_SETUP_DATA, SETUP_STEPS, validateStep } from "./setup"
import { SetupStepper } from "./SetupStepper"
import { useSetupForm } from "./useSetupForm"
import { IncomeFields, RecipientFields, RuleFields, WalletFields } from "./SetupSteps"

const STEP_FIELDS = [IncomeFields, WalletFields, RecipientFields, RuleFields]

/** "Configure your Salary Partitions": income, first wallet, first recipient and first split rule. */
export function SetupWizard() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const onboarding = useOnboarding()
  // The income step sets the salary date; once the server has it, start from the next step.
  const incomeDone = findStep(onboarding.data, "salary_date")?.status === "complete"
  const serverDone = SETUP_STEPS.filter(
    (setupStep) => setupStep.serverStep && findStep(onboarding.data, setupStep.serverStep)?.status === "complete",
  ).map((setupStep) => setupStep.key)
  const [chosenStep, setStep] = useState<number | null>(null)
  const step = chosenStep ?? (incomeDone ? 1 : 0)
  const { data, errors, setErrors, update } = useSetupForm(INITIAL_SETUP_DATA)
  // The income step is the onboarding salary_date step: the payday is saved to the server.
  const saveSalaryDay = useUpdateSalarySchedule()
  const Fields = STEP_FIELDS[step]
  const isLast = step === SETUP_STEPS.length - 1

  function goTo(next: number) {
    setErrors({})
    setStep(next)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const stepErrors = validateStep(step, data)
    setErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    if (step === 0) {
      try {
        await saveSalaryDay.mutateAsync(data.payday)
      } catch {
        setErrors({ payday: "We couldn't save your payday. Please try again." })
        return
      }
    }
    if (isLast) {
      void invalidateOnboarding(queryClient)
      navigate("/dashboard")
    } else goTo(step + 1)
  }

  const submitLabel = isLast ? "Complete Setup & Launch Dashboard" : step === 2 ? "Create Split Rule" : "Next"

  return (
    <Modal width={678} onClose={() => navigate("/dashboard")}>
      <TextureHeader
        title="Configure your Salary Partitions"
        description={`Complete ${SETUP_STEPS.length} steps to activate automated payroll distribution.`}
      />
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pb-6">
          <SetupStepper current={step} done={serverDone} />
          <Fields data={data} update={update} errors={errors} />
        </div>
        <ModalActions divider="medium" inset={false} className="flex-col sm:flex-row">
          {step === 0 && !incomeDone && (
            <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={() => goTo(1)}>
              Skip
            </Button>
          )}
          {step > (incomeDone ? 1 : 0) && !isLast && (
            <Button
              type="button"
              variant="light-outline"
              size="xl"
              className="sm:flex-1"
              onClick={() => goTo(step - 1)}
            >
              Go Back
            </Button>
          )}
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={saveSalaryDay.isPending}>
            {submitLabel}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
