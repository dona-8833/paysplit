import { ConfirmDialog } from "@/components/common/ConfirmDialog"
import type { Beneficiary } from "../data"
import { removeBeneficiary } from "../store"

type RemoveBeneficiaryModalProps = {
  beneficiary: Beneficiary | null
  onClose: () => void
}

/** Confirms removing a beneficiary and stopping their splits. */
export function RemoveBeneficiaryModal({ beneficiary, onClose }: RemoveBeneficiaryModalProps) {
  return (
    <ConfirmDialog
      open={beneficiary !== null}
      title={`Remove ${beneficiary?.name}?`}
      description="Splits to this beneficiary will stop. Past transfers stay in your history."
      confirmLabel="Remove"
      onConfirm={() => beneficiary && removeBeneficiary(beneficiary.id)}
      onClose={onClose}
    />
  )
}
