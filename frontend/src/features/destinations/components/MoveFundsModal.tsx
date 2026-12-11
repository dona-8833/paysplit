import { useState, type FormEvent, type ReactNode } from "react"
import { CheckCircle2 } from "lucide-react"

import { AmountInput } from "@/components/common/AmountInput"
import { MoneyText } from "@/components/common/MoneyText"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, TextureHeader } from "@/components/ui/modal"
import { isApiError } from "@/lib/api-client"
import { formatMinorNaira } from "@/lib/format"
import { useIdempotencyKey, useSingleFlight } from "@/lib/idempotency"
import { koboToInput, parseNairaToKobo } from "@/lib/money"
import { maskAccount } from "@/lib/mask"

import { useMoveQuote, useMoveToSalary } from "../hooks"
import type { MoveQuote, MoveResult, WalletDetail } from "../types"
import { FormError } from "./FormError"

type MoveFundsModalProps = {
  wallet: Pick<WalletDetail, "id" | "name" | "available_balance_minor">
  open: boolean
  onClose: () => void
}

type Step = { kind: "amount" } | { kind: "confirm"; quote: MoveQuote } | { kind: "done"; result: MoveResult }

const STEP_NAMES = { amount: "Amount", confirm: "Confirm", done: "Done" } as const
const STEP_NUMBERS = { amount: 1, confirm: 2, done: 3 } as const

/** Reasons a quote can refuse a move, when the server sends only a code. */
const QUOTE_REASONS: Record<string, string> = {
  INSUFFICIENT_FUNDS: "There isn't enough money in this wallet for that amount.",
  WALLET_ARCHIVED: "This wallet has been removed, so money can't be moved from it.",
  LIMIT_EXCEEDED: "This amount is over your limit.",
  FEATURE_UNAVAILABLE: "Moving money to your salary account isn't available yet.",
}

/** FR-11 "Move to Salary Account": amount, confirmation from the server's quote, then the result. */
export function MoveFundsModal({ open, ...props }: MoveFundsModalProps) {
  return open ? <MoveFunds {...props} /> : null
}

