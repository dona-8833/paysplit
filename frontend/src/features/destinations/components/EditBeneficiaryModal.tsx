import { Modal } from "@/components/ui/modal"
import { Button } from "@/components/ui/button"
import { useBeneficiary } from "../hooks"
import { BeneficiaryFormModal } from "./BeneficiaryFormModal"

/** Loads the beneficiary's details (bank code, narration), then opens the edit form. */
export function EditBeneficiaryModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  return id ? <EditBeneficiary id={id} onClose={onClose} /> : null
}

function EditBeneficiary({ id, onClose }: { id: string; onClose: () => void }) {
  const beneficiary = useBeneficiary(id)
  if (beneficiary.data) return <BeneficiaryFormModal open beneficiary={beneficiary.data} onClose={onClose} />
  return (
    <Modal width={415} onClose={onClose} title="Edit beneficiary">
      <div className="flex w-full flex-col items-center gap-4 p-8 text-center text-sm text-ink-700">
        {beneficiary.isError ? (
          <>
            <p role="alert">We couldn&apos;t load this beneficiary.</p>
            <Button type="button" variant="light-outline" onClick={() => void beneficiary.refetch()}>
              Try again
            </Button>
          </>
        ) : (
          <p role="status">Loading…</p>
        )}
      </div>
    </Modal>
  )
}
