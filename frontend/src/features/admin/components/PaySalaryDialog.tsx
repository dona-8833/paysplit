import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { FormError } from "@/features/destinations/components/FormError"
import { formatMinorNaira } from "@/lib/format"
import { isUnconfirmed, useIdempotencyKey, useSingleFlight } from "@/lib/idempotency"
import { toast } from "@/lib/toast"

import { useTestSalaryCredit } from "../hooks"

type PaySalaryDialogProps = {
  user: { id: string; name: string; amountMinor: number }
  onClose: () => void
}

/**
 * Test mode only: credits a simulated salary to the user's salary account, as if their employer had
 * paid it, so splits can be tried end to end. One Idempotency-Key per confirmation; an unknown
 * outcome offers Retry with the same key, so a retry can never pay twice.
 */
export function PaySalaryDialog({ user, onClose }: PaySalaryDialogProps) {
  const credit = useTestSalaryCredit()
  const key = useIdempotencyKey([user.id, user.amountMinor])
  const once = useSingleFlight()
  const [error, setError] = useState<unknown>(null)

  const send = () =>
    once(async () => {
      setError(null)
      try {
        await credit.mutateAsync({ userId: user.id, amountMinor: user.amountMinor, idempotencyKey: key.current() })
        key.settle()
        toast({ message: `Test salary of ${formatMinorNaira(user.amountMinor)} sent to ${user.name}.` })
        onClose()
      } catch (caught) {
        key.settle(caught)
        setError(caught)
      }
    })

  return (
    <Modal width={440} onClose={onClose}>
      <ModalHeader
        showIcon={false}
        title="Pay test salary?"
        description={`This credits ${formatMinorNaira(user.amountMinor)} to ${user.name}'s salary account as a test payment. No real money moves, and it only works in test mode.`}
        titleClassName="pr-8 text-xl leading-7"
      />
      <div className="px-6">
        <FormError error={error} onRetryUnconfirmed={() => void send()} retryPending={credit.isPending} />
      </div>
      <ModalActions divider="narrow" inset={false} className="flex-col sm:flex-row">
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
          Cancel
        </Button>
        {!(error && isUnconfirmed(error)) && (
          <Button type="button" variant="brand" size="xl" className="sm:flex-1" disabled={credit.isPending} onClick={() => void send()}>
            {credit.isPending ? "Paying…" : "Pay test salary"}
          </Button>
        )}
      </ModalActions>
    </Modal>
  )
}
