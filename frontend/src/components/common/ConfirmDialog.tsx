import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"

type ConfirmDialogProps = {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}

/** Small centred dialog asking to confirm a destructive action. */
export function ConfirmDialog({ open, title, description, confirmLabel, onConfirm, onClose }: ConfirmDialogProps) {
  if (!open) return null
  return (
    <Modal width={415} onClose={onClose}>
      <ModalHeader showIcon={false} title={title} description={description} titleClassName="pr-8 text-xl leading-7" />
      <ModalActions divider="narrow" inset={false} className="flex-col sm:flex-row">
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          size="xl"
          className="bg-[#d92d20] text-[#fff] hover:bg-[#b42318] sm:flex-1"
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </Button>
      </ModalActions>
    </Modal>
  )
}
