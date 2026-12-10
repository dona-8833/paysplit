import { useDeleteBeneficiary } from "../hooks"
import type { BeneficiarySummary } from "../types"
import { RemoveDestinationDialog } from "./RemoveDestinationDialog"

type RemoveBeneficiaryModalProps = {
  beneficiary: Pick<BeneficiarySummary, "id" | "name"> | null
  onClose: () => void
  onRemoved?: () => void
}

/** Confirms removing a beneficiary; asks about its split rule when it has one. */
export function RemoveBeneficiaryModal({ beneficiary, onClose, onRemoved }: RemoveBeneficiaryModalProps) {
  return beneficiary ? <RemoveBeneficiary key={beneficiary.id} beneficiary={beneficiary} onClose={onClose} onRemoved={onRemoved} /> : null
}

function RemoveBeneficiary({ beneficiary, onClose, onRemoved }: RemoveBeneficiaryModalProps & { beneficiary: Pick<BeneficiarySummary, "id" | "name"> }) {
  const remove = useDeleteBeneficiary(beneficiary.id)
  return (
    <RemoveDestinationDialog
      open
      kind="beneficiary"
      name={beneficiary.name}
      remove={(deleteRule) => remove.mutateAsync(deleteRule)}
      pending={remove.isPending}
      onClose={onClose}
      onRemoved={() => onRemoved?.()}
    />
  )
}
