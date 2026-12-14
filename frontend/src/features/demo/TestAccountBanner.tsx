import { useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { FlaskConical } from "lucide-react"

import { AmountInput } from "@/components/common/AmountInput"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalHeader } from "@/components/ui/modal"
import { useMe } from "@/features/auth/hooks"
import { useSalaryAccount } from "@/features/salary-account/hooks"
import { api } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"
import { formatNairaWhole } from "@/lib/format"
import { parseNairaToKobo } from "@/lib/money"
import { toast } from "@/lib/toast"

type PaySalaryResult = {
  payment_id: string
  amount_minor: number
  split_execution_id: string | null
  split_skipped_reason?: string | null
}

function paidMessage(paid: PaySalaryResult) {
  const amount = formatNairaWhole(paid.amount_minor)
  if (paid.split_execution_id) return `${amount} salary received and split by your rules.`
  if (paid.split_skipped_reason === "NO_ACTIVE_RULES") return `${amount} salary received. Activate a split rule to split your salary.`
  return `${amount} salary received. Use Run Now to split it.`
}

function paySalary(amountMinor: number) {
  return api.post<PaySalaryResult>("/demo/pay-salary", { amount_minor: amountMinor })
}

/** Pays a test salary into the salary account, as an employer would: it arrives like any salary. */
function PaySalaryDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState("")
  const [error, setError] = useState<string | null>(null)
  const pay = useMutation({ mutationFn: paySalary })

  async function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseNairaToKobo(amount)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    setError(null)
    try {
      const paid = await pay.mutateAsync(parsed.minor)
      // Everything money touches may have changed: balances, history, splits, wallets.
      await queryClient.invalidateQueries()
      toast({ message: paidMessage(paid) })
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <Modal width={460} onClose={onClose}>
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col">
        <ModalHeader
          showIcon={false}
          title="Pay yourself a salary"
          description="Sends a test salary into your salary account, as your employer would. No real money moves."
          titleClassName="pr-8 text-xl leading-7"
        />
        <div className="px-6 pb-2 font-inter">
          <AmountInput label="Amount (₦)" value={amount} onChange={setAmount} placeholder="e.g. 500,000" error={error ?? undefined} />
        </div>
        <ModalActions divider="narrow" inset={false} className="flex-col sm:flex-row">
          <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={pay.isPending}>
            {pay.isPending ? "Paying…" : "Pay salary"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  )
}

/**
 * The one thing the test (demo) account shows that a real account doesn't: this banner, on every
 * signed-in page, with "Pay salary" to credit itself once its salary account is open. Everything
 * else is the real app.
 */
export function TestAccountBanner() {
  const me = useMe()
  return me.data?.is_demo ? <Banner /> : null
}

function Banner() {
  const account = useSalaryAccount()
  const [paying, setPaying] = useState(false)
  const canPay = account.data?.status === "active"
  return (
    <div role="region" aria-label="Test account" className="w-full border-b border-[#f5c46b] bg-[#fff8eb] px-4 py-2.5 font-inter md:px-9">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 text-sm leading-5 text-ink-900">
        <FlaskConical aria-hidden="true" className="size-4 shrink-0 text-[#8a5a00]" />
        <span className="font-semibold text-[#8a5a00]">Test account</span>
        <span className="text-[#555653]">
          {canPay ? "No real money moves. Pay yourself a salary to try splitting." : "No real money moves. Open your salary account to pay yourself a salary."}
        </span>
        {canPay && (
          <Button type="button" variant="brand" className="ml-auto h-8 rounded-[10px] px-4 text-sm" onClick={() => setPaying(true)}>
            Pay salary
          </Button>
        )}
      </div>
      {paying && <PaySalaryDialog onClose={() => setPaying(false)} />}
    </div>
  )
}
