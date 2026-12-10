import { useState } from "react"

import { MoneyText } from "@/components/common/MoneyText"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { isApiError } from "@/lib/api-client"
import { FormError } from "./FormError"

type Stage =
  | { kind: "confirm" }
  | { kind: "not_empty"; availableMinor: number; pendingMinor: number }
  | { kind: "has_rule" }

type RemoveDestinationDialogProps = {
  open: boolean
  kind: "wallet" | "beneficiary"
  name: string
  /** DELETE; `deleteRule` is true once the user agreed to remove the linked split rule too. */
  remove: (deleteRule: boolean) => Promise<unknown>
  pending: boolean
  onClose: () => void
  onRemoved: () => void
  /** Opens "Move to Salary Account" when a wallet still holds money. */
  onMoveBalance?: () => void
}

function num(value: unknown) {
  return typeof value === "number" ? value : 0
}

/**
 * Confirms removing a wallet or beneficiary. A wallet with money asks for the balance to be moved
 * first; a destination with a split rule asks whether to delete the rule too, then retries.
 */
export function RemoveDestinationDialog(props: RemoveDestinationDialogProps) {
  return props.open ? <RemoveDialog {...props} /> : null
}

function RemoveDialog({ kind, name, remove, pending, onClose, onRemoved, onMoveBalance }: RemoveDestinationDialogProps) {
  const [stage, setStage] = useState<Stage>({ kind: "confirm" })
  const [error, setError] = useState<unknown>(null)

  async function run(deleteRule: boolean) {
    setError(null)
    try {
      await remove(deleteRule)
      onClose()
      onRemoved()
    } catch (caught) {
      if (isApiError(caught) && caught.code === "WALLET_NOT_EMPTY") {
        setStage({
          kind: "not_empty",
          availableMinor: num(caught.details?.available_balance_minor),
          pendingMinor: num(caught.details?.pending_minor),
        })
      } else if (isApiError(caught) && (caught.code === "WALLET_HAS_RULE" || caught.code === "BENEFICIARY_HAS_RULE")) {
        setStage({ kind: "has_rule" })
      } else {
        setError(caught)
      }
    }
  }

  const description =
    stage.kind === "confirm"
      ? kind === "wallet"
        ? "The wallet will be closed. Its history stays in your transactions."
        : "Splits to this beneficiary will stop. Past transfers stay in your history."
      : stage.kind === "has_rule"
        ? `This ${kind} has a split rule. Delete the rule too?`
        : "Move the balance to your salary account first."

  return (
    <Modal width={440} onClose={onClose}>
      <ModalHeader showIcon={false} title={`Remove ${name}?`} description={description} titleClassName="pr-8 text-xl leading-7" />
      <div aria-live="polite" className="flex w-full flex-col gap-2 px-6">
        {stage.kind === "not_empty" && (
          <p className="text-sm leading-5 text-ink-700">
            {name} still holds <MoneyText minor={stage.availableMinor} className="font-medium" />
            {stage.pendingMinor > 0 && (
              <>
                {" "}
                and <MoneyText minor={stage.pendingMinor} className="font-medium" /> is still on its way
              </>
            )}
            .
          </p>
        )}
        <FormError error={error} />
      </div>
      <ModalActions divider="narrow" inset={false} className="flex-col sm:flex-row">
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
          Cancel
        </Button>
        {stage.kind === "not_empty" ? (
          onMoveBalance && (
            <Button
              type="button"
              variant="brand"
              size="xl"
              className="sm:flex-1"
              disabled={stage.availableMinor <= 0}
              onClick={() => {
                onClose()
                onMoveBalance()
              }}
            >
              Move to Salary Account
            </Button>
          )
        ) : (
          <Button
            type="button"
            size="xl"
            disabled={pending}
            className="bg-[#d92d20] text-[#fff] hover:bg-[#b42318] sm:flex-1"
            onClick={() => void run(stage.kind === "has_rule")}
          >
            {pending ? "Removing…" : stage.kind === "has_rule" ? "Delete rule and remove" : "Remove"}
          </Button>
        )}
      </ModalActions>
    </Modal>
  )
}
