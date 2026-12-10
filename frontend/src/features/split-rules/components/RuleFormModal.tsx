import { useRef, type FormEvent } from "react"

import { LockedAction } from "@/components/common/LockedAction"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { useBeneficiaries, useWallets } from "@/features/destinations/hooks"
import { useCapability } from "@/features/onboarding/hooks"
import { INITIAL_SETUP_DATA, validateStep, type SetupData, type SetupErrors } from "@/features/onboarding/setup/setup"
import { RuleFields } from "@/features/onboarding/setup/SetupSteps"
import { useSetupForm } from "@/features/onboarding/setup/useSetupForm"
import { formatNaira, parseAmountInput } from "@/lib/format"
import { slugify } from "@/lib/store"
import { useProfile } from "@/lib/profile"
import { monthlyAmount, summarise, type RuleDestinationType, type RuleStatus, type SplitRule } from "../data"
import { destinationOptions } from "../destinations"
import { saveRule, useSplitRules } from "../store"

const RULE_STEP = 3

/** A destination to preselect, e.g. a wallet that was just created. */
export type RuleDraft = { destinationType: RuleDestinationType; destinationId: string }

type RuleFormModalProps = {
  open: boolean
  onClose: () => void
  /** The rule to edit; omit to create one. */
  rule?: SplitRule
  draft?: RuleDraft
}

function initialData(rule?: SplitRule, draft?: RuleDraft): SetupData {
  if (!rule) {
    return draft
      ? { ...INITIAL_SETUP_DATA, destination: draft.destinationType, destinationId: draft.destinationId }
      : INITIAL_SETUP_DATA
  }
  return {
    ...INITIAL_SETUP_DATA,
    ruleName: rule.name,
    priority: String(rule.priority),
    destination: rule.destinationType,
    destinationId: rule.destinationId,
    allocationMethod: rule.method,
    allocationValue: String(rule.value),
  }
}

/** "Create Split Rule" (and editing a rule): name, priority, destination and amount. */
export function RuleFormModal({ open, ...props }: RuleFormModalProps) {
  return open ? <RuleForm {...props} /> : null
}

function RuleForm({ onClose, rule, draft }: Omit<RuleFormModalProps, "open">) {
  const wallets = useWallets().data ?? []
  const beneficiaries = useBeneficiaries().data ?? []
  const canActivate = useCapability("activate_split_rule").allowed
  /** Which submit button was pressed: activate ("active") or save as draft ("paused"). */
  const intent = useRef<RuleStatus | null>(null)
  const rules = useSplitRules()
  const salary = useProfile().monthlySalary
  const { data, errors, setErrors, update } = useSetupForm(() => initialData(rule, draft))

  function validate(): SetupErrors {
    const found = validateStep(RULE_STEP, data)
    if (!data.destinationId) found.destinationId = `Choose a ${data.destination === "wallet" ? "wallet" : "beneficiary"}`
    if (!found.allocationValue) {
      // The other active rules' share, so this one can't push the total past the salary.
      const others = summarise(rules.filter((entry) => entry.id !== rule?.id), salary).allocated
      const amount = monthlyAmount({ method: data.allocationMethod, value: Number(data.allocationValue) }, salary)
      if (others + amount > salary) {
        found.allocationValue = `Only ${formatNaira(salary - others)} of your salary is left to allocate`
      }
    }
    return found
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Enter submits too: activate only when the server allows it, else keep a draft (paused).
    const status: RuleStatus = intent.current ?? (canActivate ? "active" : "paused")
    intent.current = null
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return
    saveRule({
      id: rule?.id ?? slugify(data.ruleName, rules.map((entry) => entry.id)),
      status,
      createdAt: new Date().toISOString(),
      ...rule,
      name: data.ruleName.trim(),
      priority: Number(data.priority),
      destinationType: data.destination,
      destinationId: data.destinationId,
      method: data.allocationMethod,
      value: Number(parseAmountInput(data.allocationValue)),
    })
    onClose()
  }

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader
        title={rule ? "Edit Split Rule" : "Create Split Rule"}
        description="Configure automatic distribution of incoming funds according to your rules."
        showClose
      />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pt-7">
          <RuleFields
            data={data}
            update={update}
            errors={errors}
            showHeading={false}
            destinations={destinationOptions({ wallets, beneficiaries })}
          />
        </div>
        <ModalActions divider="medium">
          {rule ? (
            <Button type="submit" variant="brand" size="xl">
              Save Changes
            </Button>
          ) : (
            <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-start">
              {!canActivate && (
                <Button
                  type="submit"
                  variant="light-outline"
                  size="xl"
                  className="sm:flex-1"
                  onClick={() => (intent.current = "paused")}
                >
                  Save as Draft
                </Button>
              )}
              <LockedAction action="activate_split_rule" className="sm:flex-1">
                <Button
                  type="submit"
                  variant="brand"
                  size="xl"
                  className="w-full"
                  onClick={() => (intent.current = "active")}
                >
                  Activate Split Rule
                </Button>
              </LockedAction>
            </div>
          )}
        </ModalActions>
      </form>
    </Modal>
  )
}
