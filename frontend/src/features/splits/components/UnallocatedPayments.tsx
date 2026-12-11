import { MoneyText } from "@/components/common/MoneyText"
import { formatDate, formatPayCycle } from "@/lib/format"

import type { UnallocatedPayment } from "../types"

/**
 * Salary payments waiting to be split, each with the server's reason, so a second payment in a pay
 * cycle explains itself. Amounts and messages come from the API as sent.
 */
export function UnallocatedPayments({ payments, className }: { payments: UnallocatedPayment[]; className?: string }) {
  if (payments.length === 0) return null
  return (
    <ul aria-label="Salary not split yet" className={className ?? "flex flex-col gap-2"}>
      {payments.map((payment) => (
        <li key={payment.id} className="flex flex-col text-sm leading-5">
          <span className="text-ink-900">
            <MoneyText minor={payment.amount_minor} /> received
            {payment.confirmed_at && <> {formatDate(payment.confirmed_at, { timeZone: "Africa/Lagos" })}</>}
            {payment.pay_cycle && <> · {formatPayCycle(payment.pay_cycle)}</>}
          </span>
          <span className="text-xs leading-4 text-ink-600">{payment.message}</span>
        </li>
      ))}
    </ul>
  )
}