function Row({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t border-[#eef0f2] py-3 first:border-t-0">
      <dt className="text-sm leading-5 text-ink-600">{label}</dt>
      <dd className={strong ? "text-right text-base leading-6 font-semibold text-ink-900" : "text-right text-sm leading-5 text-ink-900"}>
        {children}
      </dd>
    </div>
  )
}

function MoveFunds({ wallet, onClose }: Omit<MoveFundsModalProps, "open">) {
  const [step, setStep] = useState<Step>({ kind: "amount" })
  const [amount, setAmount] = useState("")
  const [amountError, setAmountError] = useState<string>()
  const quote = useMoveQuote(wallet.id)
  const move = useMoveToSalary(wallet.id)
  const confirming = step.kind === "confirm" ? step.quote : null
  /** Started when the confirmation step opens; every retry of that confirmation reuses it. */
  const key = useIdempotencyKey([wallet.id, confirming?.amount_minor])
  const singleFlight = useSingleFlight()
  const available = wallet.available_balance_minor
  const stepId = `move-step-${step.kind}`

  async function handleAmount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = parseNairaToKobo(amount)
    if (!parsed.ok) return setAmountError(parsed.error)
    if (parsed.minor > available) return setAmountError(`You can move up to ${formatMinorNaira(available)}`)
    setAmountError(undefined)
    try {
      const result = await quote.mutateAsync(parsed.minor)
      if (!result.allowed) {
        setAmountError(QUOTE_REASONS[result.reason_code ?? ""] ?? "This amount can't be moved right now.")
        return
      }
      move.reset()
      setStep({ kind: "confirm", quote: result })
    } catch {
      // Shown from quote.error.
    }
  }

  function handleConfirm(current: MoveQuote) {
    return singleFlight(async () => {
      try {
        const result = await move.mutateAsync({ amountMinor: current.amount_minor, idempotencyKey: key.current() })
        key.settle()
        setStep({ kind: "done", result })
      } catch (error) {
        // A refused move ends the intent; a lost reply (network, 5xx) keeps the key for Retry.
        key.settle(error)
      }
    })
  }

  return (
    <Modal width={540} onClose={onClose}>
      <TextureHeader
        title="Move to Salary Account"
        description={`Step ${STEP_NUMBERS[step.kind]} of 3: ${STEP_NAMES[step.kind]}`}
        showClose
      />

      {step.kind === "amount" && (
        <form noValidate aria-labelledby={stepId} onSubmit={(event) => void handleAmount(event)} className="flex w-full flex-col">
          <div className="flex w-full flex-col gap-2 px-6">
            <h3 id={stepId} className="sr-only">
              How much to move from {wallet.name}
            </h3>
            <div className="flex items-end gap-2">
              <AmountInput
                label="Amount (₦)"
                value={amount}
                onChange={(value) => {
                  setAmount(value)
                  setAmountError(undefined)
                }}
                error={amountError}
              />
              <Button
                type="button"
                variant="light-outline"
                className="mb-[10px] shrink-0"
                disabled={available <= 0}
                onClick={() => {
                  setAmount(koboToInput(available))
                  setAmountError(undefined)
                }}
              >
                Max
              </Button>
            </div>
            <p className="text-sm leading-5 text-ink-600">
              Available in {wallet.name}: <MoneyText minor={available} className="font-medium text-ink-900" />
            </p>
            <FormError error={quote.error} />
          </div>
          <ModalActions className="flex-col sm:flex-row">
            <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={available <= 0 || quote.isPending}>
              {quote.isPending ? "Checking…" : "Continue"}
            </Button>
          </ModalActions>
        </form>
      )}

      {step.kind === "confirm" && (
        <section aria-labelledby={stepId} className="flex w-full flex-col">
          <div className="flex w-full flex-col gap-3 px-6">
            <h3 id={stepId} className="text-base leading-6 font-medium text-ink-900">
              Check the details
            </h3>
            <dl className="rounded-[16px] border border-[#e4e4e4] px-4">
              <Row label="From">{step.quote.source.name} wallet</Row>
              <Row label="To">
                Salary account {maskAccount(step.quote.destination.account_number_masked)}
                <br />
                <span className="text-ink-600">
                  {step.quote.destination.account_name} · {step.quote.destination.bank_name}
                </span>
              </Row>
              <Row label="Amount">
                <MoneyText minor={step.quote.amount_minor} />
              </Row>
              <Row label="Fee">
                <MoneyText minor={step.quote.fee_minor} />
              </Row>
              <Row label="Total" strong>
                <MoneyText minor={step.quote.total_debit_minor} />
              </Row>
            </dl>
            <MoveError error={move.error} onRetry={() => void handleConfirm(step.quote)} retryPending={move.isPending} />
          </div>
          <ModalActions className="flex-col sm:flex-row">
            <Button
              type="button"
              variant="light-outline"
              size="xl"
              className="sm:flex-1"
              disabled={move.isPending}
              onClick={() => setStep({ kind: "amount" })}
            >
              Back
            </Button>
            <Button
              type="button"
              variant="brand"
              size="xl"
              className="sm:flex-1"
              disabled={move.isPending}
              onClick={() => void handleConfirm(step.quote)}
            >
              {move.isPending ? "Moving…" : move.isError ? "Try again" : `Move ${formatMinorNaira(step.quote.amount_minor)}`}
            </Button>
          </ModalActions>
        </section>
      )}

      {step.kind === "done" && (
        <section aria-labelledby={stepId} className="flex w-full flex-col">
          <div role="status" className="flex w-full flex-col items-center gap-3 px-6 text-center">
            <CheckCircle2 aria-hidden="true" className="size-10 text-[#3f7a4c]" />
            <h3 id={stepId} className="text-lg leading-6 font-medium text-ink-900">
              {step.result.transaction.status === "successful" ? "Money moved" : "Move started"}
            </h3>
            <p className="text-sm leading-5 text-ink-700">
              <MoneyText minor={step.result.transaction.amount_minor} /> from {wallet.name} to your salary account.
            </p>
            <dl className="w-full rounded-[16px] border border-[#e4e4e4] px-4 text-left">
              <Row label="Reference">
                <span className="font-mono">{step.result.transaction.reference}</span>
              </Row>
              <Row label={`${wallet.name} balance`}>
                <MoneyText minor={step.result.wallet_balance_minor} />
              </Row>
              <Row label="Salary account balance">
                <MoneyText minor={step.result.salary_balance_minor} />
              </Row>
            </dl>
          </div>
          <ModalActions>
            <Button type="button" variant="brand" size="xl" onClick={onClose}>
              Done
            </Button>
          </ModalActions>
        </section>
      )}
    </Modal>
  )
}

function MoveError({ error, onRetry, retryPending }: { error: unknown; onRetry: () => void; retryPending: boolean }) {
  if (!error) return null
  if (isApiError(error) && error.code === "FEATURE_UNAVAILABLE") {
    return (
      <p role="alert" className="text-sm leading-5 text-destructive">
        Moving money to your salary account isn&apos;t available yet.
      </p>
    )
  }
  if (isApiError(error) && error.code === "WALLET_ARCHIVED") {
    return (
      <p role="alert" className="text-sm leading-5 text-destructive">
        {QUOTE_REASONS.WALLET_ARCHIVED}
      </p>
    )
  }
  return <FormError error={error} onRetryUnconfirmed={onRetry} retryPending={retryPending} />
}
