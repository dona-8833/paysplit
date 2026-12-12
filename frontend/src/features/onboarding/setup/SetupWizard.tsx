import { useState, type FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import {
  useCreateBeneficiary,
  useCreateWallet,
  useUpdateBeneficiary,
  useUpdateWallet,
} from "@/features/destinations/hooks"
import type { BeneficiaryPatch, WalletInput } from "@/features/destinations/types"
import { useUpdateSalarySchedule } from "@/features/salary-account/hooks"
import { useActivateRule, useCreateRule, useUpdateRule } from "@/features/split-rules/hooks"
import type { RuleInput } from "@/features/split-rules/types"
import { isActionRestricted, isApiError } from "@/lib/api-client"
import { toast } from "@/lib/toast"
import { invalidateOnboarding, useOnboarding } from "../hooks"
import { findStep } from "../steps"
import { INITIAL_SETUP_DATA, SETUP_STEPS, validateStep, type SetupData, type SetupErrors } from "./setup"
import { SetupStepper } from "./SetupStepper"
import { useSetupForm } from "./useSetupForm"
import { IncomeFields, RecipientFields, RuleFields, WalletFields } from "./SetupSteps"

const STEP_FIELDS = [IncomeFields, WalletFields, RecipientFields, RuleFields]

/** What the server holds for a step: its id, and the inputs it was saved with. */
type Saved = { id: string; key: string }

/** Server field names, per step, mapped to the setup form's fields. */
const FIELD_NAMES: Record<string, keyof SetupData> = {
  name: "walletName",
  category: "walletCategory",
  target_amount_minor: "walletTarget",
  bank_code: "bank",
  account_number: "accountNumber",
  lookup_token: "accountNumber",
  narration: "narration",
  value: "allocationValue",
  priority: "priority",
}
const STEP_NAME_FIELD: Partial<Record<number, keyof SetupData>> = { 1: "walletName", 2: "recipientName", 3: "ruleName" }

/** Puts a failed save's message on the field it is about, or on the form. */
function saveErrors(step: number, error: unknown): SetupErrors {
  if (!isApiError(error)) return { form: "We couldn't save this step. Check your connection and try again." }
  const errors: SetupErrors = {}
  for (const [field, message] of Object.entries(error.fields ?? {})) {
    const key =
      field === "name"
        ? STEP_NAME_FIELD[step]
        : field === "category" && step === 2
          ? "recipientCategory"
          : FIELD_NAMES[field]
    if (key) errors[key] ??= message
  }
  return Object.keys(errors).length ? errors : { form: error.message }
}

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
  const Fields = STEP_FIELDS[step]
  const isLast = step === SETUP_STEPS.length - 1

  // Saved records, so going back and resubmitting updates them instead of adding duplicates.
  const [wallet, setWallet] = useState<Saved | null>(null)
  const [beneficiary, setBeneficiary] = useState<(Saved & { account: string }) | null>(null)
  const [rule, setRule] = useState<Saved | null>(null)

  // The income step is the onboarding salary_date step: the payday is saved to the server.
  const saveSalaryDay = useUpdateSalarySchedule()
  const createWallet = useCreateWallet()
  const updateWallet = useUpdateWallet(wallet?.id ?? "")
  const createBeneficiary = useCreateBeneficiary()
  const updateBeneficiary = useUpdateBeneficiary(beneficiary?.id ?? "")
  const createRule = useCreateRule()
  const updateRule = useUpdateRule()
  const activateRule = useActivateRule()
  const saving = [
    saveSalaryDay,
    createWallet,
    updateWallet,
    createBeneficiary,
    updateBeneficiary,
    createRule,
    updateRule,
    activateRule,
  ].some((mutation) => mutation.isPending)

  function goTo(next: number) {
    setErrors({})
    setStep(next)
  }

  async function saveWallet() {
    const body: WalletInput = {
      name: data.walletName.trim(),
      category: data.walletCategory,
      target_amount_minor: data.noWalletTarget ? null : Number(data.walletTarget) * 100,
    }
    const key = JSON.stringify(body)
    if (wallet?.key === key) return
    const saved = wallet ? await updateWallet.mutateAsync(body) : await createWallet.mutateAsync(body)
    setWallet({ id: saved.id, key })
  }

  async function saveBeneficiary() {
    const account = `${data.bank}:${data.accountNumber}`
    const details = {
      name: (data.accountName ?? data.recipientName).trim(),
      category: data.recipientCategory,
      narration: data.narration.trim() || null,
    }
    const key = JSON.stringify({ ...details, account })
    if (beneficiary?.key === key) return
    const accountFields = {
      bank_code: data.bank,
      account_number: data.accountNumber,
      lookup_token: data.lookupToken,
    }
    let id: string
    if (!beneficiary) {
      id = (await createBeneficiary.mutateAsync({ ...details, ...accountFields })).id
    } else {
      // Send the account again only when it changed: a new one is checked like a new beneficiary.
      const patch: BeneficiaryPatch = beneficiary.account === account ? details : { ...details, ...accountFields }
      id = (await updateBeneficiary.mutateAsync(patch)).id
    }
    setBeneficiary({ id, key, account })
  }

  /** Saves the rule as a draft, then switches it on. False when it stays a draft. */
  async function saveRule(): Promise<boolean> {
    const destination = data.destination === "wallet" ? wallet : beneficiary
    if (!destination) throw new Error("missing destination")
    const amount = Number(data.allocationValue)
    const body: RuleInput = {
      name: data.ruleName.trim(),
      destination_type: data.destination,
      destination_id: destination.id,
      method: data.allocationMethod,
      // Kobo for fixed amounts, basis points for percentages.
      value: amount * 100,
      priority: Number(data.priority),
    }
    const key = JSON.stringify(body)
    let id = rule?.id
    if (rule?.key !== key) {
      const saved = rule ? await updateRule.mutateAsync({ id: rule.id, body }) : await createRule.mutateAsync(body)
      id = saved.id
      setRule({ id, key })
    }
    try {
      await activateRule.mutateAsync(id!)
      return true
    } catch (error) {
      // Switching a rule on needs a verified identity; the draft is kept for later.
      if (isActionRestricted(error)) return false
      throw error
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const stepErrors = validateStep(step, data)
    setErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    let active = true
    try {
      if (step === 0) {
        await saveSalaryDay.mutateAsync({
          day: data.payday,
          income: { employer_name: data.employer.trim(), monthly_salary_minor: Number(data.monthlySalary) * 100 },
        })
      }
      if (step === 1) await saveWallet()
      if (step === 2) await saveBeneficiary()
      if (step === 3) active = await saveRule()
    } catch (error) {
      setErrors(step === 0 ? { payday: "We couldn't save your payday. Please try again." } : saveErrors(step, error))
      return
    }
    if (!isLast) {
      goTo(step + 1)
      return
    }
    if (!active) {
      toast({
        title: "Rule saved as a draft",
        message: "Switch it on from Split Rules once your identity is verified.",
      })
    }
    await invalidateOnboarding(queryClient)
    navigate("/dashboard")
  }

  const submitLabel = saving
    ? "Saving…"
    : isLast
      ? "Complete Setup & Launch Dashboard"
      : step === 2
        ? "Create Split Rule"
        : "Next"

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
          {errors.form && (
            <p role="alert" className="text-sm leading-5 text-destructive">
              {errors.form}
            </p>
          )}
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
              disabled={saving}
              onClick={() => goTo(step - 1)}
            >
              Go Back
            </Button>
          )}
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={saving}>
            {submitLabel}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
