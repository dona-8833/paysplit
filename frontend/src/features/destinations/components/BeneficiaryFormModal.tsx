import type { FormEvent } from "react"

import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { INITIAL_SETUP_DATA, validateStep, type SetupData } from "@/features/onboarding/setup/setup"
import { useSetupForm } from "@/features/onboarding/setup/useSetupForm"
import { RecipientFields } from "@/features/onboarding/setup/SetupSteps"
import type { Beneficiary } from "../data"
import { saveBeneficiary, slugify, useDestinations } from "../store"
import { FormActions } from "./FormActions"

const RECIPIENT_STEP = 2

type BeneficiaryFormModalProps = {
  open: boolean
  onClose: () => void
  /** The beneficiary to edit; omit to add one. */
  beneficiary?: Beneficiary
  onSaved?: (beneficiary: Beneficiary, createRule: boolean) => void
}

function initialData(person?: Beneficiary): SetupData {
  if (!person) return INITIAL_SETUP_DATA
  return {
    ...INITIAL_SETUP_DATA,
    bank: person.bankName,
    accountNumber: person.accountNumber,
    accountName: person.name,
    recipientCategory: person.category,
    narration: person.narration,
  }
}

/** Days from today to the 25th, the demo payday, for new beneficiaries' first split. */
function nextSplitDate() {
  const today = new Date()
  const date = new Date(Date.UTC(today.getFullYear(), today.getMonth() + (today.getDate() > 25 ? 1 : 0), 25))
  return date.toISOString().slice(0, 10)
}

/** "Add Recipient/Beneficiary": bank, account number with name lookup, category and narration. */
export function BeneficiaryFormModal({ open, ...props }: BeneficiaryFormModalProps) {
  return open ? <BeneficiaryForm {...props} /> : null
}

function BeneficiaryForm({ onClose, beneficiary, onSaved }: Omit<BeneficiaryFormModalProps, "open">) {
  const { beneficiaries } = useDestinations()
  const { data, errors, setErrors, update } = useSetupForm(() => initialData(beneficiary))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validateStep(RECIPIENT_STEP, data)
    if (!found.accountNumber && !data.accountName) found.accountNumber = "Wait for the account name to be confirmed"
    setErrors(found)
    if (Object.keys(found).length > 0 || !data.accountName) return
    const createRule = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "rule"
    const saved: Beneficiary = {
      id: beneficiary?.id ?? slugify(data.accountName, beneficiaries.map((entry) => entry.id)),
      status: "active",
      nextSplit: nextSplitDate(),
      totalAllocated: 0,
      rule: null,
      ...beneficiary,
      name: data.accountName,
      bankName: data.bank,
      accountNumber: data.accountNumber,
      category: data.recipientCategory,
      narration: data.narration.trim(),
    }
    saveBeneficiary(saved)
    onSaved?.(saved, createRule)
    onClose()
  }

  return (
    <Modal width={680} onClose={onClose}>
      <TextureHeader title={beneficiary ? "Edit Recipient/Beneficiary" : "Add Recipient/Beneficiary"} showClose />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-5 px-6 pt-[22px]">
          <RecipientFields data={data} update={update} errors={errors} showHeading={false} />
        </div>
        <ModalActions divider="medium" className="flex-col sm:flex-row">
          <FormActions editing={Boolean(beneficiary)} onCancel={onClose} />
        </ModalActions>
      </form>
    </Modal>
  )
}
