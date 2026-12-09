import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { TextField } from "@/components/ui/text-field"
import { formatAmountInput, formatNaira, parseAmountInput } from "@/lib/format"
import { walletBalance, type Wallet } from "../data"
import { moveToSalary } from "../store"

type MoveFundsModalProps = { wallet: Wallet; open: boolean; onClose: () => void }

/** Moves money from a wallet back to the salary account. */
export function MoveFundsModal({ open, ...props }: MoveFundsModalProps) {
  return open ? <MoveFundsForm {...props} /> : null
}

function MoveFundsForm({ wallet, onClose }: Omit<MoveFundsModalProps, "open">) {
  const [amount, setAmount] = useState("")
  const [error, setError] = useState<string>()
  const available = walletBalance(wallet)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = Number(amount)
    if (!value) return setError("Enter an amount to move")
    if (value > available) return setError(`You can move up to ${formatNaira(available)}`)
    moveToSalary(wallet.id, value)
    onClose()
  }

  return (
    <Modal width={540} onClose={onClose}>
      <TextureHeader
        title="Move Funds"
        description={`Send money from ${wallet.name} back to your salary account.`}
        showClose
      />
      <form noValidate onSubmit={handleSubmit} className="flex w-full flex-col">
        <div className="flex w-full flex-col gap-2 px-6">
          <TextField
            label="Amount (₦)"
            inputMode="numeric"
            placeholder="e.g ₦50,000"
            value={formatAmountInput(amount)}
            onChange={(event) => {
              setAmount(parseAmountInput(event.target.value))
              setError(undefined)
            }}
            error={error}
          />
          <p className="text-sm leading-5 text-ink-600">Available in wallet: {formatNaira(available)}</p>
        </div>
        <ModalActions className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={available <= 0}>
            Move Funds
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}
