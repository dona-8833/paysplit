import { useId, useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { AmountInput } from "@/components/common/AmountInput"
import { Button } from "@/components/ui/button"
import { useMe } from "@/features/auth/hooks"
import { useSalaryAccount } from "@/features/salary-account/hooks"
import { api } from "@/lib/api-client"
import { errorMessage } from "@/lib/errors"
import { formatNairaWhole } from "@/lib/format"
import { parseNairaToKobo } from "@/lib/money"
import { toast } from "@/lib/toast"

type PaySalaryResult = { payment_id: string; amount_minor: number; split_execution_id: string | null }

function paySalary(amountMinor: number) {
  return api.post<PaySalaryResult>("/demo/pay-salary", { amount_minor: amountMinor })
}

/**
 * Demo account only: pays a test salary into the salary account, as an employer would. It arrives
 * like any salary (recorded, then split by the rules on the salary day, or with Run Now).
 */
export function PaySalaryCard() {
  const me = useMe()
  const account = useSalaryAccount()
  const queryClient = useQueryClient()
  const headingId = useId()
  const [amount, setAmount] = useState("")
  const [error, setError] = useState<string | null>(null)
  const pay = useMutation({ mutationFn: paySalary })

  if (!me.data?.is_demo || account.data?.status !== "active") return null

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
      setAmount("")
      // Everything money touches may have changed: balances, history, splits, wallets.
      await queryClient.invalidateQueries()
      toast({
        message: paid.split_execution_id
          ? `${formatNairaWhole(paid.amount_minor)} salary received and split by your rules.`
          : `${formatNairaWhole(paid.amount_minor)} salary received. Use Run Now to split it.`,
      })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 rounded-[24px] border border-[#f5c46b] bg-[#fff8eb] p-5 font-inter">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-base leading-6 font-semibold text-[#171918]">
          Pay salary (demo)
        </h2>
        <p className="text-sm leading-5 text-[#555653]">Send a test salary into this account to practise splitting. No real money moves.</p>
      </div>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
        <div className="min-w-0 flex-1">
          <AmountInput label="Amount (₦)" value={amount} onChange={setAmount} placeholder="e.g. 500,000" error={error ?? undefined} />
        </div>
        <Button type="submit" variant="brand" disabled={pay.isPending} className="sm:mb-[2px]">
          {pay.isPending ? "Paying…" : "Pay salary"}
        </Button>
      </form>
    </section>
  )
}
